import type { RawProduct, StoreSource } from '../types.js';
import { nuvemshopGallery } from '../nuvemshop-gallery.js';

/**
 * Fortaleza: o site oficial (fortalezaec.net) aponta para a Leão 1918 (leao1918.com.br), loja oficial
 * numa Nuvemshop. A Nuvemshop não tem API pública de catálogo, mas cada cartão da vitrine traz no HTML
 * o atributo data-variants: um JSON (com entidades HTML) com uma variante por tamanho ("option0"),
 * preço, preço "de", estoque ("available") e a foto no CDN da loja (acdn-us.mitiendanube.com).
 * O nome e o link vêm do <a href="/produtos/..." title="..."> do mesmo cartão; a foto principal, do
 * srcset da imagem de destaque (versão 1024 px).
 * Páginas lidas: "Coleção 2026" (camisas de jogo da temporada) e "Acessórios".
 */
const STORE = 'https://www.leao1918.com.br';
const PAGES: { path: string; max: number }[] = [
  { path: 'colecao-2026', max: 30 },
  { path: 'acessorios', max: 10 },
];

type Variant = {
  price_number?: number | null;
  compare_at_price_number?: number | null;
  available?: boolean;
  option0?: string | null;
  image_url?: string | null;
};

const ENTITIES: Record<string, string> = { amp: '&', quot: '"', lt: '<', gt: '>', apos: "'", '#39': "'" };
const unescape = (s: string) => s.replace(/&(amp|quot|lt|gt|apos|#39);/g, (_, e: string) => ENTITIES[e]);

/** Jogo 1 (Tradição), Jogo 2 (Glória), Jogo 3 (Herança Tricolor), Copa do Nordeste e goleiros; masculina antes de feminina. */
const rank = (name: string) => {
  const n = name.toLowerCase();
  if (!/^camisa/.test(n)) return 50;
  let r = /jogo 1|tradi[cç][aã]o/.test(n) ? 0 : /jogo 2|gl[oó]ria/.test(n) ? 1 : /jogo 3|heran[cç]a/.test(n) ? 2 : /nordeste/.test(n) ? 3 : 4;
  if (/goleiro/.test(n)) r += 5;
  if (/com n[uú]mero/.test(n)) r += 10;
  if (/femin/.test(n)) r += 20;
  return r;
};

export const fortalezaStore: StoreSource = {
  slug: 'fortaleza',
  store: STORE,
  hosts: ['leao1918.com.br', 'acdn-us.mitiendanube.com/stores/007/808/594'],
  gallery: (product, get) => nuvemshopGallery(product.url, get),
  async load(get) {
    const seen = new Set<string>();
    const out: (RawProduct & { order: number })[] = [];
    for (const [pageIndex, page] of PAGES.entries()) {
      const html = await get(`${STORE}/${page.path}/`);
      // Cada cartão começa em <div class="js-product-item-private ...">; o próximo cartão fecha o bloco.
      const cards = html.split(/<div\s+class="js-product-item-private/).slice(1);
      let taken = 0;
      for (const card of cards) {
        if (taken >= page.max) break;
        const id = card.match(/data-product-id="(\d+)"/)?.[1];
        const variantsAttr = card.match(/data-variants="([^"]*)"/)?.[1];
        const link = card.match(/<a href="([^"]*\/produtos\/[^"]*)"[^>]*title="([^"]*)"/);
        if (!id || !variantsAttr || !link || seen.has(id)) continue;
        let variants: Variant[];
        try {
          variants = JSON.parse(unescape(variantsAttr)) as Variant[];
        } catch {
          continue;
        }
        const first = variants.find((v) => v.available) ?? variants[0];
        if (!first) continue;
        seen.add(id);
        taken++;
        const url = new URL(unescape(link[1]), STORE);
        url.search = ''; // tira o rastreio da vitrine (?entry_path=category...)
        const name = unescape(link[2]);
        out.push({
          ref: id,
          name,
          price: first.price_number ?? 0,
          listPrice: first.compare_at_price_number ?? null,
          image: card.match(/\/\/acdn-us\.mitiendanube\.com\/[^\s"',]+-1024-1024\.webp/)?.[0] ?? (first.image_url ?? '').replace(/\\\//g, '/'),
          url: url.href,
          sizes: variants.filter((v) => v.option0).map((v) => ({ size: String(v.option0), available: v.available === true })),
          order: pageIndex * 100 + rank(name),
        });
      }
    }
    return out.sort((a, b) => a.order - b.order).map(({ order: _order, ...product }) => product);
  },
};
