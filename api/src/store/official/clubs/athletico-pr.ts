import type { HttpGet, RawProduct, StoreSource } from '../types.js';

/**
 * Athletico Paranaense: a loja oficial (loja.athletico.com.br, linkada no site do clube) roda em VTEX.
 * A busca pública do catálogo (/api/catalog_system/pub/products/search) devolve JSON com preço,
 * estoque por tamanho e fotos. Três buscas, das novidades para trás: Masculino > Linha Oficial
 * (camisas de jogo), Masculino > Linha Treino e Viagem e o catálogo geral (casual e acessórios).
 */
const STORE = 'https://loja.athletico.com.br';
const SEARCHES = ['fq=C:/3/4/', 'fq=C:/3/9/', ''];

/** Produto do clube (a loja também vende itens sem a marca do Athletico). */
const CLUB = /athletico|\bcap\b|fura-?c[aã]o|\bathl\b/i;
/** Versões feminina e infantil repetem os mesmos modelos. */
const OTHER_LINES = /feminin|torcedora|jogadora|infantil|juvenil|baby|beb[eê]|kids/i;
/** Camisa de jogo da Linha Oficial (torcedor, jogador, goleiro). */
const JERSEY = /oficial|goleiro/i;
const TRAINING = /treino|viagem|aquecimento|concentra[cç][aã]o|pr[eé][- ]?(jogo|match)|comiss[aã]o/i;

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
  JSON.parse(await get(`${STORE}/api/catalog_system/pub/products/search?${filter}&_from=0&_to=49&O=OrderByReleaseDateDESC`));

const offer = (item: VtexItem): VtexOffer | undefined => (item.sellers?.find((s) => s.sellerDefault) ?? item.sellers?.[0])?.commertialOffer;
const inStock = (item: VtexItem) => (offer(item)?.AvailableQuantity ?? 0) > 0;

/** O tamanho fica na especificação de SKU cujo nome tem "Tamanho". */
function sizeOf(item: VtexItem): string {
  const spec = item.variations?.find((v) => /tamanho/i.test(v));
  const value = spec ? item[spec] : undefined;
  return Array.isArray(value) ? String(value[0] ?? '') : '';
}

/** Foto maior: o vteximg redimensiona trocando ".../ids/123/" por ".../ids/123-800-800/". */
const bigImage = (url: string) => url.replace(/\/ids\/(\d+)\//, '/ids/$1-800-800/');

/** Temporada atual = o maior ano (20xx) nos nomes das camisas da Linha Oficial. */
const yearsIn = (name: string) => [...name.matchAll(/\b20(\d\d)\b/g)].map((m) => 2000 + Number(m[1]));

/** Ordem das camisas de jogo: torcedor, goleiro, jogador, outras; e dentro delas uniforme 1, 2, 3. */
const KIT: Record<string, number> = { I: 1, '1': 1, II: 2, '2': 2, III: 3, '3': 3 };
function jerseyRank(name: string): number {
  const kind = /goleiro/i.test(name) ? 1 : /jogador/i.test(name) ? 2 : /manga longa|regata/i.test(name) ? 3 : 0;
  return kind * 10 + (KIT[name.match(/\b(I{1,3}|[123])\b/)?.[1] ?? ''] ?? 9);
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

export const athleticoPrStore: StoreSource = {
  slug: 'athletico-pr',
  store: STORE,
  // Página do produto na loja e fotos no vteximg da conta "athletico".
  hosts: ['loja.athletico.com.br', 'athletico.vteximg.com.br'],
  async load(get) {
    const results = await Promise.allSettled(SEARCHES.map((f) => search(get, f)));
    if (results.every((r) => r.status === 'rejected')) throw (results[0] as PromiseRejectedResult).reason;
    const seen = new Set<string>();
    const products = [...results]
      .reverse() // catálogo geral primeiro: a ordem dele (novidades) vale para casual e acessórios
      .flatMap((r) => (r.status === 'fulfilled' && Array.isArray(r.value) ? r.value : []))
      .filter((p) => p?.productId && !seen.has(p.productId) && seen.add(p.productId))
      .filter((p) => CLUB.test(p.productName) && !OTHER_LINES.test(p.productName));

    const season = Math.max(0, ...products.filter((p) => /^camisa/i.test(p.productName)).flatMap((p) => yearsIn(p.productName)));
    // Fora o que é de temporadas passadas (as retrô ficam).
    const current = products.filter((p) => /retr[oô]/i.test(p.productName) || yearsIn(p.productName).every((y) => y >= season));

    const isJersey = (p: VtexProduct) =>
      /^camisa\b/i.test(p.productName) && yearsIn(p.productName).includes(season) && JERSEY.test(p.productName) && !TRAINING.test(p.productName);
    const jerseys = current.filter(isJersey).sort((a, b) => jerseyRank(a.productName) - jerseyRank(b.productName));
    const training = current.filter((p) => !isJersey(p) && TRAINING.test(`${p.productName} ${p.categories?.join(' ')}`));
    const rest = current.filter((p) => !isJersey(p) && !training.includes(p));

    return [
      ...jerseys.map((p) => toRaw(p, 'Camisa de jogo')).filter(Boolean).slice(0, 5),
      ...training.map((p) => toRaw(p, 'Treino')).filter(Boolean).slice(0, 3),
      ...rest.map((p) => toRaw(p, 'Casual')).filter(Boolean),
    ].slice(0, 40) as RawProduct[];
  },
};
