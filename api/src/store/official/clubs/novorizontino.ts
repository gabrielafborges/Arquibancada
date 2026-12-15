import type { RawProduct, StoreSource } from '../types.js';
import { nuvemshopGallery } from '../nuvemshop-gallery.js';

/**
 * Novorizontino: o menu do site do clube (gremionovorizontino.com.br) leva à "Loja autorizada", a
 * Sport Billy (www.sportbilly.com.br), loja em Nuvemshop que vende os uniformes e produtos do clube.
 * A Nuvemshop não tem API pública de catálogo, então:
 *  1. as listagens "Camisetas" e "Homem" trazem, para cada produto, um bloco JSON-LD (Product) com
 *     nome, página, foto, preço e se há estoque;
 *  2. os tamanhos só aparecem na página do produto, no atributo data-variants do formulário (JSON com
 *     tamanho, preço e estoque de cada variação). Por isso só as roupas adultas em estoque são abertas,
 *     até MAX_PAGES, com as camisas de jogo da temporada mais recente na frente. Acessórios ficam com
 *     o que a listagem já informa.
 * Fotos no CDN da Nuvemshop (acdn-us.mitiendanube.com), na pasta da loja.
 */
const STORE = 'https://www.sportbilly.com.br/';
const LISTS = [`${STORE}camisetas/`, `${STORE}homem/`];
/** Quantas páginas de produto abrir no máximo. */
const MAX_PAGES = 8;

type Variant = { price_number?: number; compare_at_price_number?: number | null; available?: boolean; option0?: string | null };
type JsonLdProduct = {
  '@type'?: string;
  name?: string;
  image?: string;
  offers?: { url?: string; price?: string; availability?: string };
};
type Item = { name: string; url: string; image: string; price: string; inStock: boolean };

const decode = (s: string) => s.replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&amp;/g, '&');

const KIDS = /infantil|juvenil|baby\b(?!\s*look)|beb[eê]/i;
const APPAREL = /\b(camisa|camiseta|jaqueta|blusa|moletom|agasalho|bermuda|cal[cç][aã]o|cal[cç]a|polo|regata)\b/i;

/** "Camiseta Novorizontino I 2026", "Camisa Novorizontino II 2026", "... GOLEIRO III 2025" -> ano. */
const matchYear = (name: string) => {
  const m = name.match(/^(?:\(.*?\)\s*)?camis(?:a|eta)\s+novorizontino\b.*\b(?:I{1,3}|goleiro)\b.*\b(20\d\d)\b/i);
  return m ? Number(m[1]) : 0;
};

function listItems(html: string): Item[] {
  const items: Item[] = [];
  for (const block of html.split(/<div class="js-item-product /).slice(1)) {
    for (const m of block.matchAll(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)) {
      try {
        const ld = JSON.parse(m[1]) as JsonLdProduct;
        if (ld['@type'] !== 'Product' || !ld.name || !ld.offers?.url || !ld.image || !ld.offers.price) continue;
        items.push({
          name: ld.name,
          url: ld.offers.url,
          // A foto do JSON-LD vem em 480 px de largura; o CDN serve a mesma em 1024x1024.
          image: ld.image.replace(/-480-0\.(\w+)$/, '-1024-1024.$1'),
          price: ld.offers.price,
          inStock: /InStock/i.test(ld.offers.availability ?? ''),
        });
      } catch {
        // bloco inválido: segue
      }
    }
  }
  return items;
}

/** Tamanhos e preço a partir do data-variants da página do produto (tamanho na primeira opção). */
function withSizes(item: Item, html: string, isMatch: boolean): RawProduct | null {
  const attr = html.match(/data-variants="([^"]*)"/)?.[1];
  if (!attr) return null;
  const variants = JSON.parse(decode(attr)) as Variant[];
  const inStock = variants.filter((v) => v.available === true && (v.price_number ?? 0) > 0);
  if (!inStock.length) return null;
  const cheapest = inStock.reduce((a, b) => ((b.price_number ?? 0) < (a.price_number ?? 0) ? b : a));
  return {
    ref: item.url.match(/\/produtos\/([^/?#]+)/)?.[1] ?? item.url,
    name: item.name,
    price: cheapest.price_number ?? item.price,
    listPrice: cheapest.compare_at_price_number,
    image: item.image,
    url: item.url,
    sizes: variants.map((v) => ({ size: String(v.option0 ?? ''), available: v.available === true })),
    // A loja chama a camisa de jogo de "Camiseta"; a categoria deixa isso claro para a classificação.
    category: isMatch ? 'camisa de jogo' : null,
  };
}

export const novorizontinoStore: StoreSource = {
  slug: 'novorizontino',
  store: STORE,
  hosts: ['sportbilly.com.br', 'acdn-us.mitiendanube.com/stores/002/523/759'],
  gallery: (product, get) => nuvemshopGallery(product.url, get),
  async load(get) {
    const items: Item[] = [];
    for (const list of LISTS) {
      for (const item of listItems(await get(list))) {
        if (item.inStock && !KIDS.test(item.name) && !items.some((i) => i.url === item.url)) items.push(item);
      }
    }
    const year = Math.max(0, ...items.map((i) => matchYear(i.name)));
    const isMatch = (i: Item) => year > 0 && matchYear(i.name) === year;
    const ordered = [...items.filter(isMatch), ...items.filter((i) => !isMatch(i))];

    const out: RawProduct[] = [];
    let pages = 0;
    for (const item of ordered) {
      if (!APPAREL.test(item.name)) {
        // Acessório: sem tamanho; o sanitize marca como "Único".
        out.push({ ref: item.url.match(/\/produtos\/([^/?#]+)/)?.[1] ?? item.url, name: item.name, price: item.price, image: item.image, url: item.url, sizes: [] });
        continue;
      }
      if (pages >= MAX_PAGES) continue;
      pages++;
      try {
        const raw = withSizes(item, await get(item.url), isMatch(item));
        if (raw) out.push(raw);
      } catch {
        // página fora do ar ou fora do formato: pula o produto
      }
    }
    return out;
  },
};
