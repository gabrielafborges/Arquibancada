import type { RawProduct, StoreSource } from './types.js';

export type Category = 'camisa' | 'treino' | 'casual' | 'acessorio';
export type Size = 'P' | 'M' | 'G' | 'GG' | 'XG' | 'U';

export interface OfficialProduct {
  /** "<clube>:<id na loja>": chave estável para atualizar em vez de duplicar. */
  ref: string;
  slug: string;
  name: string;
  description: string;
  category: Category;
  priceCents: number;
  compareAtCents: number | null;
  image: string;
  /** Fotos candidatas (a principal primeiro), todas de domínios da loja. */
  images: string[];
  /** Id do produto como a loja escreve (para buscar mais fotos). */
  sourceRef: string;
  url: string;
  sizes: { size: Size; available: boolean }[];
}

/** Fotos candidatas por produto, no máximo. */
export const MAX_PHOTOS = 8;

/** Produtos por clube, no máximo. */
export const MAX_PER_CLUB = 24;
const ORDER: Category[] = ['camisa', 'treino', 'casual', 'acessorio'];

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
export const plain = (v: unknown, max: number): string =>
  String(v ?? '')
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<br\s*\/?>|<\/p>|<\/li>/gi, '\n')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&(#\d+|#x[0-9a-f]+|[a-z]+);/gi, (m, e: string) =>
      e[0] === '#' ? String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : Number(e.slice(1))) : (ENTITIES[e.toLowerCase()] ?? m),
    )
    .replace(/[ \t ]+/g, ' ')
    .replace(/\s*\n\s*/g, '\n')
    .replace(/\n{2,}/g, '\n')
    .trim()
    .slice(0, max)
    .trim();

const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** URL https cujo domínio está na lista da loja (subdomínios valem; entrada com caminho vale só para ele). */
export function allowedUrl(value: unknown, hosts: string[]): string | null {
  if (typeof value !== 'string') return null;
  let url: URL;
  try {
    url = new URL(value.startsWith('//') ? `https:${value}` : value);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' || url.username || url.password) return null;
  const host = url.hostname.toLowerCase();
  const ok = hosts.some((entry) => {
    const [h, ...rest] = entry.toLowerCase().split('/');
    const path = rest.length ? `/${rest.join('/')}/` : '';
    return (host === h || host.endsWith(`.${h}`)) && (!path || url.pathname.startsWith(path));
  });
  return ok ? url.href : null;
}

/** "R$ 1.299,90", 1299.9 ou 129990 (centavos) -> centavos. */
export function toCents(value: unknown, inCents = false): number | null {
  if (value === null || value === undefined || value === '') return null;
  let n: number;
  if (typeof value === 'number') n = value;
  else {
    const s = String(value).replace(/[^\d,.]/g, '');
    n = Number(s.includes(',') ? s.replace(/\./g, '').replace(',', '.') : s);
  }
  if (!Number.isFinite(n) || n <= 0) return null;
  const cents = Math.round(inCents ? n : n * 100);
  return cents >= 100 && cents <= 10_000_000 ? cents : null;
}

/** Tamanho da loja -> um dos nossos (P, M, G, GG, XG, U). Infantil, PP e numeração de calçado ficam de fora. */
export function toSize(value: unknown): Size | null {
  const s = fold(String(value ?? '')).replace(/tamanho|tam\.?/g, '').replace(/[\s.-]/g, '').toUpperCase();
  if (['P', 'S'].includes(s)) return 'P';
  if (s === 'M') return 'M';
  if (['G', 'L'].includes(s)) return 'G';
  if (['GG', 'XL'].includes(s)) return 'GG';
  if (['XG', 'XGG', 'EG', 'EGG', 'G1', 'G2', 'G3', 'G4', '2XL', 'XXL', '3XL', 'XXXL', '2G', '3G', '2GG', '4G', '5G', 'GGG', 'GGGG', '3GG', '4GG', '5GG', '4XL', '5XL', '5XG', '6XG'].includes(s)) return 'XG';
  if (['U', 'UN', 'UNICO', 'TU', 'UNI', 'UNICA', 'UNIVERSAL', 'UNISSEX'].includes(s)) return 'U';
  return null;
}

export function toCategory(name: string, storeCategory?: string | null): Category {
  const t = fold(`${name} ${storeCategory ?? ''}`);
  if (/\b(bone|caneca|copo|garrafa|squeeze|chaveiro|bola|meiao|meia|cachecol|mochila|bolsa|toalha|bandeira|almofada|luva|caneleira|chinelo|chapeu|gorro|mascara|capinha|carteira|pochete|necessaire|kit)\b/.test(t)) return 'acessorio';
  if (/\b(treino|aquecimento|pre[- ]?jogo|viagem|goleiro treino|comissao)\b/.test(t)) return 'treino';
  if (/\b(camisa|jersey|manto|uniforme)\b/.test(t) && !/\b(polo|casual|lifestyle|retro|fan)\b/.test(t)) return 'camisa';
  return 'casual';
}

const slugify = (s: string) =>
  fold(s)
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 70)
    .replace(/-+$/g, '');

/** "CAMISA RED BULL BRAGANTINO I 2026" -> "Camisa Red Bull Bragantino I 2026" (algumas lojas escrevem tudo em maiúsculas). */
const SMALL = new Set(['de', 'da', 'do', 'das', 'dos', 'e', 'com', 'para']);
export function titleCase(name: string): string {
  if (name !== name.toUpperCase() || !/[A-ZÀ-Ý]{4}/.test(name)) return name;
  return name
    .toLowerCase()
    .split(' ')
    .map((w, i) => (/^(i{1,3}|iv|rb|fc|ec)$/.test(w) ? w.toUpperCase() : i > 0 && SMALL.has(w) ? w : w.charAt(0).toUpperCase() + w.slice(1)))
    .join(' ');
}

const KIDS = /\b(infantil|juvenil|bebe|baby|kids|crianca|menino|menina|body)\b/;

/**
 * Limpa o que veio da loja: texto sem HTML, preço válido, foto e página só dos domínios da loja,
 * tamanhos normalizados. Descarta infantil e o que não tem foto, preço ou tamanho.
 * Camisas de jogo primeiro; no máximo `max` por clube.
 */
export function sanitizeProducts(raw: RawProduct[], source: StoreSource, max = MAX_PER_CLUB): OfficialProduct[] {
  const seen = new Set<string>();
  const slugs = new Set<string>();
  const out: OfficialProduct[] = [];
  for (const r of raw ?? []) {
    const name = titleCase(plain(r?.name, 90));
    if (name.length < 3 || KIDS.test(fold(name))) continue;
    const sourceRef = plain(r.ref, 60).replace(/\s+/g, '-');
    const ref = `${source.slug}:${sourceRef}`;
    if (ref.endsWith(':') || seen.has(ref)) continue;
    const priceCents = toCents(r.price, r.priceInCents);
    const image = allowedUrl(r.image, source.hosts);
    const url = allowedUrl(r.url, source.hosts);
    if (!priceCents || !image || !url) continue;
    let compareAtCents = toCents(r.listPrice, r.priceInCents);
    if (!compareAtCents || compareAtCents <= priceCents) compareAtCents = null;
    const sizes = new Map<Size, boolean>();
    for (const s of Array.isArray(r.sizes) ? r.sizes : []) {
      const size = toSize(s?.size);
      if (size) sizes.set(size, (sizes.get(size) ?? false) || s.available === true);
    }
    const category = toCategory(name, r.category);
    if (!sizes.size && category === 'acessorio') sizes.set('U', true);
    if (!sizes.size) continue;
    let slug = slugify(name) || 'produto';
    if (!slug.includes(source.slug.split('-')[0])) slug = `${source.slug}-${slug}`.slice(0, 80).replace(/-+$/g, '');
    for (let i = 2; slugs.has(slug); i++) slug = `${slug.replace(/-\d+$/, '')}-${i}`;
    seen.add(ref);
    slugs.add(slug);
    const images = [...new Set([image, ...(Array.isArray(r.images) ? r.images : []).map((u) => allowedUrl(u, source.hosts))])]
      .filter((u): u is string => !!u)
      .slice(0, MAX_PHOTOS);
    out.push({
      ref, sourceRef, slug, name, category, priceCents, compareAtCents, image, images, url,
      description: plain(r.description, 2000),
      sizes: (['P', 'M', 'G', 'GG', 'XG', 'U'] as Size[]).filter((s) => sizes.has(s)).map((size) => ({ size, available: sizes.get(size)! })),
    });
  }
  // Camisas de jogo primeiro, mantendo a ordem da loja dentro de cada categoria.
  return out.sort((a, b) => ORDER.indexOf(a.category) - ORDER.indexOf(b.category)).slice(0, max);
}
