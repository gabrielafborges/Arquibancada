import type { RawProduct, StoreSource } from '../types.js';

/**
 * Fluminense: o site oficial aponta para a loja loja.fluminense.com.br, uma VTEX (conta "fluminense").
 * A própria vitrine usa a API pública de catálogo da VTEX no domínio da loja, sem chave:
 * /api/catalog_system/pub/products/search com filtro de categoria (fq=C:/...), mais novos primeiro.
 *  - C:/107/108/ é "Puma > Armaduras" (camisas de jogo Home/Away/Third; a loja põe ali também treino e viagem);
 *  - C:/2/ é "Acessórios", pelos mais vendidos.
 * Cada produto traz os SKUs (um por tamanho, campo "Tamanho") com preço e estoque do vendedor.
 */
const STORE = 'https://www.loja.fluminense.com.br';
const SEARCH = `${STORE}/api/catalog_system/pub/products/search`;
const QUERIES = ['fq=C:/107/108/&O=OrderByReleaseDateDESC&_from=0&_to=39', 'fq=C:/2/&O=OrderByTopSaleDESC&_from=0&_to=9'];

type Offer = { Price?: number; ListPrice?: number; AvailableQuantity?: number };
type Sku = {
  name?: string;
  Tamanho?: string[];
  images?: { imageUrl?: string }[];
  sellers?: { commertialOffer?: Offer }[];
};
type VtexProduct = {
  productId: string;
  productName: string;
  linkText: string;
  description?: string;
  categories?: string[];
  items?: Sku[];
};

const offer = (sku: Sku): Offer => sku.sellers?.[0]?.commertialOffer ?? {};

/** Camisa de jogo masculina de torcedor (Home, Away, Third) primeiro; jogador, feminina e manga longa depois. */
const rank = (name: string) => {
  const n = name.toLowerCase();
  if (!/^camisa/.test(n) || !/home|away|third|goleiro/.test(n)) return 50;
  let r = /home/.test(n) ? 0 : /away/.test(n) ? 1 : /third/.test(n) ? 2 : 3;
  if (/jogador/.test(n)) r += 4;
  if (/\bfem\b|femin/.test(n)) r += 10;
  if (/manga longa|ed\. limitada/.test(n)) r += 20;
  return r;
};

export const fluminenseStore: StoreSource = {
  slug: 'fluminense',
  store: STORE,
  hosts: ['loja.fluminense.com.br', 'fluminense.vteximg.com.br'],
  async load(get) {
    const seen = new Set<string>();
    const out: (RawProduct & { order: number })[] = [];
    for (const [queryIndex, query] of QUERIES.entries()) {
      const products = JSON.parse(await get(`${SEARCH}?${query}`)) as VtexProduct[];
      for (const p of products) {
        if (seen.has(p.productId)) continue;
        seen.add(p.productId);
        const skus = p.items ?? [];
        // Preço do primeiro tamanho com estoque (tamanho esgotado vem com preço 0).
        const priced = skus.find((s) => (offer(s).AvailableQuantity ?? 0) > 0 && (offer(s).Price ?? 0) > 0) ?? skus[0];
        if (!priced) continue;
        const image = priced.images?.[0]?.imageUrl ?? skus[0]?.images?.[0]?.imageUrl ?? '';
        out.push({
          ref: p.productId,
          name: p.productName,
          description: p.description ?? null,
          price: offer(priced).Price ?? 0,
          listPrice: offer(priced).ListPrice ?? null,
          // O vteximg entrega a foto no tamanho pedido em /ids/<id>-<largura>-<altura>/.
          image: image.replace(/\/arquivos\/ids\/(\d+)(-\d+-\d+)?\//, '/arquivos/ids/$1-800-800/'),
          images: (priced.images ?? []).map((i) => (i.imageUrl ?? '').replace(/\/arquivos\/ids\/(\d+)(-\d+-\d+)?\//, '/arquivos/ids/$1-800-800/')),
          url: `${STORE}/${p.linkText}/p`,
          sizes: skus.map((s) => ({ size: s.Tamanho?.[0] ?? s.name ?? '', available: (offer(s).AvailableQuantity ?? 0) > 0 })),
          category: p.categories?.[0] ?? null,
          order: queryIndex * 100 + rank(p.productName),
        });
      }
    }
    return out.sort((a, b) => a.order - b.order).map(({ order: _order, ...product }) => product);
  },
};
