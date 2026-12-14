import type { RawPlayer, SquadGroup, SquadSource } from './types.js';

export interface SquadPlayer {
  name: string;
  number: string | null;
  group: SquadGroup;
  /** Posição como o clube escreve, já limpa (ex.: "Lateral-esquerdo"). */
  position: string | null;
  photo: string | null;
  nationality: string | null;
  birthDate: string | null;
}

const clean = (v: unknown, max: number): string =>
  typeof v === 'string' || typeof v === 'number' ? String(v).replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim().slice(0, max) : '';

const fold = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** Agrupa pela palavra-chave da posição, como o clube escreve. */
export function groupOf(position: string): SquadGroup | null {
  const p = fold(position);
  if (/goleir|goalkeeper|\bgk\b|\bgol\b/.test(p)) return 'Goleiros';
  if (/zagueir|lateral|defens|defender|\bzag\b|\blat\b|\bld\b|\ble\b/.test(p)) return 'Defensores';
  if (/volante|meia|meio|midfield|\bmei\b|\bvol\b/.test(p)) return 'Meio-campistas';
  if (/atacante|ponta|centroavante|avante|forward|extremo|\bata\b|\batq\b/.test(p)) return 'Atacantes';
  return null;
}

/**
 * Só https e só dos domínios do próprio clube. Uma entrada com caminho ("storage.googleapis.com/pasta-do-clube")
 * vale só para aquela pasta: serve para hospedagens compartilhadas, em que o domínio sozinho não prova nada.
 */
export function safePhoto(value: unknown, hosts: string[]): string | null {
  if (typeof value !== 'string' || !value) return null;
  try {
    const u = new URL(value);
    if (u.protocol !== 'https:') return null;
    const h = u.hostname.toLowerCase();
    const ok = hosts.some((entry) => {
      const [d, ...path] = entry.split('/');
      if (path.length) return h === d && u.pathname.startsWith(`/${path.join('/')}/`);
      return h === d || h.endsWith(`.${d}`);
    });
    return ok ? u.href : null;
  } catch {
    return null;
  }
}

/** Limpa o que veio do site: texto sem HTML, número de 1 a 2 dígitos, foto só https do clube, sem repetidos. */
export function sanitizeSquad(raw: RawPlayer[], source: Pick<SquadSource, 'photoHosts'>): SquadPlayer[] {
  const seen = new Set<string>();
  const out: SquadPlayer[] = [];
  for (const r of raw.slice(0, 80)) {
    const name = clean(r.name, 60);
    if (!name || seen.has(fold(name))) continue;
    seen.add(fold(name));
    const position = clean(r.position, 40) || null;
    const number = clean(r.number, 3);
    out.push({
      name,
      number: /^\d{1,2}$/.test(number) ? number : null,
      group: (position && groupOf(position)) || 'Outros',
      position,
      photo: safePhoto(r.photo, source.photoHosts),
      nationality: clean(r.nationality, 40) || null,
      birthDate: clean(r.birthDate, 20) || null,
    });
  }
  return out;
}
