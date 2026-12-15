import type { RawProduct, StoreSource } from '../types.js';

/**
 * Palmeiras: a loja oficial é a Palmeiras Store (www.palmeirasstore.com), em VTEX, linkada no site do
 * clube. A busca pública do catálogo (/api/catalog_system/pub/products/search) devolve JSON com
 * produto, SKUs (tamanho e cor), estoque e fotos no CDN da VTEX (lojapalmeiras.vteximg.com.br).
 * Fazemos duas buscas:
 *  1. "Uniforme de Jogo > Masculino" (categoria 343/350), dos lançamentos mais recentes para os mais
 *     antigos;
 *  2. a loja inteira pelos mais vendidos, para completar com treino, viagem, casual e acessórios.
 * A loja relança camisas de temporadas passadas; por isso a camisa de jogo da temporada atual é a das
 * categorias Camisa I/II/III ou Goleiro cujo nome traz o ano mais recente ("26/27", "2026", "HOME 26")
 * e a versão (torcedor, jogador, estádio, goleiro); camisetas comemorativas às vezes caem nessas
 * categorias e não trazem a versão no nome.
 */
const STORE = 'https://www.palmeirasstore.com';
const SEARCH = `${STORE}/api/catalog_system/pub/products/search`;
const QUERIES = ['fq=C:/343/350/&O=OrderByReleaseDateDESC', 'O=OrderByTopSaleDESC'];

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

const MATCH_CATEGORY = /^\/Uniforme de Jogo\/(Masculino|Feminino)\/(Camisa I{1,3}|Camisas de Goleiro)\/$/;
const MATCH_NAME = /\b(torcedora?|jogadora?|est[aá]dio|goleiro)\b/i;

/** Ano da temporada escrito no nome: "26/27" -> 2026, "2026" -> 2026, "HOME 26" -> 2026. */
const seasonOf = (name: string) => {
  const m = name.match(/\b(\d\d)\/\d\d\b/) ?? name.match(/\b20(\d\d)\b/) ?? name.match(/\b(\d\d)\b/);
  return m ? 2000 + Number(m[1]) : 0;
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
    category: p.categories?.[0]?.replace(/\//g, ' ').trim(),
  };
}

export const palmeirasStore: StoreSource = {
  slug: 'palmeiras',
  store: STORE,
  hosts: ['palmeirasstore.com', 'lojapalmeiras.vteximg.com.br'],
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
    const jerseys = all.filter((p) => MATCH_CATEGORY.test(p.categories?.[0] ?? '') && MATCH_NAME.test(p.productName));
    const season = Math.max(0, ...jerseys.map((p) => seasonOf(p.productName)));
    const isMatch = (p: VtexProduct) => jerseys.includes(p) && seasonOf(p.productName) === season;
    return [...all.filter(isMatch), ...all.filter((p) => !isMatch(p))]
      .map(toRaw)
      .filter((r): r is RawProduct => r !== null);
  },
};
