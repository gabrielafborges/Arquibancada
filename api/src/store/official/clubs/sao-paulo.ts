import type { RawProduct, StoreSource } from '../types.js';

/**
 * São Paulo FC: o site do clube aponta para a SãoStore (www.saostore.com.br), mas essa loja recusa
 * pedidos fora do navegador (403 do Akamai). Os produtos oficiais vêm então da loja da New Balance,
 * fornecedora do material esportivo, que roda em VTEX: a busca pública do catálogo
 * (/api/catalog_system/pub/products/search) devolve os produtos do clube ("SPFC" no nome) com preço,
 * foto e estoque por tamanho (um SKU por tamanho). Ordenamos por lançamento para pegar a temporada atual.
 */
const store = 'https://www.newbalance.com.br/';
const search = `${store}api/catalog_system/pub/products/search?ft=spfc&O=OrderByReleaseDateDESC&_from=0&_to=49`;

interface VtexItem {
  name?: string;
  Tamanho?: string[];
  images?: { imageUrl?: string }[];
  sellers?: { commertialOffer?: { Price?: number; ListPrice?: number; AvailableQuantity?: number } }[];
}
interface VtexProduct {
  productId: string;
  productName: string;
  link: string;
  description?: string;
  categories?: string[];
  'Cor-Filtro'?: string[];
  items?: VtexItem[];
}

const fold = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** Foto maior: o VTEX redimensiona trocando "/ids/<id>/" por "/ids/<id>-<l>-<a>/". */
const bigImage = (url = '') => url.replace(/\/arquivos\/ids\/(\d+)(-\d+-\d+)?\//, '/arquivos/ids/$1-800-800/');

/**
 * Ordem de exibição: camisas de jogo masculinas (torcedor, depois goleiro, depois jogador), outras
 * camisas (feminina, manga longa, edições comemorativas), treino, casual e acessórios.
 * Abaixo de 20 é camisa de jogo.
 */
function rank(name: string): number {
  const n = fold(name);
  if (/\b(bone|gorro|meiao|meia|bola|mochila|bolsa|tenis)\b/.test(n)) return 40;
  if (/\b(treino|aquecimento|pre jogo|pre-jogo)\b/.test(n)) return 20;
  if (/\bcamisa\b/.test(n) && /\b(home|away|third|goleiro)\b/.test(n) && /\bmasculina\b/.test(n) && !/manga longa/.test(n)) {
    return /torcedor/.test(n) ? 0 : /goleiro/.test(n) ? 1 : 2;
  }
  if (/\bcamisa\b/.test(n)) return 10;
  return 30;
}

export const saoPauloStore: StoreSource = {
  slug: 'sao-paulo',
  store,
  hosts: ['newbalance.com.br', 'newbrasil.vteximg.com.br'],
  async load(get) {
    const list = JSON.parse(await get(search)) as VtexProduct[];
    const names = new Map<string, number>();
    for (const p of list) names.set(p.productName, (names.get(p.productName) ?? 0) + 1);

    const products: (RawProduct & { rank: number; base: string })[] = [];
    for (const p of list) {
      if (!/\bspfc\b/i.test(p.productName)) continue;
      const items = p.items ?? [];
      const offer = (i: VtexItem) => i.sellers?.[0]?.commertialOffer;
      const inStock = items.filter((i) => (offer(i)?.AvailableQuantity ?? 0) > 0);
      if (!inStock.length) continue;
      const main = inStock[0];
      // Mesma camisa em cores diferentes (goleiro) vem com o mesmo nome: a cor desempata.
      const color = p['Cor-Filtro']?.[0];
      const base = (names.get(p.productName) ?? 0) > 1 && color ? `${p.productName} ${color.toLowerCase()}` : p.productName;
      // A loja escreve "Spfc"; a sigla do clube é SPFC.
      const name = base.replace(/\bspfc\b/gi, 'SPFC');
      products.push({
        ref: p.productId,
        name,
        description: p.description,
        price: offer(main)?.Price ?? 0,
        listPrice: offer(main)?.ListPrice,
        image: bigImage(main.images?.[0]?.imageUrl),
        images: (main.images ?? []).map((i) => bigImage(i.imageUrl)),
        url: p.link,
        sizes: items.map((i) => ({ size: i.Tamanho?.[0] ?? i.name ?? '', available: (offer(i)?.AvailableQuantity ?? 0) > 0 })),
        category: p.categories?.[0],
        rank: rank(p.productName),
        base: p.productName,
      });
    }

    // Camisas de jogo primeiro, uma por modelo (sem repetir cores) e no máximo 6, para sobrar
    // espaço para treino, casual e acessórios.
    products.sort((a, b) => a.rank - b.rank);
    const models = new Set<string>();
    return products
      .filter((p) => p.rank >= 20 || (!models.has(p.base) && models.add(p.base).size <= 6))
      .map(({ rank: _rank, base: _base, ...p }) => p);
  },
};
