import type { RawProduct, StoreSource } from '../types.js';
import { nuvemshopGallery } from '../nuvemshop-gallery.js';

/**
 * Mirassol: a página "Lojas Oficiais" do site do clube (mirassolfc.com.br/pages/lojas-oficiais) aponta
 * para a Fanáticos Mirassol (www.fanaticosmirassol.com.br), loja do clube em Nuvemshop. A Nuvemshop não
 * tem API pública de catálogo, mas cada produto da listagem de uma categoria traz:
 *  - um bloco JSON-LD (Product) com nome, página e foto principal;
 *  - o atributo data-variants, um JSON com as variações (tamanho, personalização), preço e estoque.
 * Lemos duas categorias: "Uniforme de Jogo" (camisas oficiais, calções, agasalhos) e "Treino".
 * Fotos no CDN da Nuvemshop (acdn-us.mitiendanube.com), na pasta da loja.
 */
const STORE = 'https://www.fanaticosmirassol.com.br/';
const PAGES = [`${STORE}uniforme-de-jogo/`, `${STORE}treino/`];

type Variant = {
  price_number?: number;
  compare_at_price_number?: number | null;
  available?: boolean;
  option0?: string | null;
  option1?: string | null;
  option2?: string | null;
};
type JsonLdProduct = { '@type'?: string; name?: string; image?: string; offers?: { url?: string }; mainEntityOfPage?: { '@id'?: string } };

const decode = (s: string) => s.replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&amp;/g, '&');

/** Valores que parecem tamanho de roupa adulta ou infantil ("P", "GG", "G1", "14"...). */
const SIZE = /^(P{1,3}|M|G{1,2}|G\d|X{0,3}G{1,2}|\d?XG|EG{1,2}|U|UN|[ÚU]NICO|\d{1,2})$/i;

/** Em qual opção (option0..2) está o tamanho: a loja mistura "tamanho" e "personalização" na ordem. */
function sizeOption(variants: Variant[]): 'option0' | 'option1' | 'option2' | null {
  let best: { key: 'option0' | 'option1' | 'option2'; hits: number } | null = null;
  for (const key of ['option0', 'option1', 'option2'] as const) {
    const hits = variants.filter((v) => SIZE.test(String(v[key] ?? '').trim())).length;
    if (hits && (!best || hits > best.hits)) best = { key, hits };
  }
  return best?.key ?? null;
}

/** "Camisa Oficial Mirassol 2026 Amarela" -> 2026; treino, aquecimento e viagem não contam. */
const matchYear = (name: string) =>
  /^camisa\b/i.test(name) && !/\b(treino|aquecimento|viagem|passeio)\b/i.test(name) ? Number(name.match(/\b(20\d\d)\b/)?.[1] ?? 0) : 0;

function parseItem(block: string): RawProduct | null {
  let ld: JsonLdProduct | undefined;
  for (const m of block.matchAll(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)) {
    try {
      const json = JSON.parse(m[1]) as JsonLdProduct;
      if (json['@type'] === 'Product') ld = json;
    } catch {
      // bloco inválido: segue
    }
  }
  const attr = block.match(/data-variants="([^"]*)"/)?.[1];
  const url = ld?.offers?.url ?? ld?.mainEntityOfPage?.['@id'];
  if (!ld?.name || !url || !ld.image || !attr) return null;

  const variants = JSON.parse(decode(attr)) as Variant[];
  const inStock = variants.filter((v) => v.available === true && (v.price_number ?? 0) > 0);
  if (!inStock.length) return null;
  // Menor preço disponível (sem personalização); o preço "de" acompanha essa mesma variação.
  const cheapest = inStock.reduce((a, b) => ((b.price_number ?? 0) < (a.price_number ?? 0) ? b : a));
  const key = sizeOption(variants);
  const sizes = new Map<string, boolean>();
  if (key) for (const v of variants) {
    const size = String(v[key] ?? '').trim();
    if (size) sizes.set(size, (sizes.get(size) ?? false) || v.available === true);
  }
  return {
    ref: url.match(/\/produtos\/([^/?#]+)/)?.[1] ?? url,
    name: ld.name,
    price: cheapest.price_number ?? 0,
    listPrice: cheapest.compare_at_price_number,
    // A foto do JSON-LD vem em 480 px de largura; o CDN serve a mesma em 1024x1024.
    image: ld.image.replace(/-480-0\.(\w+)$/, '-1024-1024.$1'),
    url,
    sizes: [...sizes].map(([size, available]) => ({ size, available })),
  };
}

export const mirassolStore: StoreSource = {
  slug: 'mirassol',
  store: STORE,
  hosts: ['fanaticosmirassol.com.br', 'acdn-us.mitiendanube.com/stores/007/207/895'],
  gallery: (product, get) => nuvemshopGallery(product.url, get),
  async load(get) {
    const items: RawProduct[] = [];
    for (const page of PAGES) {
      const html = await get(page);
      for (const block of html.split(/<div class="js-item-product /).slice(1)) {
        const item = parseItem(block);
        if (item && !items.some((i) => i.ref === item.ref)) items.push(item);
      }
    }
    const year = Math.max(0, ...items.map((i) => matchYear(i.name)));
    const isMatch = (i: RawProduct) => year > 0 && matchYear(i.name) === year;
    return [...items.filter(isMatch), ...items.filter((i) => !isMatch(i))];
  },
};
