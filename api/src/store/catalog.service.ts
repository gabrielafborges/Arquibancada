import { z } from 'zod';
import type { Sql } from '../db.js';
import { notFound } from '../shared/http-error.js';
import { parse } from '../shared/validate.js';

export interface ClubSummary {
  id: string;
  slug: string;
  name: string;
  shortName: string;
  abbreviation: string;
  logoUrl: string | null;
  primaryColor: string;
  secondaryColor: string;
  kitPattern: string;
}

export interface ProductView {
  id: string;
  slug: string;
  name: string;
  description: string;
  category: string;
  priceCents: number;
  compareAtCents: number | null;
  featured: boolean;
  club: ClubSummary | null;
  /** O estoque exato não é exposto: só se tem e se está acabando. */
  sizes: { size: string; available: boolean; few: boolean }[];
  /** Foto do produto oficial, relativa à base da API (null = arte gerada com as cores do clube). */
  image: string | null;
  /** Página do produto na loja oficial do clube. */
  sourceUrl: string | null;
}

const SORTS = {
  destaque: 'p.featured desc, p.name',
  menor_preco: 'p.price_cents asc, p.name',
  maior_preco: 'p.price_cents desc, p.name',
  nome: 'p.name',
} as const;

const listSchema = z.object({
  clube: z.string().regex(/^[a-z0-9-]{2,40}$/).optional(),
  categoria: z.enum(['camisa', 'treino', 'casual', 'acessorio']).optional(),
  busca: z.string().trim().max(60).optional(),
  ordem: z.enum(Object.keys(SORTS) as [keyof typeof SORTS, ...(keyof typeof SORTS)[]]).default('destaque'),
  pagina: z.coerce.number().int().min(1).max(100).default(1),
});

const PAGE_SIZE = 24;

/** Escapa % e _ para a busca do usuário não virar curinga do LIKE. */
const likeEscape = (v: string) => v.replace(/[\\%_]/g, (c) => `\\${c}`);

const PRODUCT_SELECT = (sql: Sql) => sql`
  select p.id, p.slug, p.name, p.description, p.category, p.price_cents, p.compare_at_cents, p.featured, p.source_url,
    case when p.image_url is null then null else '/store/products/' || p.slug || '/image?v=' || extract(epoch from p.updated_at)::bigint end as image,
    case when c.id is null then null else json_build_object(
      'id', c.id, 'slug', c.slug, 'name', c.name, 'shortName', c.short_name, 'abbreviation', c.abbreviation,
      'logoUrl', c.logo_url, 'primaryColor', c.primary_color, 'secondaryColor', c.secondary_color, 'kitPattern', c.kit_pattern
    ) end as club,
    coalesce((
      select json_agg(json_build_object('size', v.size, 'available', v.stock > 0, 'few', v.stock between 1 and 3)
                      order by array_position(array['P','M','G','GG','XG','U'], v.size))
      from product_variants v where v.product_id = p.id
    ), '[]') as sizes
  from products p left join clubs c on c.id = p.club_id
`;

interface ProductRow {
  id: string;
  slug: string;
  name: string;
  description: string;
  category: string;
  price_cents: number;
  compare_at_cents: number | null;
  featured: boolean;
  club: ClubSummary | null;
  sizes: ProductView['sizes'];
  image: string | null;
  source_url: string | null;
}

const toView = (r: ProductRow): ProductView => ({
  id: r.id,
  slug: r.slug,
  name: r.name,
  description: r.description,
  category: r.category,
  priceCents: r.price_cents,
  compareAtCents: r.compare_at_cents,
  featured: r.featured,
  club: r.club,
  sizes: r.sizes,
  image: r.image,
  sourceUrl: r.source_url,
});

export class CatalogService {
  constructor(private readonly sql: Sql) {}

  async list(query: unknown) {
    const f = parse(listSchema, query);
    const sql = this.sql;
    const where = sql`
      where p.active
      ${f.clube ? sql`and c.slug = ${f.clube}` : sql``}
      ${f.categoria ? sql`and p.category = ${f.categoria}` : sql``}
      ${f.busca ? sql`and (p.name ilike ${'%' + likeEscape(f.busca) + '%'} or c.name ilike ${'%' + likeEscape(f.busca) + '%'})` : sql``}
    `;
    const [{ total }] = (await sql`select count(*)::int as total from products p left join clubs c on c.id = p.club_id ${where}`) as unknown as [{ total: number }];
    const rows = await sql<ProductRow[]>`
      ${PRODUCT_SELECT(sql)} ${where}
      order by ${sql.unsafe(SORTS[f.ordem])}
      limit ${PAGE_SIZE} offset ${(f.pagina - 1) * PAGE_SIZE}
    `;
    return { items: rows.map(toView), total, page: f.pagina, pageSize: PAGE_SIZE };
  }

  async bySlug(slug: string): Promise<ProductView> {
    if (!/^[a-z0-9-]{2,80}$/.test(slug)) throw notFound('Produto');
    const [row] = await this.sql<ProductRow[]>`${PRODUCT_SELECT(this.sql)} where p.active and p.slug = ${slug}`;
    if (!row) throw notFound('Produto');
    return toView(row);
  }

  async clubs(): Promise<ClubSummary[]> {
    return this.sql<ClubSummary[]>`
      select id, slug, name, short_name as "shortName", abbreviation, logo_url as "logoUrl",
             primary_color as "primaryColor", secondary_color as "secondaryColor", kit_pattern as "kitPattern"
      from clubs c
      -- Na loja só aparecem clubes que têm produto à venda.
      where exists (select 1 from products p where p.club_id = c.id and p.active)
      order by name
    `;
  }
}
