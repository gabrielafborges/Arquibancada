/**
 * Lê a predefinição {{#invoke:sports table|...}} da Wikipédia (em inglês), que guarda
 * a classificação como parâmetros: team1=CRU, win_CRU=31, result1=CL, text_CL=...
 * Usa a ÚLTIMA tabela da página: nas edições com mata-mata (2001, 2002) é a classificação final.
 */
export interface WikiRow {
  position: number;
  code: string;
  link: string; // artigo do clube, ex.: "Cruzeiro Esporte Clube"
  wins: number;
  draws: number;
  losses: number;
  goalsFor: number;
  goalsAgainst: number;
  adjustment: number;
  points: number;
  result: string | null; // código da zona (CL, CS, R...)
}

export interface WikiTable {
  rows: WikiRow[];
  legend: Record<string, string>; // código → texto da zona
}

function lastSportsTable(wikitext: string): string | null {
  const re = /\{\{\s*#invoke:\s*sports table/gi;
  let start = -1;
  for (let m = re.exec(wikitext); m; m = re.exec(wikitext)) start = m.index;
  if (start < 0) return null;
  let depth = 0;
  for (let i = start; i < wikitext.length - 1; i++) {
    if (wikitext.startsWith('{{', i)) {
      depth++;
      i++;
    } else if (wikitext.startsWith('}}', i)) {
      depth--;
      i++;
      if (depth === 0) return wikitext.slice(start, i + 1);
    }
  }
  return null;
}

/** Tira o "|" de dentro de [[link|texto]] e {{modelo|...}} para poder separar os parâmetros. */
function protectInnerPipes(text: string): string {
  let out = '';
  let depth = 0;
  for (let i = 0; i < text.length; i++) {
    const two = text.slice(i, i + 2);
    if (two === '[[' || (two === '{{' && i > 0)) {
      depth++;
      out += two;
      i++;
    } else if ((two === ']]' || two === '}}') && depth > 0) {
      depth--;
      out += two;
      i++;
    } else {
      out += depth > 0 && text[i] === '|' ? '\u0001' : text[i];
    }
  }
  return out;
}

const plain = (value: string) =>
  value
    // {{nowrap|texto}} e {{small|texto}} guardam texto de verdade; os outros modelos somem.
    .replace(/\{\{\s*(?:nowrap|small)\s*\u0001([^{}]*)\}\}/gi, '$1')
    .replace(/\u0001/g, '|')
    .replace(/\[\[([^|\]]*)\|([^\]]*)\]\]/g, '$2')
    .replace(/\[\[([^\]]*)\]\]/g, '$1')
    .replace(/\{\{[^}]*\}\}/g, '')
    .replace(/<[^>]+>/g, '')
    .trim();

export function parseSportsTable(wikitext: string): WikiTable | null {
  const raw = lastSportsTable(wikitext.replace(/<!--[\s\S]*?-->/g, ''));
  if (!raw) return null;
  const body = protectInnerPipes(raw.slice(2, -2));
  const params: Record<string, string> = {};
  for (const part of body.split('|').slice(1)) {
    const eq = part.indexOf('=');
    if (eq > 0) params[part.slice(0, eq).trim()] = part.slice(eq + 1).trim();
  }
  const num = (key: string) => {
    const m = /[+-]?\d+/.exec(params[key] ?? '');
    return m ? Number(m[0]) : 0;
  };
  // Formato antigo: team1=CRU, team2=SAN...; formato novo: team_order=CRU, SAN, ...
  const order = params['team_order']
    ? params['team_order'].split(',').map((c) => c.trim()).filter(Boolean)
    : Array.from({ length: 60 }, (_, i) => params[`team${i + 1}`]?.trim()).filter((c): c is string => !!c);
  const rows: WikiRow[] = [];
  for (const [index, code] of order.entries()) {
    const n = index + 1;
    const name = params[`name_${code}`] ?? code;
    const link = /\[\[([^\u0001\]|]+)/.exec(name)?.[1]?.trim() ?? plain(name);
    const wins = num(`win_${code}`);
    const draws = num(`draw_${code}`);
    const adjustment = num(`adjust_points_${code}`);
    rows.push({
      position: n,
      code,
      link,
      wins,
      draws,
      losses: num(`loss_${code}`),
      goalsFor: num(`gf_${code}`),
      goalsAgainst: num(`ga_${code}`),
      adjustment,
      points: wins * 3 + draws + adjustment,
      result: (params[`result${n}`] ?? params[`result_${code}`] ?? '').trim() || null,
    });
  }
  const legend: Record<string, string> = {};
  for (const [key, value] of Object.entries(params)) {
    const m = /^text_(\w+)$/.exec(key);
    if (m) legend[m[1]!] = plain(value);
  }
  return rows.length ? { rows, legend } : null;
}

export type Zone = 'libertadores' | 'pre_libertadores' | 'sulamericana' | 'rebaixamento';

/**
 * Texto da legenda (em inglês) → zona do nosso modelo.
 * `season` é o ano do Brasileirão. Até a Libertadores de 2016 (Brasileirão de 2015), a "second stage" era a
 * fase de grupos e só a "first stage" era preliminar. A partir de 2017, first/second/third stage são todas preliminares.
 */
export function zoneFromLegend(text: string | undefined, season?: number): Zone | null {
  if (!text) return null;
  if (/relegat/i.test(text)) return 'rebaixamento';
  // "Libertadores e Sul-Americana" conta como Libertadores (a vaga mais importante).
  if (/libertadores/i.test(text)) {
    const qualifying = season !== undefined && season <= 2015 ? /(first|preliminary)\s+(stage|round)|qualifying/i : /(first|second|third|preliminary)\s+(stage|round)|qualifying/i;
    return qualifying.test(text) ? 'pre_libertadores' : 'libertadores';
  }
  if (/sudamericana/i.test(text)) return 'sulamericana';
  return null;
}
