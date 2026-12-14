import request from 'supertest';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { sanitizeSquad } from '../src/football/squads/sanitize.js';
import { SquadService } from '../src/football/squads/squad.service.js';
import type { RawPlayer, SquadSource } from '../src/football/squads/types.js';
import { env, sql } from './helpers.js';

const players = (n: number): RawPlayer[] =>
  Array.from({ length: n }, (_, i) => ({ name: `Jogador ${i + 1}`, number: i + 1, position: i < 3 ? 'Goleiro' : 'Meia', photo: `https://cdn.clube.com.br/fotos/${i + 1}.png` }));

function fakeSource(load: () => Promise<RawPlayer[]>): SquadSource {
  return { slug: 'cruzeiro', page: 'https://www.clube.com.br/elenco', photoHosts: ['clube.com.br'], load };
}

describe('elencos dos sites dos clubes', () => {
  it('limpa o que vem do site: HTML, número, foto de fora e repetidos', () => {
    const out = sanitizeSquad(
      [
        { name: '<img src=x onerror=alert(1)>Matheus  Pereira', number: '10', position: 'Meia-atacante', photo: 'https://cdn.clube.com.br/a.png' },
        { name: 'Matheus Pereira', number: 10 },
        { name: 'Cássio', number: '1', position: 'Goleiro', photo: 'http://cdn.clube.com.br/b.png' },
        { name: 'Kaio Jorge', number: '199', position: 'Atacante', photo: 'https://outro-site.com/c.png' },
        { name: 'Fabrício Bruno', number: 'abc', position: 'Zagueiro', photo: 'javascript:alert(1)' },
        { name: '   ' },
        { name: 'Sem Posição', photo: 'https://storage.googleapis.com/outro-bucket/x.png' },
        { name: 'Do Bucket', position: 'Volante', photo: 'https://storage.googleapis.com/bucket-do-clube/y.png' },
      ],
      { photoHosts: ['clube.com.br', 'storage.googleapis.com/bucket-do-clube'] },
    );
    expect(out).toEqual([
      { name: 'Matheus Pereira', number: '10', group: 'Meio-campistas', position: 'Meia-atacante', photo: 'https://cdn.clube.com.br/a.png', nationality: null, birthDate: null },
      { name: 'Cássio', number: '1', group: 'Goleiros', position: 'Goleiro', photo: null, nationality: null, birthDate: null },
      { name: 'Kaio Jorge', number: null, group: 'Atacantes', position: 'Atacante', photo: null, nationality: null, birthDate: null },
      { name: 'Fabrício Bruno', number: null, group: 'Defensores', position: 'Zagueiro', photo: null, nationality: null, birthDate: null },
      // Sem posição no site: "Outros". Foto de outro bucket do mesmo serviço: descartada.
      { name: 'Sem Posição', number: null, group: 'Outros', position: null, photo: null, nationality: null, birthDate: null },
      { name: 'Do Bucket', number: null, group: 'Meio-campistas', position: 'Volante', photo: 'https://storage.googleapis.com/bucket-do-clube/y.png', nationality: null, birthDate: null },
    ]);
  });

  it('guarda o elenco e, se o site cair depois, segue com a última cópia boa', async () => {
    let calls = 0;
    let now = 0;
    const source = fakeSource(async () => {
      calls++;
      if (calls > 1) throw new Error('site fora do ar');
      return players(25);
    });
    const service = new SquadService(new Map([['cruzeiro', source]]), async () => '', () => new Date(now));
    expect((await service.squad('cruzeiro')).players).toHaveLength(25);
    await service.squad('cruzeiro');
    expect(calls).toBe(1);
    now = 13 * 60 * 60 * 1000; // passou da validade de 12 h: tenta de novo, o site falha, fica a cópia antiga
    expect((await service.squad('cruzeiro')).players).toHaveLength(25);
    expect(calls).toBe(2);
  });

  it('elenco pela metade (site mudou) vira erro em vez de lista errada', async () => {
    const service = new SquadService(new Map([['cruzeiro', fakeSource(async () => players(4))]]));
    await expect(service.squad('cruzeiro')).rejects.toMatchObject({ status: 502 });
  });

  it('rota: clube sem leitor dá 404, slug inválido dá 400, clube com leitor devolve o elenco', async () => {
    const squads = new SquadService(new Map([['cruzeiro', fakeSource(async () => players(20))]]));
    const app = createApp({ sql, env, squads, espnFetch: async () => { throw new Error('sem rede'); } });
    const missing = await request(app).get('/api/football/clubs/flamengo/squad');
    expect(missing.status).toBe(404);
    expect(missing.headers['cache-control']).toBe('no-store');
    expect((await request(app).get('/api/football/clubs/NAO!/squad')).status).toBe(400);
    const res = await request(app).get('/api/football/clubs/cruzeiro/squad');
    expect(res.status).toBe(200);
    expect(res.body.page).toBe('https://www.clube.com.br/elenco');
    expect(res.body.players).toHaveLength(20);
    expect(res.headers['cache-control']).toBe('public, max-age=3600');
  });

  it('foto: devolve a imagem do elenco reduzida para 480 px em WebP, e só fotos da lista', async () => {
    const original = await sharp({ create: { width: 2048, height: 2048, channels: 4, background: '#c00' } }).png().toBuffer();
    const asked: string[] = [];
    const squads = new SquadService(
      new Map([['cruzeiro', fakeSource(async () => [...players(20), { name: 'Sem Foto', position: 'Meia' }])]]),
      undefined,
      undefined,
      async (url) => {
        asked.push(url);
        return original;
      },
    );
    const app = createApp({ sql, env, squads, espnFetch: async () => { throw new Error('sem rede'); } });
    const res = await request(app).get('/api/football/clubs/cruzeiro/squad/photos/2').buffer(true).parse((r, cb) => {
      const chunks: Buffer[] = [];
      r.on('data', (c: Buffer) => chunks.push(c)).on('end', () => cb(null, Buffer.concat(chunks)));
    });
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toBe('image/webp');
    expect(res.headers['cross-origin-resource-policy']).toBe('cross-origin');
    const meta = await sharp(res.body as Buffer).metadata();
    expect([meta.format, meta.width]).toEqual(['webp', 480]);
    expect((res.body as Buffer).length).toBeLessThan(original.length);
    // Ao ler o elenco, a API já reduz todas as fotos; cada uma é baixada uma vez só, mesmo pedida junto.
    for (let i = 0; i < 100 && asked.length < 20; i++) await new Promise((r) => setTimeout(r, 50));
    expect(asked.filter((u) => u.endsWith('/3.png'))).toHaveLength(1);
    expect(new Set(asked).size).toBe(asked.length);
    expect(asked).toHaveLength(20);

    // De novo: vem do cache, sem baixar outra vez.
    await request(app).get('/api/football/clubs/cruzeiro/squad/photos/2');
    expect(asked).toHaveLength(20);

    expect((await request(app).get('/api/football/clubs/cruzeiro/squad/photos/20')).status).toBe(404); // jogador sem foto
    expect((await request(app).get('/api/football/clubs/cruzeiro/squad/photos/79')).status).toBe(404); // não existe
    expect((await request(app).get('/api/football/clubs/cruzeiro/squad/photos/-1')).status).toBe(400);
    expect((await request(app).get('/api/football/clubs/cruzeiro/squad/photos/abc')).status).toBe(400);
  });
});
