import type { RawProduct, StoreSource } from '../types.js';

/**
 * Coritiba: o site oficial (coritiba.com.br) aponta "Produtos Oficiais" para a Coxa Store
 * (coxastore.com.br), uma loja da plataforma Fanbase montada no navegador. A página lê tudo da API
 * pública fanmarketapi.fanbase.com.br, sem login:
 *  1. owners/54/segments/3/stores lista as lojas do segmento "Coxa Store" (54 é o Coritiba;
 *     hoje: COXA, Diadora, Saldão do Verdão e Licenciados Coxa);
 *  2. stores/<id>/products devolve os produtos de cada loja com preços, foto e estoque por tamanho.
 * Preços: a chave "<sku>_alt" é o preço de venda, "<sku>_fullPrice" o preço "de" e "<sku>_socio"
 * o preço de sócio (que não usamos). O Saldão (temporadas antigas) fica de fora.
 */
const STORE = 'https://www.coxastore.com.br';
const API = 'https://fanmarketapi.fanbase.com.br/api/v1';
const OWNER = 54;
const SEGMENT = 3;

/** Ordem das lojas: a da fornecedora (camisas de jogo) primeiro, depois as do clube e de licenciados. */
const STORE_ORDER = [/diadora/i, /^coxa$/i, /licenciad/i];

type Store = { id: string; name: string; isVisible?: boolean };
type Product = {
  id: string;
  name: string;
  category?: { name?: string | null } | null;
  image?: string | null;
  prices?: { key: string; value: number }[];
  attributeMappings?: { name?: string; attributes?: { name: string; stock?: { isAvailableForPurchase?: boolean } | null }[] }[];
};
type Envelope<T> = { data?: T | null };

/** Camisa de jogo da temporada (I, II, III, goleiro) antes de edição especial; masculina antes de feminina. */
const rank = (name: string) => {
  const n = name.toLowerCase();
  let r = /\bhome\b/.test(n) ? 0 : /jogadeira/.test(n) ? 1 : /poty/.test(n) ? 2 : /goleiro/.test(n) && !/aquecimento/.test(n) ? 3 : 4;
  if (/femin/.test(n)) r += 5;
  return r;
};

export const coritibaStore: StoreSource = {
  slug: 'coritiba',
  store: STORE,
  hosts: ['coxastore.com.br', 'cdn.fanmarket.app.br'],
  // A listagem traz uma foto só; a página do produto na API traz a galeria inteira.
  async gallery(product, get) {
    const m = product.url.match(/\/loja\/([\w-]+)\/produto\/([\w-]+)/);
    if (!m) return [];
    const body = JSON.parse(await get(`${API}/stores/${m[1]}/products/${m[2]}`)) as Envelope<{ images?: { order?: number; url?: string }[] }>;
    return (body.data?.images ?? [])
      .slice()
      .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
      .flatMap((i) => (i.url ? [i.url] : []));
  },
  async load(get) {
    const stores = (JSON.parse(await get(`${API}/owners/${OWNER}/segments/${SEGMENT}/stores`)) as Envelope<Store[]>).data ?? [];
    const chosen = STORE_ORDER.map((re) => stores.find((s) => s.isVisible !== false && re.test(s.name.trim()))).filter(
      (s): s is Store => !!s,
    );

    const out: (RawProduct & { order: number })[] = [];
    for (const [storeIndex, store] of chosen.entries()) {
      const body = JSON.parse(await get(`${API}/stores/${store.id}/products?pageSize=40&page=1`)) as Envelope<{ items?: Product[] }>;
      for (const p of body.data?.items ?? []) {
        // Brinquedo de montar vem com "camisa" no nome; não é roupa.
        if (/blocos de montar/i.test(p.name)) continue;
        const prices = p.prices ?? [];
        const sale = prices.find((x) => !/_(socio|fullPrice)$/i.test(x.key));
        const full = prices.find((x) => /_fullPrice$/i.test(x.key));
        const sizes = (p.attributeMappings ?? [])
          .filter((m) => /tamanho/i.test(m.name ?? ''))
          .flatMap((m) => m.attributes ?? [])
          .map((a) => ({ size: a.name, available: a.stock?.isAvailableForPurchase === true }));
        const name = p.name.replace(/\s+/g, ' ').trim();
        out.push({
          ref: p.id,
          name,
          price: sale?.value ?? 0,
          listPrice: full?.value ?? null,
          image: p.image ?? '',
          url: `${STORE}/loja/${store.id}/produto/${p.id}`,
          sizes,
          // A loja não separa treino: o nome diz ("Treinador", "Aquecimento").
          category: /treinador|aquecimento/i.test(name) ? 'Treino' : (p.category?.name ?? null),
          order: storeIndex * 100 + rank(name),
        });
      }
    }
    return out.sort((a, b) => a.order - b.order).map(({ order: _order, ...product }) => product);
  },
};
