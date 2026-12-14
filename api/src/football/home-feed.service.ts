import type { Sql } from '../db.js';
import type { ClubBadge } from './football.service.js';
import { arr, defaultFetcher, ESPN_SITE, obj, safeUrl, text, type JsonFetcher } from './espn.js';
import { ESPN_ALIASES } from './standings-import.js';

/**
 * Conteúdo da página inicial, buscado na ESPN pelo servidor (o navegador nunca chama a ESPN direto):
 *  - notícias e vídeos curtos em português;
 *  - placares da última rodada;
 *  - artilheiros e líderes de assistência.
 * Cada parte tem cache próprio de 10 min. Se a ESPN falhar, serve a última cópia boa; sem cópia, a parte vem vazia
 * e o resto da página continua funcionando.
 */

export interface FeedItem {
  id: string;
  kind: 'artigo' | 'video';
  title: string;
  image: string | null;
  imageAlt: string;
  published: string;
  url: string;
  clubIds: string[];
}

export interface MatchSide {
  club: ClubBadge | null;
  name: string;
  abbreviation: string;
  logoUrl: string | null;
  score: number | null;
  winner: boolean;
}

export interface MatchCard {
  id: string;
  date: string;
  state: 'agendado' | 'ao_vivo' | 'encerrado';
  url: string | null;
  home: MatchSide;
  away: MatchSide;
}

export interface Leader {
  rank: number;
  name: string;
  value: number;
  matches: number | null;
  club: ClubBadge | null;
}

export interface HomeFeed {
  news: FeedItem[];
  videos: FeedItem[];
  round: { season: number | null; matches: MatchCard[] } | null;
  leaders: { season: number; goals: Leader[]; assists: Leader[] } | null;
}

const ESPN = ESPN_SITE;
const TTL_MS = 10 * 60 * 1000;
const NEWS_LIMIT = 10;
const VIDEO_LIMIT = 12;
const LEADER_LIMIT = 5;

export { safeUrl };
export type { JsonFetcher };

export class HomeFeedService {
  private readonly cache = new Map<string, { at: number; value: unknown }>();

  constructor(
    private readonly sql: Sql,
    private readonly fetchJson: JsonFetcher = defaultFetcher,
    private readonly now: () => number = Date.now,
  ) {}

  async home(): Promise<HomeFeed> {
    const clubs = await this.clubsByEspnId();
    const [feed, round, leaders] = await Promise.all([
      this.cached('news', () => this.loadNews(clubs), { news: [], videos: [] }),
      this.cached('round', () => this.loadRound(clubs), null),
      this.cached('leaders', () => this.loadLeaders(clubs), null),
    ]);
    return { ...feed, round, leaders };
  }

  private async cached<T>(key: string, load: () => Promise<T>, empty: T): Promise<T> {
    const hit = this.cache.get(key);
    if (hit && this.now() - hit.at < TTL_MS) return hit.value as T;
    try {
      const value = await load();
      this.cache.set(key, { at: this.now(), value });
      return value;
    } catch {
      // Falhou: a última cópia boa vale mais que uma seção vazia.
      return hit ? (hit.value as T) : empty;
    }
  }

  private async clubsByEspnId(): Promise<Map<number, ClubBadge>> {
    const rows = await this.sql<(ClubBadge & { espnId: number })[]>`
      select id, slug, name, short_name as "shortName", abbreviation, logo_url as "logoUrl",
        primary_color as "primaryColor", secondary_color as "secondaryColor", espn_id as "espnId"
      from clubs where espn_id is not null
    `;
    return new Map(rows.map(({ espnId, ...club }) => [espnId, club]));
  }

  private club(clubs: Map<number, ClubBadge>, espnId: unknown): ClubBadge | null {
    const id = Number(espnId);
    if (!Number.isInteger(id)) return null;
    return clubs.get(ESPN_ALIASES[id] ?? id) ?? null;
  }

  private async loadNews(clubs: Map<number, ClubBadge>): Promise<{ news: FeedItem[]; videos: FeedItem[] }> {
    const data = obj(await this.fetchJson(`${ESPN}/news?limit=50&lang=pt&region=br`));
    const items: FeedItem[] = [];
    for (const raw of arr(data['articles'])) {
      const a = obj(raw);
      const url = safeUrl(obj(obj(a['links'])['web'])['href']);
      const title = text(a['headline'], 160);
      if (!url || !title) continue;
      const image = obj(arr(a['images'])[0]);
      const clubIds = arr(a['categories'])
        .map((c) => obj(c))
        .filter((c) => c['type'] === 'team')
        .map((c) => this.club(clubs, c['teamId'])?.id)
        .filter((id): id is string => !!id);
      items.push({
        id: text(String(a['id'] ?? url), 40),
        kind: a['type'] === 'Media' ? 'video' : 'artigo',
        title,
        image: safeUrl(image['url']),
        imageAlt: text(image['alt'], 160),
        published: text(a['published'], 30),
        url,
        clubIds: [...new Set(clubIds)],
      });
    }
    return {
      news: items.filter((i) => i.kind === 'artigo').slice(0, NEWS_LIMIT),
      videos: items.filter((i) => i.kind === 'video').slice(0, VIDEO_LIMIT),
    };
  }

  private async loadRound(clubs: Map<number, ClubBadge>): Promise<HomeFeed['round']> {
    const data = obj(await this.fetchJson(`${ESPN}/scoreboard?lang=pt&region=br`));
    const matches: MatchCard[] = [];
    for (const raw of arr(data['events'])) {
      const e = obj(raw);
      const comp = obj(arr(e['competitions'])[0]);
      const sides = arr(comp['competitors']).map((c) => obj(c));
      const home = sides.find((s) => s['homeAway'] === 'home');
      const away = sides.find((s) => s['homeAway'] === 'away');
      if (!home || !away) continue;
      const state = obj(obj(comp['status'])['type'])['state'];
      const link = arr(e['links']).map((l) => obj(l)).find((l) => arr(l['rel']).includes('summary'));
      const side = (s: Record<string, unknown>): MatchSide => {
        const team = obj(s['team']);
        const score = Number.parseInt(String(s['score'] ?? ''), 10);
        return {
          club: this.club(clubs, team['id']),
          name: text(team['shortDisplayName'] ?? team['displayName'], 40),
          abbreviation: text(team['abbreviation'], 4),
          logoUrl: safeUrl(team['logo']),
          score: state === 'pre' || !Number.isFinite(score) ? null : score,
          winner: s['winner'] === true,
        };
      };
      matches.push({
        id: text(String(e['id'] ?? ''), 20),
        date: text(e['date'], 30),
        state: state === 'post' ? 'encerrado' : state === 'in' ? 'ao_vivo' : 'agendado',
        url: safeUrl(link?.['href']),
        home: side(home),
        away: side(away),
      });
    }
    if (!matches.length) return null;
    const season = Number(obj(data['season'])['year']);
    return { season: Number.isInteger(season) ? season : null, matches };
  }

  private async loadLeaders(clubs: Map<number, ClubBadge>): Promise<HomeFeed['leaders']> {
    const [{ latest }] = await this.sql<{ latest: number | null }[]>`select max(season_year) as latest from standings where played > 0`;
    if (!latest) return null;
    const data = obj(await this.fetchJson(`${ESPN}/statistics?season=${latest}`));
    const list = (name: string): Leader[] => {
      const group = arr(data['stats']).map((s) => obj(s)).find((s) => s['name'] === name);
      return arr(group?.['leaders'])
        .slice(0, LEADER_LIMIT)
        .map((raw, i) => {
          const l = obj(raw);
          const athlete = obj(l['athlete']);
          const matches = /Matches:\s*(\d+)/.exec(text(l['displayValue']))?.[1];
          return {
            rank: i + 1,
            name: text(athlete['displayName'], 60),
            value: Number(l['value']) || 0,
            matches: matches ? Number(matches) : null,
            club: this.club(clubs, obj(athlete['team'])['id']),
          };
        })
        .filter((l) => l.name);
    };
    const goals = list('goalsLeaders');
    const assists = list('assistsLeaders');
    return goals.length || assists.length ? { season: latest, goals, assists } : null;
  }
}
