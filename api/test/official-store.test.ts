import request from 'supertest';
import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { importOfficialProducts, IMPORT_STOCK } from '../src/store/official/import.js';
import { sanitizeProducts } from '../src/store/official/sanitize.js';
import type { RawProduct, StoreSource } from '../src/store/official/types.js';
import { env, sql } from './helpers.js';

const CLUB = 'loja-teste';
const shop = (load: () => Promise<RawProduct[]>): StoreSource => ({ slug: CLUB, store: 'https://loja.clube.com.br', hosts: ['loja.clube.com.br', 'cdn.clube.com.br'], load });
const item = (ref: string, name: string, extra: Partial<RawProduct> = {}): RawProduct => ({
  ref, name, price: 299.9, image: `https://cdn.clube.com.br/${ref}.png`, url: `https://loja.clube.com.br/p/${ref}`,
  sizes: [{ size: 'P', available: true }, { size: 'M', available: true }, { size: 'G', available: true }], ...extra,
});
const noNet = async () => '';

describe('produtos das lojas oficiais', () => {
  it('limpa o que vem da loja: HTML, preço, tamanhos, foto e página de fora, infantil', () => {
    const out = sanitizeProducts(
      [
        item('1', 'Boné <script>alert(1)</script>Oficial', { sizes: [], description: '<p>Aba <b>curva</b></p>' }),
        item('2', 'Camisa I 2026 Jogador', { price: 'R$ 1.299,90', listPrice: 'R$ 999,00', sizes: [{ size: 'PP', available: true }, { size: 'XGG', available: true }, { size: '2XL', available: false }, { size: 'Único', available: true }, { size: '10', available: true }] }),
        item('3', 'Camisa Infantil I 2026'),
        item('4', 'Camisa Treino', { image: 'http://cdn.clube.com.br/4.png' }),
        item('5', 'Jaqueta', { image: 'https://outro-site.com/5.png' }),
        item('6', 'Agasalho', { url: 'javascript:alert(1)' }),
        item('7', 'Camisa sem preço', { price: 0 }),
        item('8', 'Camisa sem tamanho', { sizes: [{ size: '42', available: true }] }),
        item('2', 'Repetida'),
      ],
      shop(async () => []),
    );
    expect(out.map((p) => [p.ref, p.name, p.category, p.priceCents, p.compareAtCents, p.sizes])).toEqual([
      // Camisa de jogo primeiro; "de" menor que o preço é ignorado; PP e numeração ficam de fora.
      ['loja-teste:2', 'Camisa I 2026 Jogador', 'camisa', 129990, null, [{ size: 'XG', available: true }, { size: 'U', available: true }]],
      ['loja-teste:1', 'Boné Oficial', 'acessorio', 29990, null, [{ size: 'U', available: true }]],
    ]);
    expect(out[1].description).toBe('Aba curva');
  });

  describe('importação', () => {
    let clubId: string;
    beforeAll(async () => {
      [{ id: clubId }] = await sql<{ id: string }[]>`
        insert into clubs (slug, name, short_name, abbreviation, logo_url, primary_color, secondary_color, kit_pattern, city, state, stadium, founded)
        select ${CLUB}, 'Clube da Loja Teste', 'Loja Teste', 'LTS', logo_url, primary_color, secondary_color, kit_pattern, city, state, stadium, founded
        from clubs where slug = 'cruzeiro'
        returning id
      `;
      await sql`insert into products (slug, name, category, club_id, price_cents, origin) values ('demo-loja-teste', 'Camisa desenhada', 'camisa', ${clubId}, 19990, 'seed')`;
    });
    afterAll(async () => {
      await sql`delete from products where club_id = ${clubId}`;
      await sql`delete from clubs where id = ${clubId}`;
    });

    it('grava os produtos, tira a demonstração da vitrine e, na próxima vez, atualiza sem duplicar', async () => {
      const first = await importOfficialProducts(sql, [shop(async () => [item('a', 'Camisa I 2026'), item('b', 'Camisa II 2026'), item('c', 'Camisa Treino 2026'), item('d', 'Caneca')])], noNet);
      expect(first).toEqual([{ club: CLUB, imported: 4 }]);
      const rows = await sql`select slug, origin, active, external_ref from products where club_id = ${clubId} order by external_ref nulls last`;
      expect(rows.map((r) => [r.external_ref, r.active])).toEqual([['loja-teste:a', true], ['loja-teste:b', true], ['loja-teste:c', true], ['loja-teste:d', true], [null, false]]);
      expect(rows[0].slug).toBe('loja-teste-camisa-i-2026');

      // Vendemos 13 camisas P; depois a loja esgota o M, muda o preço e tira a caneca.
      await sql`update product_variants set stock = 7 where size = 'P' and product_id = (select id from products where external_ref = 'loja-teste:a')`;
      const again = await importOfficialProducts(sql, [shop(async () => [
        item('a', 'Camisa I 2026', { price: 349.9, sizes: [{ size: 'P', available: true }, { size: 'M', available: false }] }),
        item('b', 'Camisa II 2026'), item('c', 'Camisa Treino 2026'),
      ])], noNet);
      expect(again).toEqual([{ club: CLUB, imported: 3 }]);
      const a = await sql`select p.price_cents, json_object_agg(v.size, v.stock) as stock from products p join product_variants v on v.product_id = p.id where p.external_ref = 'loja-teste:a' group by p.id`;
      expect(a[0]).toEqual({ price_cents: 34990, stock: { P: 7, M: 0, G: 0 } });
      const [d] = await sql`select active from products where external_ref = 'loja-teste:d'`;
      expect(d.active).toBe(false);
      expect((await sql`select count(*)::int as n from products where club_id = ${clubId}`)[0].n).toBe(5);
      expect(IMPORT_STOCK).toBeGreaterThan(0);
    });

    it('loja fora do ar ou catálogo pela metade não apaga nada', async () => {
      const before = await sql`select external_ref, active from products where club_id = ${clubId} order by 1`;
      const r = await importOfficialProducts(sql, [shop(async () => { throw new Error('fora do ar'); }), { ...shop(async () => [item('z', 'Camisa Z')]), slug: CLUB }], noNet);
      expect(r).toEqual([{ club: CLUB, imported: 0, error: 'fora do ar' }, { club: CLUB, imported: 0, error: 'só 1 produtos' }]);
      expect(await sql`select external_ref, active from products where club_id = ${clubId} order by 1`).toEqual(before);
    });

    it('foto: reduzida para 640 px em WebP, só de domínio da loja do clube', async () => {
      const png = await sharp({ create: { width: 1500, height: 1500, channels: 3, background: '#0038a8' } }).png().toBuffer();
      const asked: string[] = [];
      const source = shop(async () => []);
      const app = createApp({ sql, env, espnFetch: async () => ({}), officialStores: new Map([[CLUB, source]]), productImageBytes: async (u) => (asked.push(u), png) });

      const product = await request(app).get('/api/store/products/loja-teste-camisa-i-2026');
      expect(product.body.image).toMatch(/^\/store\/products\/loja-teste-camisa-i-2026\/image\?v=\d+$/);
      expect(product.body.sourceUrl).toBe('https://loja.clube.com.br/p/a');

      const res = await request(app).get(`/api${product.body.image}`);
      expect(res.status).toBe(200);
      expect(res.headers['content-type']).toBe('image/webp');
      expect((await sharp(res.body).metadata()).width).toBe(640);
      expect(asked).toEqual(['https://cdn.clube.com.br/a.png']);

      // Alguém troca a foto no banco por um endereço interno: a API não busca.
      await sql`update products set image_url = 'https://169.254.169.254/latest/meta-data' where external_ref = 'loja-teste:b'`;
      expect((await request(app).get('/api/store/products/loja-teste-camisa-ii-2026/image')).status).toBe(404);
      expect((await request(app).get('/api/store/products/nao-existe/image')).status).toBe(404);
      expect((await request(app).get('/api/store/products/..%2F..%2Fetc/image')).status).toBe(404);
      expect(asked).toHaveLength(1);
    });
  });
});
