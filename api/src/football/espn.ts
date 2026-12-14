import { USER_AGENT } from './standings-import.js';

/** Utilitários para ler a API pública da ESPN com segurança (tudo que vem de fora é tratado como dado não confiável). */

export type JsonFetcher = (url: string) => Promise<unknown>;

export const ESPN_SITE = 'https://site.api.espn.com/apis/site/v2/sports/soccer/bra.1';

export const defaultFetcher: JsonFetcher = async (url) => {
  const res = await fetch(url, { headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' }, signal: AbortSignal.timeout(10_000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
};

/** Só links e imagens https da própria ESPN: nada de javascript:, http: ou domínio de terceiros. */
const SAFE_HOST = /^(?:[a-z0-9-]+\.)*(?:espn\.com\.br|espn\.com|espncdn\.com|espnmedia-cdn\.akamaized\.net)$/;
export function safeUrl(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  try {
    const u = new URL(value);
    return u.protocol === 'https:' && SAFE_HOST.test(u.hostname) ? u.href : null;
  } catch {
    return null;
  }
}

export const text = (value: unknown, max = 220): string => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : '');
export const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' ? (v as Record<string, unknown>) : {});
export const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
export const num = (v: unknown): number | null => {
  const n = typeof v === 'number' ? v : Number.parseFloat(String(v ?? ''));
  return Number.isFinite(n) ? n : null;
};

/** Cache em memória com validade por item; se a busca falhar, devolve a última cópia boa (se houver). */
export class TtlCache {
  private readonly store = new Map<string, { at: number; ttl: number; value: unknown }>();

  constructor(
    private readonly now: () => number = Date.now,
    private readonly maxEntries = 500,
  ) {}

  async get<T>(key: string, load: () => Promise<T>, ttlOf: (value: T) => number): Promise<T> {
    const hit = this.store.get(key);
    if (hit && this.now() - hit.at < hit.ttl) return hit.value as T;
    try {
      const value = await load();
      if (this.store.size >= this.maxEntries) this.store.delete(this.store.keys().next().value!);
      this.store.set(key, { at: this.now(), ttl: ttlOf(value), value });
      return value;
    } catch (e) {
      if (hit) return hit.value as T;
      throw e;
    }
  }
}
