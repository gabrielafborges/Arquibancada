import type { RawProduct, StoreSource } from '../types.js';

/**
 * Grêmio: a loja oficial é a Grêmio Mania (loja.gremiomania.com.br), em VTEX. A busca pública do
 * catálogo (/api/catalog_system/pub/products/search) devolve JSON com produto, SKUs por tamanho,
 * estoque e fotos no CDN da VTEX (gremiofbpa.vteximg.com.br). Fazemos duas buscas:
 *  1. a categoria "Uniformes Oficiais" (id 33), dos lançamentos mais recentes para os mais antigos:
 *     camisas de jogo, goleiro, treino, viagem;
 *  2. a loja inteira pelos mais vendidos, para completar com linha casual e acessórios.
 * As camisas de jogo da temporada mais recente (Home/Away/Third/Goleiro + ano) vão para o começo.
 */
const STORE = 'https://loja.gremiomania.com.br';
const SEARCH = `${STORE}/api/catalog_system/pub/products/search`;
const QUERIES = ['fq=C:/33/&O=OrderByReleaseDateDESC', 'O=OrderByTopSaleDESC'];

type Offer = { Price?: number; ListPrice?: number; AvailableQuantity?: number };
type Sku = { Tamanho?: string[]; images?: { imageUrl?: string }[]; sellers?: { commertialOffer?: Offer }[] };
type VtexProduct = {
  productId: string;
  productName: string;
  description?: string;
  link: string;
  categories?: string[];
  items?: Sku[];
};

/** Foto no tamanho 800x800 (a VTEX redimensiona pelo sufixo -<largura>-<altura> do id do arquivo). */
const bigImage = (url: string) => url.replace(/\/arquivos\/ids\/(\d+)(?:-\d+-\d+)?\//, '/arquivos/ids/$1-800-800/');

const offer = (sku: Sku): Offer => sku.sellers?.[0]?.commertialOffer ?? {};
const inStock = (sku: Sku) => (offer(sku).AvailableQuantity ?? 0) > 0;

/** Camisa de jogo: "Camisa Grêmio Home 2026 ...", "Away", "Third" ou "Goleiro", com o ano. */
const matchYear = (name: string) => {
  const m = name.match(/^camisa\b.*\b(home|away|third|goleiro)\b.*\b(20\d\d)\b/i);
  return m ? Number(m[2]) : 0;
};

function toRaw(p: VtexProduct): RawProduct | null {
  const skus = p.items ?? [];
  const sku = skus.find(inStock);
  const image = sku?.images?.[0]?.imageUrl;
  if (!sku || !image) return null;
  return {
    ref: p.productId,
    name: p.productName,
    description: p.description,
    price: offer(sku).Price ?? 0,
    listPrice: offer(sku).ListPrice,
    image: bigImage(image),
    images: (sku.images ?? []).map((i) => bigImage(i.imageUrl ?? '')),
    url: p.link,
    sizes: skus.map((s) => ({ size: s.Tamanho?.[0] ?? '', available: inStock(s) })),
    category: p.categories?.at(-1)?.replace(/\//g, ' ').trim(),
  };
}

export const gremioStore: StoreSource = {
  slug: 'gremio',
  store: STORE,
  hosts: ['loja.gremiomania.com.br', 'gremiofbpa.vteximg.com.br'],
  async load(get) {
    const products = new Map<string, VtexProduct>();
    let lastError: unknown;
    for (const q of QUERIES) {
      // A busca da VTEX às vezes responde 500 de passagem; uma busca que falha não derruba a outra.
      try {
        const list = JSON.parse(await get(`${SEARCH}?${q}&_from=0&_to=49`)) as VtexProduct[];
        for (const p of list) if (!products.has(p.productId)) products.set(p.productId, p);
      } catch (err) {
        lastError = err;
      }
    }
    if (!products.size) throw lastError;
    const all = [...products.values()];
    const season = Math.max(0, ...all.map((p) => matchYear(p.productName)));
    const isMatch = (p: VtexProduct) => season > 0 && matchYear(p.productName) === season;
    return [...all.filter(isMatch), ...all.filter((p) => !isMatch(p))]
      .map(toRaw)
      .filter((r): r is RawProduct => r !== null);
  },
};
