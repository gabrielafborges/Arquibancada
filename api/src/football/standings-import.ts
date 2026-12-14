import type { Sql, Tx } from '../db.js';
import { parseSportsTable, zoneFromLegend, type WikiTable, type Zone } from './wiki-table.js';

/**
 * Importa a tabela de uma temporada do Brasileirão.
 *  - 2006 em diante: números da ESPN (API pública, sem chave).
 *  - 2000 a 2005: números da Wikipédia (a ESPN não tem essas edições).
 *  - Zonas (Libertadores, Sul-Americana, rebaixamento) de todos os anos: Wikipédia,
 *    porque elas mudam de ano para ano e a ESPN não informa.
 */
export const FIRST_SEASON = 2000;
export const FIRST_ESPN_SEASON = 2006;
export const USER_AGENT = 'Arquibancada/1.0 (importador de tabelas; projeto pessoal)';

/** Cores de clubes que entram pela primeira vez (promovidos da Série B que ainda não estavam no banco). */
const NEW_CLUB_COLORS: Record<number, [string, string]> = {
  18127: ['#F2C200', '#111111'], // Novorizontino
  9973: ['#C8102E', '#FFFFFF'], // Vila Nova
};

/** Quantos sobem da Série B (e caem da Série A) por temporada nos pontos corridos com 20 clubes. */
const PROMOTED = 4;

// A ESPN tem ids duplicados para alguns clubes ao longo dos anos.
export const ESPN_ALIASES: Record<number, number> = { 5266: 3395, 4929: 6274, 10982: 6154 };

// Artigo da Wikipédia (sem acento, minúsculo) → slug do clube. A ordem importa (Barueri antes de Grêmio etc.).
const WIKI_CLUBS: [RegExp, string][] = [
  [/barueri/, 'gremio-barueri'],
  [/botafogo futebol clube \(sp\)|botafogo-sp|ribeirao preto/, 'botafogo-sp'],
  [/america futebol clube \(mg\)|america mineiro/, 'america-mg'],
  [/america futebol clube \(rn\)|america-rn/, 'america-rn'],
  [/atletico goianiense/, 'atletico-go'],
  [/atletico mineiro/, 'atletico-mg'],
  [/atletico paranaense|athletico/, 'athletico-pr'],
  [/sport club do recife|^sport recife/, 'sport'],
  [/cruzeiro/, 'cruzeiro'],
  [/fluminense/, 'fluminense'],
  [/goias/, 'goias'],
  [/vasco/, 'vasco'],
  [/^sao paulo f/, 'sao-paulo'],
  [/ponte preta/, 'ponte-preta'],
  [/internacional/, 'internacional'],
  [/gremio/, 'gremio'],
  [/palmeiras/, 'palmeiras'],
  [/bahia/, 'bahia'],
  [/guarani/, 'guarani'],
  [/^santos/, 'santos'],
  [/flamengo/, 'flamengo'],
  [/botafogo/, 'botafogo'],
  [/portuguesa/, 'portuguesa'],
  [/vitoria/, 'vitoria'],
  [/juventude/, 'juventude'],
  [/gama/, 'gama'],
  [/coritiba/, 'coritiba'],
  [/corinthians/, 'corinthians'],
  [/santa cruz/, 'santa-cruz'],
  [/sao caetano/, 'sao-caetano'],
  [/parana clube/, 'parana'],
  [/figueirense/, 'figueirense'],
  [/paysandu/, 'paysandu'],
  [/criciuma/, 'criciuma'],
  [/fortaleza/, 'fortaleza'],
  [/brasiliense/, 'brasiliense'],
];

const normalize = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

export function slugFromWikiLink(link: string): string | null {
  const key = normalize(link);
  return WIKI_CLUBS.find(([re]) => re.test(key))?.[1] ?? null;
}

function seasonInfo(year: number): { name: string; format: 'pontos_corridos' | 'mata_mata' | 'copa_jh'; note: string | null } {
  if (year === 2000) {
    return {
      name: 'Copa João Havelange 2000',
      format: 'copa_jh',
      note: 'Em 2000 o Brasileiro foi a Copa João Havelange. A tabela é a da primeira fase do Módulo Azul; o título foi decidido no mata-mata.',
    };
  }
  if (year <= 2002) {
    return { name: `Brasileirão ${year}`, format: 'mata_mata', note: 'Classificação final: fase de pontos corridos e mata-mata entre os oito primeiros.' };
  }
  return { name: `Brasileirão ${year}`, format: 'pontos_corridos', note: null };
}

// Campeões decididos fora da ordem da tabela.
const CHAMPION_OVERRIDE: Record<number, string> = { 2000: 'vasco' };

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** GET com até 4 tentativas; em 429/503 espera o Retry-After (ou 5 s, 10 s, 20 s). */
async function getJson<T>(url: string): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    const res = await fetch(url, { headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' }, signal: AbortSignal.timeout(20_000) });
    if (res.ok) {
      const text = await res.text();
      try {
        return JSON.parse(text) as T;
      } catch {
        if (attempt >= 4) throw new Error(`Resposta inválida de ${new URL(url).host}`);
      }
    } else if ((res.status !== 429 && res.status < 500) || attempt >= 4) {
      throw new Error(`HTTP ${res.status} em ${new URL(url).host}`);
    }
    const retryAfter = Number(res.headers.get('retry-after'));
    await sleep(Number.isFinite(retryAfter) && retryAfter > 0 ? Math.min(retryAfter, 60) * 1000 : 5000 * 2 ** (attempt - 1));
  }
}

export async function fetchWikiTable(year: number): Promise<WikiTable | null> {
  const title = year === 2000 ? 'Copa João Havelange Group Blue' : `${year} Campeonato Brasileiro Série A`;
  const url = `https://en.wikipedia.org/w/api.php?action=parse&format=json&formatversion=2&redirects=1&prop=wikitext&page=${encodeURIComponent(title)}`;
  const data = await getJson<{ parse?: { wikitext?: string } }>(url);
  return data.parse?.wikitext ? parseSportsTable(data.parse.wikitext) : null;
}

interface EspnEntry {
  team: { id: string; displayName: string; shortDisplayName?: string; abbreviation?: string; logos?: { href: string }[] };
  stats: { name: string; value?: number }[];
}

export async function fetchEspnTable(year: number, league: 'bra.1' | 'bra.2' = 'bra.1'): Promise<EspnEntry[] | null> {
  const data = await getJson<{ children?: { standings?: { entries?: EspnEntry[] } }[] }>(
    `https://site.api.espn.com/apis/v2/sports/soccer/${league}/standings?season=${year}`,
  );
  const entries = data.children?.[0]?.standings?.entries;
  return entries?.length ? entries : null;
}

interface Row {
  position: number;
  clubId: string;
  played: number;
  wins: number;
  draws: number;
  losses: number;
  goalsFor: number;
  goalsAgainst: number;
  points: number;
  adjustment: number;
  zone: Zone | null;
}

/** Clube da ESPN que ainda não está no banco (um promovido novo, por exemplo) é criado com cores neutras. */
async function clubFromEspn(tx: Tx, entry: EspnEntry): Promise<string> {
  const espnId = ESPN_ALIASES[Number(entry.team.id)] ?? Number(entry.team.id);
  const [found] = await tx<{ id: string }[]>`select id from clubs where espn_id = ${espnId}`;
  if (found) return found.id;
  const name = entry.team.displayName.slice(0, 60);
  const slug = normalize(name).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || `clube-${espnId}`;
  const letters = normalize(entry.team.abbreviation ?? name).toUpperCase().replace(/[^A-Z]/g, '');
  const abbreviation = (letters.length >= 2 ? letters : normalize(name).toUpperCase().replace(/[^A-Z]/g, '')).slice(0, 3).padEnd(2, 'X');
  const logo = entry.team.logos?.[0]?.href?.startsWith('https://') ? entry.team.logos[0].href : null;
  const [created] = await tx<{ id: string }[]>`
    insert into clubs (slug, name, short_name, abbreviation, espn_id, logo_url, primary_color, secondary_color)
    values (${slug}, ${name}, ${(entry.team.shortDisplayName ?? name).slice(0, 30)}, ${abbreviation}, ${espnId}, ${logo},
            ${NEW_CLUB_COLORS[espnId]?.[0] ?? '#5B6B82'}, ${NEW_CLUB_COLORS[espnId]?.[1] ?? '#E2E8F0'})
    on conflict (slug) do update set espn_id = coalesce(clubs.espn_id, excluded.espn_id)
    returning id
  `;
  return created!.id;
}

export interface ImportResult {
  year: number;
  rows: number;
  source: 'espn' | 'wikipedia';
  zones: number;
  /** Preenchido quando a Wikipédia falhou e as zonas anteriores foram mantidas. */
  warning: string | null;
}

/**
 * Temporada que ainda não começou (a ESPN ainda não tem tabela): os 16 que ficaram na Série A
 * mais os 4 primeiros da Série B do ano anterior, todos com zero e em ordem alfabética.
 */
export async function prepareUpcomingSeason(sql: Sql, year: number): Promise<ImportResult> {
  const [previous] = await sql<{ finished: boolean; format: string }[]>`select finished, format from seasons where year = ${year - 1}`;
  if (!previous) throw new Error(`Importe ${year - 1} antes de preparar ${year}.`);
  if (!previous.finished) throw new Error(`${year - 1} ainda não terminou; os promovidos ainda não estão definidos.`);

  const serieB = await fetchEspnTable(year - 1, 'bra.2');
  if (!serieB) throw new Error(`A ESPN não tem a Série B de ${year - 1}.`);
  const rank = (e: EspnEntry) => e.stats.find((st) => st.name === 'rank')?.value ?? 99;
  const promoted = [...serieB].sort((a, b) => rank(a) - rank(b)).slice(0, PROMOTED);

  return sql.begin(async (tx) => {
    const stayed = await tx<{ id: string }[]>`
      select club_id as id from standings
      where season_year = ${year - 1}
        and position <= (select count(*) from standings where season_year = ${year - 1}) - ${PROMOTED}
    `;
    const ids = [...stayed.map((r) => r.id)];
    for (const e of promoted) ids.push(await clubFromEspn(tx, e));
    const clubs = await tx<{ id: string; name: string }[]>`select id, name from clubs where id in ${tx(ids)}`;
    clubs.sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));

    const info = seasonInfo(year);
    const note = 'A temporada ainda não começou: os clubes aparecem em ordem alfabética.';
    await tx`
      insert into seasons (year, name, format, note, champion_club_id, source, finished, updated_at)
      values (${year}, ${info.name}, ${info.format}, ${note}, null, 'espn', false, now())
      on conflict (year) do update set name = excluded.name, format = excluded.format, note = excluded.note,
        champion_club_id = null, source = excluded.source, finished = false, updated_at = now()
    `;
    await tx`delete from standings where season_year = ${year}`;
    let position = 0;
    for (const c of clubs) {
      position++;
      await tx`
        insert into standings (season_year, position, club_id, played, wins, draws, losses, goals_for, goals_against, points, points_adjustment, zone)
        values (${year}, ${position}, ${c.id}, 0, 0, 0, 0, 0, 0, 0, 0, null)
      `;
    }
    return { year, rows: clubs.length, source: 'espn' as const, zones: 0, warning: null };
  });
}

export async function importSeason(sql: Sql, year: number): Promise<ImportResult> {
  const espnFirst = year >= FIRST_ESPN_SEASON ? await fetchEspnTable(year) : null;
  // Sem tabela na ESPN para um ano recente: é a próxima temporada, que ainda não começou.
  // Só vale para depois da última temporada com jogos: uma falha da ESPN num ano antigo não apaga a tabela dele.
  if (year >= FIRST_ESPN_SEASON && !espnFirst) {
    const [{ latest }] = await sql<{ latest: number | null }[]>`select max(season_year) as latest from standings where played > 0`;
    if (latest !== null && year > latest) return prepareUpcomingSeason(sql, year);
  }

  let wikiError: string | null = null;
  const espn = espnFirst;
  const wiki = await fetchWikiTable(year).catch((e: Error) => {
    wikiError = e.message;
    return null;
  });

  return sql.begin(async (tx) => {
    // Sem Wikipédia, as zonas já gravadas continuam valendo.
    const previous = wiki
      ? new Map<number, Zone | null>()
      : new Map((await tx<{ position: number; zone: Zone | null }[]>`select position, zone from standings where season_year = ${year}`).map((r) => [r.position, r.zone]));
    const zoneAt = (position: number): Zone | null => {
      if (!wiki) return previous.get(position) ?? null;
      const row = wiki.rows[position - 1];
      return row ? zoneFromLegend(wiki.legend[row.result ?? ''], year) : null;
    };

    let rows: Row[];
    let source: 'espn' | 'wikipedia';
    if (espn) {
      source = 'espn';
      rows = [];
      for (const e of espn) {
        const stat = (n: string) => e.stats.find((s) => s.name === n)?.value ?? 0;
        rows.push({
          position: stat('rank'),
          clubId: await clubFromEspn(tx, e),
          played: stat('gamesPlayed'),
          wins: stat('wins'),
          draws: stat('ties'),
          losses: stat('losses'),
          goalsFor: stat('pointsFor'),
          goalsAgainst: stat('pointsAgainst'),
          points: stat('points'),
          adjustment: -Math.abs(stat('deductions')),
          zone: null,
        });
      }
      // Antes da 1ª rodada, todos com zero: ordem alfabética (como nos sites oficiais).
      if (rows.every((r) => r.played === 0)) {
        const names = new Map((await tx<{ id: string; name: string }[]>`select id, name from clubs where id in ${tx(rows.map((r) => r.clubId))}`).map((c) => [c.id, c.name]));
        rows.sort((a, b) => (names.get(a.clubId) ?? '').localeCompare(names.get(b.clubId) ?? '', 'pt-BR'));
      }
      // A ESPN às vezes repete posição em empate: a ordem da lista desempata.
      rows.forEach((r, i) => (r.position = i + 1));
    } else if (wiki) {
      source = 'wikipedia';
      const slugs = wiki.rows.map((r) => slugFromWikiLink(r.link));
      const missing = wiki.rows.filter((_, i) => !slugs[i]).map((r) => r.link);
      if (missing.length) throw new Error(`Clubes sem correspondência em ${year}: ${missing.join(', ')}`);
      const ids = await tx<{ id: string; slug: string }[]>`select id, slug from clubs where slug in ${tx(slugs as string[])}`;
      const idBySlug = new Map(ids.map((c) => [c.slug, c.id]));
      rows = wiki.rows.map((r, i) => {
        const clubId = idBySlug.get(slugs[i]!);
        if (!clubId) throw new Error(`Clube ${slugs[i]} não está no banco.`);
        return {
          position: r.position,
          clubId,
          played: r.wins + r.draws + r.losses,
          wins: r.wins,
          draws: r.draws,
          losses: r.losses,
          goalsFor: r.goalsFor,
          goalsAgainst: r.goalsAgainst,
          points: r.points,
          adjustment: r.adjustment,
          zone: null,
        };
      });
    } else {
      throw new Error(`Nenhuma fonte tem a tabela de ${year}.`);
    }
    for (const r of rows) r.zone = zoneAt(r.position);

    const info = seasonInfo(year);
    const games = 2 * (rows.length - 1);
    const finished = info.format !== 'pontos_corridos' || rows.every((r) => r.played >= games);
    const overrideSlug = CHAMPION_OVERRIDE[year];
    const [override] = overrideSlug ? await tx<{ id: string }[]>`select id from clubs where slug = ${overrideSlug}` : [];
    const championId = finished ? (override?.id ?? rows[0]!.clubId) : null;

    await tx`
      insert into seasons (year, name, format, note, champion_club_id, source, finished, updated_at)
      values (${year}, ${info.name}, ${info.format}, ${info.note}, ${championId}, ${source}, ${finished}, now())
      on conflict (year) do update set name = excluded.name, format = excluded.format, note = excluded.note,
        champion_club_id = excluded.champion_club_id, source = excluded.source, finished = excluded.finished, updated_at = now()
    `;
    await tx`delete from standings where season_year = ${year}`;
    for (const r of rows) {
      await tx`
        insert into standings (season_year, position, club_id, played, wins, draws, losses, goals_for, goals_against, points, points_adjustment, zone)
        values (${year}, ${r.position}, ${r.clubId}, ${r.played}, ${r.wins}, ${r.draws}, ${r.losses}, ${r.goalsFor}, ${r.goalsAgainst},
                ${r.points}, ${r.adjustment}, ${r.zone})
      `;
    }
    const warning = wiki ? null : `Wikipédia indisponível (${wikiError ?? 'página sem tabela'}); zonas anteriores mantidas.`;
    return { year, rows: rows.length, source, zones: rows.filter((r) => r.zone).length, warning };
  });
}
