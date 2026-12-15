import type { Sql, Tx } from '../../db.js';
import { HttpError, notFound } from '../../shared/http-error.js';
import type { ImageResizer } from '../../shared/image-resizer.js';
import { checkPhoto } from './photo-check.js';
import { allowedUrl, MAX_PER_CLUB, MAX_PHOTOS, sanitizeProducts, type OfficialProduct } from './sanitize.js';
import type { HttpGet, StoreSource } from './types.js';

/** Estoque de demonstração para cada tamanho que a loja oficial tem disponível. */
export const IMPORT_STOCK = 20;
/** Menos que isso não é catálogo: a loja provavelmente mudou e o leitor pegou só um pedaço. */
const MIN_PRODUCTS = 3;
/** Produtos lidos por loja antes de escolher os que têm foto só da peça. */
const CANDIDATES = 60;
/** Imagens da galeria que não são do produto (tabela de medidas...), pelo nome do arquivo. */
const NOT_PRODUCT = /tabela|medida|size-?chart|guia-de/i;

export interface ImportReport {
  club: string;
  imported: number;
  error?: string;
}

/**
 * Lê as lojas oficiais e grava os produtos no banco (cria ou atualiza pelo id da loja).
 * Um clube que falha mantém o que já tinha; um clube que deu certo tira da vitrine o que saiu da loja
 * e as camisas de demonstração dele. O estoque que já existe é mantido; tamanho esgotado na loja zera aqui.
 */
export async function importOfficialProducts(
  sql: Sql,
  sources: Iterable<StoreSource>,
  get: HttpGet,
  getBytes: (url: string) => Promise<Buffer>,
): Promise<ImportReport[]> {
  const list = [...sources];
  const loaded: { source: StoreSource; products?: OfficialProduct[]; candidates?: number; error?: string }[] = [];
  for (let i = 0; i < list.length; i += 4) {
    const batch = list.slice(i, i + 4);
    const results = await Promise.allSettled(
      batch.map(async (s) => {
        const candidates = sanitizeProducts(await s.load(get), s, CANDIDATES);
        return { candidates: candidates.length, products: await withProductPhotos(s, candidates, get, getBytes) };
      }),
    );
    results.forEach((r, j) =>
      loaded.push(r.status === 'fulfilled' ? { source: batch[j], ...r.value } : { source: batch[j], error: r.reason instanceof Error ? r.reason.message : String(r.reason) }),
    );
  }

  const report: ImportReport[] = [];
  for (const { source, products, candidates, error } of loaded) {
    // A loja respondeu com o catálogo, mas sem foto só da peça: sai da vitrine e o clube volta às camisas desenhadas.
    if (products && products.length < MIN_PRODUCTS && (candidates ?? 0) >= MIN_PRODUCTS) {
      await sql.begin(async (tx) => {
        await tx`update products set active = false, updated_at = now() where origin = 'official' and active and club_id = (select id from clubs where slug = ${source.slug})`;
        await tx`update products set active = true, updated_at = now() where origin = 'seed' and not active and club_id = (select id from clubs where slug = ${source.slug})`;
      });
      report.push({ club: source.slug, imported: 0, error: 'nenhuma foto só da peça; ficam as camisas desenhadas' });
      continue;
    }
    if (!products || products.length < MIN_PRODUCTS) {
      report.push({ club: source.slug, imported: 0, error: error ?? `só ${products?.length ?? 0} produtos` });
      continue;
    }
    await sql.begin(async (tx) => {
      const [club] = await tx<{ id: string }[]>`select id from clubs where slug = ${source.slug}`;
      if (!club) throw new Error(`clube ${source.slug} não existe no banco`);
      for (const [i, p] of products.entries()) {
        const [{ id }] = await tx<{ id: string }[]>`
          insert into products (slug, name, description, category, club_id, price_cents, compare_at_cents, featured, origin, external_ref, image_url, source_url)
          values (${await freeSlug(tx, p.slug, p.ref)}, ${p.name}, ${p.description}, ${p.category}, ${club.id}, ${p.priceCents}, ${p.compareAtCents},
                  ${i === 0}, 'official', ${p.ref}, ${p.image}, ${p.url})
          on conflict (external_ref) do update set
            name = excluded.name, description = excluded.description, category = excluded.category, club_id = excluded.club_id,
            price_cents = excluded.price_cents, compare_at_cents = excluded.compare_at_cents,
            image_url = excluded.image_url, source_url = excluded.source_url, active = true, updated_at = now()
          returning id
        `;
        for (const s of p.sizes) {
          await tx`
            insert into product_variants (product_id, size, stock) values (${id}, ${s.size}, ${s.available ? IMPORT_STOCK : 0})
            on conflict (product_id, size) do update set stock = case
              when not ${s.available} then 0
              when product_variants.stock = 0 then ${IMPORT_STOCK}
              else product_variants.stock end
          `;
        }
        await tx`update product_variants set stock = 0 where product_id = ${id} and size <> all(${p.sizes.map((s) => s.size)})`;
      }
      await tx`
        update products set active = false, updated_at = now()
        where club_id = ${club.id} and active and origin in ('official', 'seed')
          and (external_ref is null or external_ref <> all(${products.map((p) => p.ref)}))
      `;
    });
    report.push({ club: source.slug, imported: products.length });
  }
  return report;
}

/**
 * Fica com os primeiros MAX_PER_CLUB produtos (na ordem da loja) que têm uma foto só da peça, sem modelo
 * nem cenário, e passa a usar essa foto. Assim todos os cartões da vitrine mostram a mesma coisa.
 */
async function withProductPhotos(
  source: StoreSource,
  products: OfficialProduct[],
  get: HttpGet,
  getBytes: (url: string) => Promise<Buffer>,
): Promise<OfficialProduct[]> {
  const out: OfficialProduct[] = [];
  for (let i = 0; i < products.length && out.length < MAX_PER_CLUB; i += 4) {
    const chunk = products.slice(i, i + 4);
    const photos = await Promise.all(chunk.map((p) => productOnlyPhoto(source, p, get, getBytes)));
    chunk.forEach((p, j) => {
      const photo = photos[j];
      if (photo && out.length < MAX_PER_CLUB) out.push({ ...p, image: photo });
    });
  }
  return out;
}

async function productOnlyPhoto(
  source: StoreSource,
  p: OfficialProduct,
  get: HttpGet,
  getBytes: (url: string) => Promise<Buffer>,
): Promise<string | null> {
  const tried = new Set<string>();
  const first = async (urls: string[]) => {
    for (const url of urls) {
      if (tried.has(url) || NOT_PRODUCT.test(url)) continue;
      tried.add(url);
      try {
        if ((await checkPhoto(await getBytes(url))).productOnly) return url;
      } catch {
        // foto que não baixa ou não abre: tenta a próxima
      }
    }
    return null;
  };
  const found = await first(p.images);
  if (found || !source.gallery) return found;
  let more: string[] = [];
  try {
    more = (await source.gallery({ ref: p.sourceRef, url: p.url }, get))
      .map((u) => allowedUrl(u, source.hosts))
      .filter((u): u is string => !!u)
      .slice(0, MAX_PHOTOS);
  } catch {
    return null;
  }
  return first(more);
}

/** Slug livre: se outro produto já usa, acrescenta -2, -3... */
async function freeSlug(tx: Tx, slug: string, ref: string): Promise<string> {
  for (let i = 1; ; i++) {
    const candidate = i === 1 ? slug : `${slug.slice(0, 76)}-${i}`;
    const [taken] = await tx<{ ref: string | null }[]>`select external_ref as ref from products where slug = ${candidate}`;
    if (!taken || taken.ref === ref) return candidate;
  }
}

/**
 * Foto do produto, reduzida pelo ImageResizer. Só serve a foto gravada no produto e só se ela vier
 * de um domínio da loja oficial do clube: nem o banco consegue fazer a API buscar uma URL qualquer.
 */
export class ProductImageService {
  constructor(
    private readonly sql: Sql,
    private readonly sources: ReadonlyMap<string, StoreSource>,
    private readonly resizer: ImageResizer,
  ) {}

  async image(slug: string): Promise<Buffer> {
    if (!/^[a-z0-9-]{2,80}$/.test(slug)) throw notFound('Foto');
    const [row] = await this.sql<{ url: string; club: string }[]>`
      select p.image_url as url, c.slug as club from products p join clubs c on c.id = p.club_id
      where p.slug = ${slug} and p.image_url is not null
    `;
    const source = row && this.sources.get(row.club);
    const url = source && allowedUrl(row.url, source.hosts);
    if (!url) throw notFound('Foto');
    try {
      return await this.resizer.get(url);
    } catch (e) {
      console.warn(`Foto do produto ${slug} indisponível:`, e instanceof Error ? e.message : e);
      throw new HttpError(502, 'A foto não carregou agora.');
    }
  }
}
