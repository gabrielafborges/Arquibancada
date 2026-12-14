import type { Sql } from "../db.js";
import { HttpError, notFound } from "../shared/http-error.js";
import {
  arr,
  defaultFetcher,
  ESPN_SITE,
  num,
  obj,
  safeUrl,
  text,
  TtlCache,
  type JsonFetcher,
} from "./espn.js";
import type { ClubBadge } from "./football.service.js";
import type { FeedItem } from "./home-feed.service.js";
import { ESPN_ALIASES } from "./standings-import.js";

/**
 * Central de jogos e clubes. Os dados de partidas, elencos e notícias vêm da ESPN, buscados pelo servidor
 * (com cache) e devolvidos já traduzidos para o nosso formato, para o site mostrar tudo sem mandar o
 * torcedor para outro lugar. Tabela, títulos e histórico vêm do nosso banco.
 */

export type MatchState = "agendado" | "ao_vivo" | "encerrado";

export interface Side {
  club: ClubBadge | null;
  name: string;
  abbreviation: string;
  logoUrl: string | null;
  score: number | null;
  winner: boolean;
}

export interface MatchSummary {
  id: string;
  date: string;
  state: MatchState;
  clock: string | null;
  venue: { name: string; city: string } | null;
  home: Side;
  away: Side;
}

export interface MatchEvent {
  minute: string;
  kind:
    "gol" | "gol_contra" | "penalti" | "amarelo" | "vermelho" | "substituicao";
  side: "home" | "away";
  player: string;
  detail: string | null;
}

export interface MatchStat {
  key: string;
  label: string;
  home: string;
  away: string;
  /** Lado com o melhor número (menos faltas e cartões é melhor). */
  better: "home" | "away" | null;
}

export interface LineupPlayer {
  jersey: string;
  name: string;
  position: string;
  subbedIn: boolean;
  subbedOut: boolean;
}

export interface Lineup {
  formation: string | null;
  starters: LineupPlayer[];
  bench: LineupPlayer[];
}

export interface MatchDetail extends MatchSummary {
  season: number | null;
  statusText: string;
  attendance: number | null;
  referee: string | null;
  positions: { home: number | null; away: number | null };
  events: MatchEvent[];
  stats: MatchStat[];
  lineups: { home: Lineup | null; away: Lineup | null };
  commentary: { minute: string; text: string }[];
}

export interface ClubPage {
  club: ClubBadge;
  standingSummary: string | null;
  current: {
    year: number;
    position: number;
    played: number;
    wins: number;
    draws: number;
    losses: number;
    points: number;
  } | null;
  titles: number[];
  history: {
    year: number;
    position: number;
    clubs: number;
    points: number;
    zone: string | null;
  }[];
  matches: MatchSummary[];
  roster: {
    group: string;
    players: {
      jersey: string | null;
      name: string;
      age: number | null;
      nationality: string | null;
    }[];
  }[];
  news: FeedItem[];
  market: FeedItem[];
}

const MIN = 60_000;
const MARKET =
  /contrat|transfer|renova|mercado|propost|negocia|reforç|\balvo\b|venda|vender|comprar|emprést|emprestad|acerto|sondag|interesse|saída|rescis|chegada|janela|multa/i;

const STAT_LABELS: [key: string, label: string, lowerIsBetter?: boolean][] = [
  ["possessionPct", "Posse de bola"],
  ["totalShots", "Chutes"],
  ["shotsOnTarget", "Chutes no gol"],
  ["totalPasses", "Passes"],
  ["passAccuracy", "Precisão de passe"],
  ["wonCorners", "Escanteios"],
  ["saves", "Defesas"],
  ["foulsCommitted", "Faltas", true],
  ["yellowCards", "Cartões amarelos", true],
  ["redCards", "Cartões vermelhos", true],
  ["offsides", "Impedimentos", true],
];

const POSITION_GROUP: Record<string, string> = {
  G: "Goleiros",
  GK: "Goleiros",
  D: "Defensores",
  M: "Meio-campistas",
  F: "Atacantes",
  A: "Atacantes",
};

/** Sem acento e em minúsculas, para comparar nomes. */
const fold = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** O título cita o clube pelo nome ou pelo nome curto (ex.: "Cruzeiro", "Atlético-MG"), como palavra inteira? */
function mentions(title: string, club: Pick<ClubBadge, "name" | "shortName">): boolean {
  const t = fold(title);
  const isLetter = (c: string | undefined) => !!c && /[a-z0-9]/.test(c);
  return [club.name, club.shortName].some((raw) => {
    const n = fold(raw);
    for (let i = t.indexOf(n); i !== -1; i = t.indexOf(n, i + 1)) {
      if (!isLetter(t[i - 1]) && !isLetter(t[i + n.length])) return true;
    }
    return false;
  });
}

export class MatchCenterService {
  private readonly cache: TtlCache;

  constructor(
    private readonly sql: Sql,
    private readonly fetchJson: JsonFetcher = defaultFetcher,
    now: () => number = Date.now,
  ) {
    this.cache = new TtlCache(now);
  }

  // ---------- clubes do banco ----------

  private async clubsByEspnId(): Promise<Map<number, ClubBadge>> {
    const rows = await this.sql<(ClubBadge & { espnId: number })[]>`
      select id, slug, name, short_name as "shortName", abbreviation, logo_url as "logoUrl",
        primary_color as "primaryColor", secondary_color as "secondaryColor", espn_id as "espnId"
      from clubs where espn_id is not null
    `;
    return new Map(rows.map(({ espnId, ...club }) => [espnId, club]));
  }

  private clubOf(
    clubs: Map<number, ClubBadge>,
    espnId: unknown,
  ): ClubBadge | null {
    const id = Number(espnId);
    if (!Number.isInteger(id)) return null;
    return clubs.get(ESPN_ALIASES[id] ?? id) ?? null;
  }

  // ---------- partidas ----------

  private side(
    clubs: Map<number, ClubBadge>,
    raw: Record<string, unknown>,
    state: unknown,
  ): Side {
    const team = obj(raw["team"]);
    const scoreRaw = raw["score"];
    const score = num(
      typeof scoreRaw === "object" ? obj(scoreRaw)["value"] : scoreRaw,
    );
    const logo = team["logo"] ?? obj(arr(team["logos"])[0])["href"];
    return {
      club: this.clubOf(clubs, team["id"]),
      name: text(team["shortDisplayName"] ?? team["displayName"], 40),
      abbreviation: text(team["abbreviation"], 4),
      logoUrl: safeUrl(logo),
      score: state === "pre" || score === null ? null : score,
      winner: raw["winner"] === true,
    };
  }

  private summaryFrom(
    clubs: Map<number, ClubBadge>,
    event: unknown,
  ): MatchSummary | null {
    const e = obj(event);
    const comp = obj(arr(e["competitions"])[0]);
    const sides = arr(comp["competitors"]).map(obj);
    const home = sides.find((s) => s["homeAway"] === "home");
    const away = sides.find((s) => s["homeAway"] === "away");
    const id = text(String(e["id"] ?? ""), 20);
    if (!home || !away || !/^\d+$/.test(id)) return null;
    const status = obj(comp["status"] ?? e["status"]);
    const state = obj(status["type"])["state"];
    const venue = obj(comp["venue"]);
    const venueName = text(venue["fullName"], 80);
    return {
      id,
      date: text(e["date"] ?? comp["date"], 30),
      state:
        state === "post"
          ? "encerrado"
          : state === "in"
            ? "ao_vivo"
            : "agendado",
      clock: state === "in" ? text(status["displayClock"], 10) || null : null,
      venue: venueName
        ? { name: venueName, city: text(obj(venue["address"])["city"], 60) }
        : null,
      home: this.side(clubs, home, state),
      away: this.side(clubs, away, state),
    };
  }

  /** Todos os jogos da Série A de uma temporada (vazio se a tabela ainda não saiu). */
  async seasonMatches(
    season: number,
  ): Promise<{ season: number; matches: MatchSummary[] }> {
    const clubs = await this.clubsByEspnId();
    const events = await this.cache.get(
      `season:${season}`,
      async () => {
        const data = obj(
          await this.fetchJson(
            `${ESPN_SITE}/scoreboard?dates=${season}&limit=500&lang=pt&region=br`,
          ),
        );
        // A ESPN devolve outra temporada quando a pedida ainda não existe: confere o ano.
        const year =
          num(obj(data["season"])["year"]) ??
          num(obj(obj(arr(data["leagues"])[0])["season"])["year"]);
        return year === season ? arr(data["events"]) : [];
      },
      (ev) => (ev.length ? 15 * MIN : 60 * MIN),
    );
    const matches = events
      .map((e) => this.summaryFrom(clubs, e))
      .filter((m): m is MatchSummary => !!m)
      .sort((a, b) => a.date.localeCompare(b.date));
    return { season, matches };
  }

  async match(id: string): Promise<MatchDetail> {
    const data = await this.cache
      .get(
        `match:${id}`,
        async () =>
          obj(
            await this.fetchJson(
              `${ESPN_SITE}/summary?event=${id}&lang=pt&region=br`,
            ),
          ),
        (d) => {
          const state = obj(
            obj(obj(arr(obj(d["header"])["competitions"])[0])["status"])[
              "type"
            ],
          )["state"];
          return state === "post"
            ? 6 * 60 * MIN
            : state === "in"
              ? 30_000
              : 10 * MIN;
        },
      )
      .catch(() => {
        throw new HttpError(
          503,
          "Os dados deste jogo não estão disponíveis agora. Tente de novo daqui a pouco.",
        );
      });
    const clubs = await this.clubsByEspnId();
    const header = obj(data["header"]);
    const comp = obj(arr(header["competitions"])[0]);
    const base = this.summaryFrom(clubs, {
      id,
      date: comp["date"],
      competitions: [{ ...comp, venue: obj(data["gameInfo"])["venue"] }],
    });
    if (!base) throw notFound("Jogo");

    const homeId = String(
      obj(
        obj(
          arr(comp["competitors"])
            .map(obj)
            .find((c) => c["homeAway"] === "home"),
        )["team"],
      )["id"] ?? "",
    );
    const sideOf = (teamId: unknown): "home" | "away" =>
      String(teamId) === homeId ? "home" : "away";
    const season = num(obj(header["season"])["year"]);
    const gameInfo = obj(data["gameInfo"]);
    const referee = arr(gameInfo["officials"]).map(obj)[0];

    return {
      ...base,
      season,
      statusText: text(obj(obj(comp["status"])["type"])["description"], 40),
      attendance: num(gameInfo["attendance"]) || null,
      referee: referee
        ? text(referee["displayName"] ?? referee["fullName"], 60) || null
        : null,
      positions: await this.positions(season, base.home.club, base.away.club),
      events: this.events(data, sideOf),
      stats: this.stats(data, homeId),
      lineups: this.lineups(data, homeId),
      commentary: arr(data["commentary"])
        .map(obj)
        .map((c) => ({
          minute: text(obj(c["time"])["displayValue"], 10),
          text: text(c["text"], 300),
        }))
        .filter((c) => c.text)
        .reverse()
        .slice(0, 200),
    };
  }

  private async positions(
    season: number | null,
    home: ClubBadge | null,
    away: ClubBadge | null,
  ) {
    if (!season || (!home && !away)) return { home: null, away: null };
    const ids = [home?.id, away?.id].filter((x): x is string => !!x);
    const rows = await this.sql<{ club_id: string; position: number }[]>`
      select club_id, position from standings where season_year = ${season} and club_id in ${this.sql(ids)}
    `;
    const pos = (c: ClubBadge | null) =>
      rows.find((r) => r.club_id === c?.id)?.position ?? null;
    return { home: pos(home), away: pos(away) };
  }

  private events(
    data: Record<string, unknown>,
    sideOf: (teamId: unknown) => "home" | "away",
  ): MatchEvent[] {
    const out: MatchEvent[] = [];
    for (const raw of arr(data["keyEvents"])) {
      const k = obj(raw);
      const type = String(obj(k["type"])["type"] ?? "");
      const typeText = String(obj(k["type"])["text"] ?? "").toLowerCase();
      let kind: MatchEvent["kind"] | null = null;
      if (k["scoringPlay"] === true)
        kind =
          type.includes("own") || typeText.includes("contra")
            ? "gol_contra"
            : type.includes("penalty") || typeText.includes("pênalti")
              ? "penalti"
              : "gol";
      else if (type === "yellow-card") kind = "amarelo";
      else if (type.includes("red-card")) kind = "vermelho";
      else if (type === "substitution") kind = "substituicao";
      if (!kind) continue;
      const people = arr(k["participants"]).map((p) =>
        text(obj(obj(p)["athlete"])["displayName"], 60),
      );
      if (!people[0]) continue;
      out.push({
        minute: text(obj(k["clock"])["displayValue"], 10),
        kind,
        side: sideOf(obj(k["team"])["id"]),
        player: people[0],
        detail: people[1] || null,
      });
    }
    return out;
  }

  private stats(data: Record<string, unknown>, homeId: string): MatchStat[] {
    const teams = arr(obj(data["boxscore"])["teams"]).map(obj);
    const byTeam = (home: boolean) => {
      const t = teams.find(
        (x) => (String(obj(x["team"])["id"]) === homeId) === home,
      );
      const map = new Map(
        arr(t?.["statistics"])
          .map(obj)
          .map((s) => [String(s["name"]), num(s["displayValue"])]),
      );
      const passes = map.get("totalPasses");
      const accurate = map.get("accuratePasses");
      if (passes && accurate !== undefined && accurate !== null)
        map.set("passAccuracy", Math.round((accurate / passes) * 100));
      return map;
    };
    const home = byTeam(true);
    const away = byTeam(false);
    const out: MatchStat[] = [];
    for (const [key, label, lowerIsBetter] of STAT_LABELS) {
      const h = home.get(key);
      const a = away.get(key);
      if (h === undefined || h === null || a === undefined || a === null)
        continue;
      const pct = key === "possessionPct" || key === "passAccuracy";
      const fmt = (v: number) =>
        pct ? `${Math.round(v)}%` : String(Math.round(v));
      const better =
        h === a ? null : h > a !== !!lowerIsBetter ? "home" : "away";
      out.push({ key, label, home: fmt(h), away: fmt(a), better });
    }
    return out;
  }

  private lineups(
    data: Record<string, unknown>,
    homeId: string,
  ): MatchDetail["lineups"] {
    const rosters = arr(data["rosters"]).map(obj);
    const lineup = (home: boolean): Lineup | null => {
      const r = rosters.find(
        (x) => (String(obj(x["team"])["id"]) === homeId) === home,
      );
      const players = arr(r?.["roster"]).map(obj);
      if (!players.length) return null;
      const player = (p: Record<string, unknown>): LineupPlayer => ({
        jersey: text(p["jersey"], 3),
        name: text(obj(p["athlete"])["displayName"], 60),
        position: text(obj(p["position"])["abbreviation"], 4),
        subbedIn: p["subbedIn"] === true,
        subbedOut: p["subbedOut"] === true,
      });
      return {
        formation: text(r?.["formation"], 10) || null,
        starters: players.filter((p) => p["starter"] === true).map(player),
        bench: players.filter((p) => p["starter"] !== true).map(player),
      };
    };
    return { home: lineup(true), away: lineup(false) };
  }

  // ---------- notícias e mercado ----------


  private async newsFeed(
    path: string,
    clubs: Map<number, ClubBadge>,
  ): Promise<FeedItem[]> {
    const articles = await this.cache.get(
      `news:${path}`,
      async () =>
        arr(
          obj(
            await this.fetchJson(
              `${ESPN_SITE}/news?limit=50&lang=pt&region=br${path}`,
            ),
          )["articles"],
        ),
      () => 10 * MIN,
    );
    const items: FeedItem[] = [];
    for (const raw of articles) {
      const a = obj(raw);
      const url = safeUrl(obj(obj(a["links"])["web"])["href"]);
      const title = text(a["headline"], 160);
      if (!url || !title) continue;
      const image = obj(arr(a["images"])[0]);
      const clubIds = arr(a["categories"])
        .map(obj)
        .filter((c) => c["type"] === "team")
        .map((c) => this.clubOf(clubs, c["teamId"])?.id)
        .filter((id): id is string => !!id);
      items.push({
        id: text(String(a["id"] ?? url), 40),
        kind: a["type"] === "Media" ? "video" : "artigo",
        title,
        image: safeUrl(image["url"]),
        imageAlt: text(image["alt"], 160),
        published: text(a["published"], 30),
        url,
        clubIds: [...new Set(clubIds)],
      });
    }
    return items;
  }

  /** Novidades da bola: notícias sobre contratações, renovações, propostas e saídas. */
  async market(): Promise<FeedItem[]> {
    const clubs = await this.clubsByEspnId();
    const all = await this.newsFeed("", clubs).catch(() => []);
    return all.filter((n) => MARKET.test(n.title)).slice(0, 24);
  }

  // ---------- página do clube ----------

  async club(slug: string): Promise<ClubPage> {
    const [row] = await this.sql<(ClubBadge & { espnId: number | null })[]>`
      select id, slug, name, short_name as "shortName", abbreviation, logo_url as "logoUrl",
        primary_color as "primaryColor", secondary_color as "secondaryColor", espn_id as "espnId"
      from clubs where slug = ${slug}
    `;
    if (!row) throw notFound("Clube");
    const { espnId, ...club } = row;

    const history = await this.sql<ClubPage["history"]>`
      select st.season_year as year, st.position, st.points, st.zone,
        (select count(*)::int from standings x where x.season_year = st.season_year) as clubs
      from standings st where st.club_id = ${club.id} and st.played > 0
      order by st.season_year desc
    `;
    const titles = (
      await this.sql<
        { year: number }[]
      >`select year from seasons where champion_club_id = ${club.id} order by year desc`
    ).map((t) => t.year);
    const [current] = await this.sql<NonNullable<ClubPage["current"]>[]>`
      select st.season_year as year, st.position, st.played, st.wins, st.draws, st.losses, st.points
      from standings st where st.club_id = ${club.id} and st.played > 0
      order by st.season_year desc limit 1
    `;

    let standingSummary: string | null = null;
    let matches: MatchSummary[] = [];
    let roster: ClubPage["roster"] = [];
    let news: FeedItem[] = [];
    if (espnId) {
      const clubs = await this.clubsByEspnId();
      const [team, schedule, athletes, teamNews] = await Promise.all([
        this.cache
          .get(
            `team:${espnId}`,
            async () =>
              obj(
                obj(
                  await this.fetchJson(
                    `${ESPN_SITE}/teams/${espnId}?lang=pt&region=br`,
                  ),
                )["team"],
              ),
            () => 30 * MIN,
          )
          .catch(() => ({}) as Record<string, unknown>),
        this.cache
          .get(
            `schedule:${espnId}`,
            async () =>
              arr(
                obj(
                  await this.fetchJson(
                    `${ESPN_SITE}/teams/${espnId}/schedule?lang=pt&region=br`,
                  ),
                )["events"],
              ),
            () => 15 * MIN,
          )
          .catch(() => []),
        this.cache
          .get(
            `roster:${espnId}`,
            async () =>
              arr(
                obj(
                  await this.fetchJson(
                    `${ESPN_SITE}/teams/${espnId}/roster?lang=pt&region=br`,
                  ),
                )["athletes"],
              ),
            () => 6 * 60 * MIN,
          )
          .catch(() => []),
        this.newsFeed(`&team=${espnId}`, clubs).catch(() => []),
      ]);
      standingSummary = text(team["standingSummary"], 80) || null;
      matches = schedule
        .map((e) => this.summaryFrom(clubs, e))
        .filter((m): m is MatchSummary => !!m)
        .sort((a, b) => b.date.localeCompare(a.date));
      const groups = new Map<string, ClubPage["roster"][number]["players"]>();
      for (const raw of athletes) {
        const a = obj(raw);
        const pos = text(obj(a["position"])["abbreviation"], 4);
        const group = POSITION_GROUP[pos] ?? "Outros";
        const name = text(a["displayName"], 60);
        if (!name) continue;
        if (!groups.has(group)) groups.set(group, []);
        groups
          .get(group)!
          .push({
            jersey: text(a["jersey"], 3) || null,
            name,
            age: num(a["age"]),
            nationality: text(a["citizenship"], 40) || null,
          });
      }
      roster = [...new Set([...Object.values(POSITION_GROUP), "Outros"])]
        .filter((g) => groups.has(g))
        .map((g) => ({ group: g, players: groups.get(g)! }));
      // O feed "do time" da ESPN mistura notícias gerais (rankings, sorteios) marcadas com muitos clubes:
      // fica o que cita o clube no título ou é marcado com ele e no máximo mais um clube.
      news = teamNews.filter(
        (n) => mentions(n.title, club) || (n.clubIds.includes(club.id) && n.clubIds.length <= 2),
      );
    }
    return {
      club,
      standingSummary,
      current: current ?? null,
      titles,
      history,
      matches,
      roster,
      news: news.slice(0, 12),
      market: news.filter((n) => MARKET.test(n.title)).slice(0, 12),
    };
  }
}
