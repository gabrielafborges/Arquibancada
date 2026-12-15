import type { HttpGet, RawProduct, StoreSource } from '../types.js';

/**
 * Botafogo: a loja oficial (store.botafogo.com.br) roda em VTEX. A busca pública do catálogo
 * (/api/catalog_system/pub/products/search) devolve JSON com preço, estoque por tamanho e fotos.
 * Duas buscas: "mizuno" (camisas de jogo e linha de treino da fornecedora) e o catálogo geral
 * (casual e acessórios), das novidades para trás.
 */
const STORE = 'https://store.botafogo.com.br';
const SEARCHES = ['ft=mizuno', ''];

/** Versões feminina e infantil repetem os mesmos modelos. */
const OTHER_LINES = /feminin|cropped|juvenil|infantil|baby|beb[eê]|kids|caixas? de presente/i;
const TRAINING = /treino|viagem|aquecimento|concentra[cç][aã]o|pr[eé][- ]?jogo|comiss[aã]o/i;

interface VtexOffer {
  Price?: number;
  ListPrice?: number;
  AvailableQuantity?: number;
}
interface VtexItem {
  images?: { imageUrl?: string }[];
  variations?: string[];
  sellers?: { sellerDefault?: boolean; commertialOffer?: VtexOffer }[];
  [spec: string]: unknown;
}
interface VtexProduct {
  productId: string;
  productName: string;
  description?: string;
  link?: string;
  categories?: string[];
  items?: VtexItem[];
}

const search = async (get: HttpGet, filter: string): Promise<VtexProduct[]> =>
  JSON.parse(await get(`${STORE}/api/catalog_system/pub/products/search?${filter ? `${filter}&` : ''}_from=0&_to=49&O=OrderByReleaseDateDESC`));

const offer = (item: VtexItem): VtexOffer | undefined => (item.sellers?.find((s) => s.sellerDefault) ?? item.sellers?.[0])?.commertialOffer;
const inStock = (item: VtexItem) => (offer(item)?.AvailableQuantity ?? 0) > 0;

function sizeOf(item: VtexItem): string {
  const spec = item.variations?.find((v) => /tamanho/i.test(v));
  const value = spec ? item[spec] : undefined;
  return Array.isArray(value) ? String(value[0] ?? '') : '';
}

/** Foto maior: o vteximg redimensiona trocando ".../ids/123/" por ".../ids/123-800-800/". */
const bigImage = (url: string) => url.replace(/\/ids\/(\d+)\//, '/ids/$1-800-800/');

/** Home (1), Away (2), Third (3), IV; torcedor antes de goleiro e manga longa. */
function jerseyRank(name: string): number {
  const n = name.toLowerCase();
  const kit = /home|\bi\b/.test(n) ? 1 : /away|\bii\b/.test(n) ? 2 : /third|\biii\b/.test(n) ? 3 : 4;
  const kind = /goleiro/.test(n) ? 2 : /manga longa|clean version/.test(n) ? 1 : 0;
  return kind * 10 + kit;
}

function toRaw(p: VtexProduct, category: string): RawProduct | null {
  const items = p.items ?? [];
  const sold = items.find(inStock);
  const image = items[0]?.images?.[0]?.imageUrl;
  if (!sold || !image || !p.link) return null;
  return {
    ref: p.productId,
    name: p.productName,
    description: p.description,
    price: offer(sold)?.Price ?? 0,
    listPrice: offer(sold)?.ListPrice,
    image: bigImage(image),
    images: (items[0]?.images ?? []).map((i) => bigImage(i.imageUrl ?? '')),
    url: p.link,
    sizes: items.map((i) => ({ size: sizeOf(i), available: inStock(i) })),
    category,
  };
}

export const botafogoStore: StoreSource = {
  slug: 'botafogo',
  store: STORE,
  hosts: ['store.botafogo.com.br', 'botafogo.vteximg.com.br'],
  async load(get) {
    const results = await Promise.allSettled(SEARCHES.map((f) => search(get, f)));
    if (results.every((r) => r.status === 'rejected')) throw (results[0] as PromiseRejectedResult).reason;
    const seen = new Set<string>();
    const products = results
      .flatMap((r) => (r.status === 'fulfilled' && Array.isArray(r.value) ? r.value : []))
      .filter((p) => p?.productId && !seen.has(p.productId) && seen.add(p.productId))
      .filter((p) => !OTHER_LINES.test(p.productName));
    const isJersey = (p: VtexProduct) => /^camisa\b/i.test(p.productName) && /mizuno/i.test(p.productName) && !TRAINING.test(p.productName);
    const jerseys = products.filter(isJersey).sort((a, b) => jerseyRank(a.productName) - jerseyRank(b.productName));
    const training = products.filter((p) => !isJersey(p) && TRAINING.test(`${p.productName} ${p.categories?.join(' ')}`));
    const rest = products.filter((p) => !isJersey(p) && !training.includes(p));
    return [
      ...jerseys.map((p) => toRaw(p, 'Camisa de jogo')),
      ...training.map((p) => toRaw(p, 'Treino')),
      ...rest.map((p) => toRaw(p, p.categories?.[0] ?? 'Casual')),
    ].filter((p): p is RawProduct => !!p);
  },
};
