import request from 'supertest';
import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { importOfficialProducts, IMPORT_STOCK } from '../src/store/official/import.js';
import { whitenBackground } from '../src/shared/image-resizer.js';
import { futfanaticsStore } from '../src/store/official/futfanatics.js';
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

/** Foto de estúdio: fundo branco liso e a peça (um bloco azul) no meio. */
const studio = () =>
  sharp({ create: { width: 400, height: 400, channels: 3, background: '#ffffff' } })
    .composite([{ input: { create: { width: 220, height: 260, channels: 3, background: '#0038a8' } }, top: 70, left: 90 }])
    .png()
    .toBuffer();
/** Foto com modelo: tom de pele ocupando parte da imagem. */
const withModel = () =>
  sharp({ create: { width: 400, height: 400, channels: 3, background: '#f2f2f2' } })
    .composite([
      { input: { create: { width: 120, height: 120, channels: 3, background: { r: 214, g: 160, b: 128 } } }, top: 10, left: 140 },
      { input: { create: { width: 240, height: 250, channels: 3, background: '#0038a8' } }, top: 140, left: 80 },
    ])
    .png()
    .toBuffer();
/** Baixa "fotos": as que têm "modelo" no nome vêm com modelo; o resto é foto de estúdio. */
const photos = async (url: string) => (url.includes('modelo') ? withModel() : studio());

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
      const first = await importOfficialProducts(sql, [shop(async () => [
        item('a', 'Camisa I 2026', { image: 'https://cdn.clube.com.br/a-modelo.png', images: ['https://cdn.clube.com.br/a-modelo-costas.png', 'https://cdn.clube.com.br/a.png'] }),
        item('b', 'Camisa II 2026'), item('c', 'Camisa Treino 2026'), item('d', 'Caneca'),
        // Só tem foto com modelo: fica fora da vitrine.
        item('e', 'Camisa Goleiro 2026', { image: 'https://cdn.clube.com.br/e-modelo.png' }),
      ])], noNet, photos);
      expect(first).toEqual([{ club: CLUB, imported: 4 }]);
      const rows = await sql`select slug, origin, active, external_ref from products where club_id = ${clubId} order by external_ref nulls last`;
      expect(rows.map((r) => [r.external_ref, r.active])).toEqual([['loja-teste:a', true], ['loja-teste:b', true], ['loja-teste:c', true], ['loja-teste:d', true], [null, false]]);
      // A foto escolhida é a primeira sem modelo.
      const [{ image_url }] = await sql`select image_url from products where external_ref = 'loja-teste:a'`;
      expect(image_url).toBe('https://cdn.clube.com.br/a.png');
      expect(rows[0].slug).toBe('loja-teste-camisa-i-2026');

      // Vendemos 13 camisas P; depois a loja esgota o M, muda o preço e tira a caneca.
      await sql`update product_variants set stock = 7 where size = 'P' and product_id = (select id from products where external_ref = 'loja-teste:a')`;
      const again = await importOfficialProducts(sql, [shop(async () => [
        item('a', 'Camisa I 2026', { price: 349.9, sizes: [{ size: 'P', available: true }, { size: 'M', available: false }] }),
        item('b', 'Camisa II 2026'), item('c', 'Camisa Treino 2026'),
      ])], noNet, photos);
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
      const r = await importOfficialProducts(sql, [shop(async () => { throw new Error('fora do ar'); }), { ...shop(async () => [item('z', 'Camisa Z')]), slug: CLUB }], noNet, photos);
      expect(r).toEqual([{ club: CLUB, imported: 0, error: 'fora do ar' }, { club: CLUB, imported: 0, error: 'só 1 produtos' }]);
      expect(await sql`select external_ref, active from products where club_id = ${clubId} order by 1`).toEqual(before);
    });

    it('foto: quadrado de 640 px em WebP com a peça centralizada, só de domínio da loja do clube', async () => {
      // Foto em retrato, com a peça encostada no alto: sai quadrada, com a peça no meio.
      const png = await sharp({ create: { width: 900, height: 1500, channels: 3, background: '#ffffff' } })
        .composite([{ input: { create: { width: 500, height: 600, channels: 3, background: '#0038a8' } }, top: 40, left: 200 }])
        .png()
        .toBuffer();
      const asked: string[] = [];
      const source = shop(async () => []);
      const app = createApp({ sql, env, espnFetch: async () => ({}), officialStores: new Map([[CLUB, source]]), productImageBytes: async (u) => (asked.push(u), png) });

      const product = await request(app).get('/api/store/products/loja-teste-camisa-i-2026');
      expect(product.body.image).toMatch(/^\/store\/products\/loja-teste-camisa-i-2026\/image\?v=\d+$/);
      expect(product.body.sourceUrl).toBe('https://loja.clube.com.br/p/a');

      const res = await request(app).get(`/api${product.body.image}`);
      expect(res.status).toBe(200);
      expect(res.headers['content-type']).toBe('image/webp');
      const meta = await sharp(res.body).metadata();
      expect([meta.width, meta.height]).toEqual([640, 640]);
      // Peça centralizada: as bordas de cima e de baixo têm a mesma margem branca.
      const { data } = await sharp(res.body).extract({ left: 320, top: 0, width: 1, height: 640 }).raw().toBuffer({ resolveWithObject: true });
      const rows = Array.from({ length: 640 }, (_, y) => data[y * 3 + 2] > 120 && data[y * 3] < 80);
      const top = rows.indexOf(true);
      const bottom = 639 - rows.lastIndexOf(true);
      expect(Math.abs(top - bottom)).toBeLessThanOrEqual(3);
      expect(asked).toEqual(['https://cdn.clube.com.br/a.png']);

      // Alguém troca a foto no banco por um endereço interno: a API não busca.
      await sql`update products set image_url = 'https://169.254.169.254/latest/meta-data' where external_ref = 'loja-teste:b'`;
      expect((await request(app).get('/api/store/products/loja-teste-camisa-ii-2026/image')).status).toBe(404);
      expect((await request(app).get('/api/store/products/nao-existe/image')).status).toBe(404);
      expect((await request(app).get('/api/store/products/..%2F..%2Fetc/image')).status).toBe(404);
      expect(asked).toHaveLength(1);
    });
  });

  it('loja autorizada: lê a vitrine em JSON; só a camisa da fornecedora oficial é camisa de jogo', async () => {
    const listed = (id: string, name: string, brand: string, category = 'Camisas masculinas') => ({
      idProduct: id, nameProduct: name, brand, category, sellPrice: '199.90', price: '299.90', availability: 'YES',
      urlImage: `https://images.tcdn.com.br/img/img_prod/311840/${id}_1.jpg`, urlProduct: `https://www.futfanatics.com.br/p-${id}`,
    });
    const page = (items: unknown[]) => `<script>var x = {"category":"Clube","listProducts":${JSON.stringify(items)}};</script>`;
    const source = futfanaticsStore(CLUB, 'clube', /volt/i);
    const raw = await source.load(async (url) =>
      url.endsWith('/clube')
        ? page([
            listed('1', 'Camisa Clube Braziline Torcedor', 'Braziline'),
            listed('2', 'Camisa Volt Clube I 2026', 'Volt'),
            listed('3', 'Boné Clube', 'Supercap', 'Bonés'),
            { ...listed('4', 'Camisa Esgotada', 'Volt'), availability: 'NO' },
            { ...listed('5', 'Camisa De Fora', 'Volt'), urlImage: 'https://evil.example/x.jpg' },
          ])
        : page([listed('2', 'Camisa Volt Clube I 2026', 'Volt')]),
    );
    const out = sanitizeProducts(raw, source);
    expect(out.map((p) => [p.name, p.category])).toEqual([
      ['Camisa Volt Clube I 2026', 'camisa'],
      ['Camisa Clube Braziline Torcedor', 'casual'],
      ['Boné Clube', 'acessorio'],
    ]);
    expect(out[0]).toMatchObject({ priceCents: 19990, compareAtCents: 29990, url: 'https://www.futfanatics.com.br/p-2' });
    expect(out[0].sizes.map((s) => s.size)).toEqual(['P', 'M', 'G', 'GG']);
    expect(out[2].sizes).toEqual([{ size: 'U', available: true }]);
  });

  it('fundo de estúdio vira branco, inclusive com moldura, sem apagar a peça', () => {
    // 20x20: moldura branca de 2 px, fundo cinza dentro e uma peça preta no meio.
    const w = 20;
    const px = Buffer.alloc(w * w * 3, 255);
    const paint = (x0: number, y0: number, x1: number, y1: number, v: number) => {
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) px.fill(v, (y * w + x) * 3, (y * w + x) * 3 + 3);
    };
    paint(2, 2, 17, 17, 150);
    paint(7, 5, 12, 15, 20);
    whitenBackground(px, w, w);
    const at = (x: number, y: number) => px[(y * w + x) * 3];
    expect([at(0, 0), at(3, 3), at(16, 16), at(9, 10)]).toEqual([255, 255, 255, 20]);

    // Peça preta direto no branco: nada além do fundo muda.
    const plain = Buffer.alloc(w * w * 3, 255);
    for (let y = 5; y <= 15; y++) for (let x = 7; x <= 12; x++) plain.fill(20, (y * w + x) * 3, (y * w + x) * 3 + 3);
    const before = Buffer.from(plain);
    whitenBackground(plain, w, w);
    expect(plain.equals(before)).toBe(true);
  });
});
