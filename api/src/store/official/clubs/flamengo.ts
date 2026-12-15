import type { RawProduct, StoreSource } from '../types.js';

/**
 * Flamengo: a loja oficial fica dentro do próprio site (flamengo.com.br/loja), um Next.js (App Router)
 * que lê o catálogo VTEX da conta "lojaflamengo" no servidor. As vitrines de coleção e categoria vêm com
 * os cartões de produto embutidos no "flight" do React (`self.__next_f.push([1,"..."])`); juntamos os
 * pedaços e lemos cada {"productId",...}: nome, preço, preço "de", foto (vtexassets) e link.
 * A loja só põe em "filterKeys" os tamanhos que têm estoque; os esgotados não aparecem.
 * Páginas lidas: coleção "Mantos" (camisas de jogo), "Masculino" e "Acessórios".
 */
const STORE = 'https://www.flamengo.com.br/loja';
const PAGES: { path: string; max: number }[] = [
  { path: 'colecao/mantos', max: 20 },
  { path: 'masculino', max: 12 },
  { path: 'acessorios', max: 8 },
];

type Card = {
  productId: string;
  name?: string;
  categories?: string[];
  priceValue?: number;
  listPriceValue?: number;
  href?: string;
  cta?: { href?: string } | null;
  media?: { url?: string } | null;
  /** Galeria do produto; o primeiro item costuma ser uma referência ("$15:...") à foto principal. */
  mediaGallery?: unknown[] | null;
  filterKeys?: string[];
};

/** Tamanhos adultos como a loja escreve nos filtros (minúsculos). Numeração infantil e calçado ficam de fora. */
const SIZE_KEY = /^(pp|p|m|g|gg|xgg|[2-4]gg|[3-5]g|un)$/;

/** Mantos da temporada na ordem Jogo 1, Jogo 2, Jogo 3, goleiro; versão masculina de torcedor primeiro. */
const rank = (c: Card) => {
  const cat = (c.categories?.[0] ?? '').toLowerCase();
  const name = (c.name ?? '').toLowerCase();
  if (!cat.startsWith('/mantos/')) return 50;
  let r = /jogo 1/.test(cat) ? 0 : /jogo 2/.test(cat) ? 1 : /jogo 3/.test(cat) ? 2 : /goleiro/.test(cat) ? 3 : 4;
  if (/femin/.test(cat) || /femin|cropped/.test(name)) r += 10;
  if (/authentic|manga longa|patroc/.test(name)) r += 20;
  return r;
};

/** Junta os pedaços do flight do React; JSON.parse desfaz os escapes de cada string. */
const flight = (html: string) => {
  let out = '';
  for (const m of html.matchAll(/self\.__next_f\.push\(\[1,("(?:[^"\\]|\\.)*")\]\)/g)) out += JSON.parse(m[1]) as string;
  return out;
};

/** Lê um objeto JSON que começa em `start` (o flight não é um JSON único). */
const objectAt = (text: string, start: number): unknown => {
  let depth = 0;
  let inString = false;
  for (let i = start; i < text.length; i++) {
    const ch = text[i];
    if (inString) {
      if (ch === '\\') i++;
      else if (ch === '"') inString = false;
    } else if (ch === '"') inString = true;
    else if (ch === '{') depth++;
    else if (ch === '}' && --depth === 0) return JSON.parse(text.slice(start, i + 1));
  }
  return null;
};

const big = (url: string) => url.replace(/\/arquivos\/ids\/(\d+)(-\d+-\d+)?/, '/arquivos/ids/$1-800-800');

export const flamengoStore: StoreSource = {
  slug: 'flamengo',
  store: STORE,
  hosts: ['flamengo.com.br', 'lojaflamengo.vtexassets.com'],
  async load(get) {
    const seen = new Set<string>();
    const out: (RawProduct & { order: number })[] = [];
    for (const [pageIndex, page] of PAGES.entries()) {
      const text = flight(await get(`${STORE}/${page.path}`));
      let taken = 0;
      for (const m of text.matchAll(/\{"(?:id":"\d+",")?productId":"/g)) {
        if (taken >= page.max) break;
        let card: Card | null = null;
        try {
          card = objectAt(text, m.index) as Card | null;
        } catch {
          continue;
        }
        if (!card?.productId || !card.name || seen.has(card.productId)) continue;
        const href = card.href ?? card.cta?.href;
        if (!href) continue;
        seen.add(card.productId);
        taken++;
        out.push({
          ref: card.productId,
          name: card.name,
          price: card.priceValue ?? 0,
          listPrice: card.listPriceValue ?? null,
          // A vitrine pede a foto em 420 ou 485 px; o próprio vtexassets entrega maior trocando o "-L-A".
          image: big(card.media?.url ?? ''),
          images: (card.mediaGallery ?? []).flatMap((m) => {
            const url = (m as { url?: unknown } | null)?.url;
            return typeof url === 'string' ? [big(url)] : [];
          }),
          url: new URL(href, STORE).href,
          sizes: (card.filterKeys ?? []).filter((k) => SIZE_KEY.test(k)).map((k) => ({ size: k.toUpperCase(), available: true })),
          category: card.categories?.[0] ?? null,
          order: pageIndex * 100 + rank(card),
        });
      }
    }
    return out.sort((a, b) => a.order - b.order).map(({ order: _order, ...product }) => product);
  },
};
