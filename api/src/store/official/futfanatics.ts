import type { HttpGet, RawProduct, StoreSource } from './types.js';

/**
 * FutFanatics (futfanatics.com.br): loja autorizada de produtos licenciados de vários clubes, numa
 * plataforma Tray. Serve para os clubes cuja loja oficial bloqueia acesso automático ou não tem catálogo
 * aberto. A página de cada clube traz no HTML a lista da vitrine em JSON ("listProducts": nome, preço,
 * preço "de", marca, categoria, foto e link), 24 por página (?pg=2...). Os tamanhos ficam só na página
 * de cada produto; a listagem não traz, então roupa entra com P a GG.
 * O robots.txt da loja libera essas páginas (bloqueia só carrinho, checkout e /loja/catalogo.php).
 */
const STORE = 'https://www.futfanatics.com.br';
const PHOTOS = 'images.tcdn.com.br/img/img_prod/311840';
const PAGES = 3;

interface Listed {
  idProduct?: string;
  nameProduct?: string;
  category?: string;
  brand?: string;
  price?: string;
  sellPrice?: string;
  availability?: string;
  urlImage?: string;
  urlProduct?: string;
}

/** O array JSON que começa logo depois de `"listProducts":`. */
function listedProducts(html: string): Listed[] {
  const start = html.indexOf('"listProducts":[');
  if (start < 0) return [];
  let depth = 0;
  let inString = false;
  const from = html.indexOf('[', start);
  for (let i = from; i < html.length; i++) {
    const c = html[i];
    if (inString) {
      if (c === '\\') i++;
      else if (c === '"') inString = false;
    } else if (c === '"') inString = true;
    else if (c === '[' || c === '{') depth++;
    else if (c === ']' || c === '}') {
      depth--;
      if (depth === 0) {
        try {
          return JSON.parse(html.slice(from, i + 1)) as Listed[];
        } catch {
          return [];
        }
      }
    }
  }
  return [];
}

const CLOTHES = /camis|regata|jaqueta|agasalho|moletom|blusa|short|bermuda|cal[cç]a|polo|corta[- ]?vento|colete|vestido|top|cropped/i;

/**
 * @param slug slug do clube no nosso banco
 * @param path página do clube na FutFanatics (ex.: 'cruzeiro-esporte-clube')
 * @param kitBrand marca da fornecedora oficial do clube: só a camisa dela conta como camisa de jogo;
 *   as outras camisas licenciadas (linhas de torcedor) entram como casual.
 */
export function futfanaticsStore(slug: string, path: string, kitBrand?: RegExp): StoreSource {
  return {
    slug,
    store: `${STORE}/${path}`,
    hosts: ['futfanatics.com.br', PHOTOS],
    gallery: (product, get) => futfanaticsGallery(product.url, get),
    async load(get) {
      const pages = await Promise.allSettled(Array.from({ length: PAGES }, (_, i) => get(`${STORE}/${path}${i ? `?pg=${i + 1}` : ''}`)));
      if (pages[0].status === 'rejected') throw pages[0].reason;
      const seen = new Set<string>();
      const out: RawProduct[] = [];
      for (const page of pages) {
        if (page.status !== 'fulfilled') continue;
        for (const p of listedProducts(page.value)) {
          if (!p.idProduct || !p.nameProduct || !p.urlImage || !p.urlProduct || seen.has(p.idProduct)) continue;
          if (p.availability && p.availability !== 'YES') continue;
          seen.add(p.idProduct);
          const official = !!kitBrand && kitBrand.test(`${p.brand ?? ''} ${p.nameProduct}`);
          const clothes = CLOTHES.test(`${p.nameProduct} ${p.category ?? ''}`);
          out.push({
            ref: p.idProduct,
            name: p.nameProduct,
            price: Number(p.sellPrice) || Number(p.price) || 0,
            listPrice: Number(p.price) || null,
            image: p.urlImage,
            url: p.urlProduct,
            sizes: clothes ? ['P', 'M', 'G', 'GG'].map((size) => ({ size, available: true })) : [],
            category: official ? (p.category ?? null) : `Casual ${p.category ?? ''}`,
          });
        }
      }
      // Fornecedora oficial primeiro; a ordem da loja (lançamentos) vale dentro de cada grupo.
      return kitBrand ? [...out.filter((p) => !/^Casual/.test(p.category ?? '')), ...out.filter((p) => /^Casual/.test(p.category ?? ''))] : out;
    },
  };
}

/**
 * Fotos da página do produto, na ordem da galeria. Os arquivos levam o nome do produto
 * (camisa_cruzeiro_clima_azul_claro_2_....jpg); miniaturas têm um prefixo de tamanho ("180_").
 */
export async function futfanaticsGallery(productUrl: string, get: HttpGet): Promise<string[]> {
  const name = new URL(productUrl).pathname.replace(/^\/|\/$/g, '').replace(/-/g, '_');
  const html = await get(productUrl);
  const urls = html.match(/https:\/\/images\.tcdn\.com\.br\/img\/img_prod\/311840\/[^"'\s)?]+\.(?:jpe?g|png|webp)/gi) ?? [];
  return [...new Set(urls)].filter((u) => u.split('/').pop()!.startsWith(`${name}_`));
}
