import type { Sql, Tx } from '../../db.js';
import { HttpError, notFound } from '../../shared/http-error.js';
import type { ImageResizer } from '../../shared/image-resizer.js';
import { allowedUrl, sanitizeProducts, type OfficialProduct } from './sanitize.js';
import type { HttpGet, StoreSource } from './types.js';

/** Estoque de demonstração para cada tamanho que a loja oficial tem disponível. */
export const IMPORT_STOCK = 20;
/** Menos que isso não é catálogo: a loja provavelmente mudou e o leitor pegou só um pedaço. */
const MIN_PRODUCTS = 3;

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
export async function importOfficialProducts(sql: Sql, sources: Iterable<StoreSource>, get: HttpGet): Promise<ImportReport[]> {
  const list = [...sources];
  const loaded: { source: StoreSource; products?: OfficialProduct[]; error?: string }[] = [];
  for (let i = 0; i < list.length; i += 4) {
    const batch = list.slice(i, i + 4);
    const results = await Promise.allSettled(batch.map(async (s) => sanitizeProducts(await s.load(get), s)));
    results.forEach((r, j) =>
      loaded.push(r.status === 'fulfilled' ? { source: batch[j], products: r.value } : { source: batch[j], error: r.reason instanceof Error ? r.reason.message : String(r.reason) }),
    );
  }

  const report: ImportReport[] = [];
  for (const { source, products, error } of loaded) {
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
