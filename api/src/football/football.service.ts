import type { Sql } from '../db.js';
import { notFound } from '../shared/http-error.js';

export interface ClubBadge {
  id: string;
  slug: string;
  name: string;
  shortName: string;
  abbreviation: string;
  logoUrl: string | null;
  primaryColor: string;
  secondaryColor: string;
}

export interface SeasonSummary {
  year: number;
  name: string;
  format: 'pontos_corridos' | 'mata_mata' | 'copa_jh';
  note: string | null;
  finished: boolean;
  source: 'espn' | 'wikipedia';
  updatedAt: string;
  champion: ClubBadge | null;
}

export interface StandingRow {
  position: number;
  club: ClubBadge;
  played: number;
  wins: number;
  draws: number;
  losses: number;
  goalsFor: number;
  goalsAgainst: number;
  goalDifference: number;
  points: number;
  pointsAdjustment: number;
  zone: 'libertadores' | 'pre_libertadores' | 'sulamericana' | 'rebaixamento' | null;
}

const badge = (prefix: string) => `
  json_build_object('id', ${prefix}.id, 'slug', ${prefix}.slug, 'name', ${prefix}.name, 'shortName', ${prefix}.short_name,
    'abbreviation', ${prefix}.abbreviation, 'logoUrl', ${prefix}.logo_url,
    'primaryColor', ${prefix}.primary_color, 'secondaryColor', ${prefix}.secondary_color)`;

export class FootballService {
  constructor(private readonly sql: Sql) {}

  async seasons(): Promise<SeasonSummary[]> {
    return this.sql<SeasonSummary[]>`
      select s.year, s.name, s.format, s.note, s.finished, s.source, s.updated_at as "updatedAt",
        case when c.id is null then null else ${this.sql.unsafe(badge('c'))} end as champion
      from seasons s left join clubs c on c.id = s.champion_club_id
      order by s.year desc
    `;
  }

  async standings(year: number): Promise<{ season: SeasonSummary; rows: StandingRow[] }> {
    const [season] = (await this.seasons()).filter((s) => s.year === year);
    if (!season) throw notFound('Temporada');
    const rows = await this.sql<StandingRow[]>`
      select st.position, ${this.sql.unsafe(badge('c'))} as club,
        st.played, st.wins, st.draws, st.losses, st.goals_for as "goalsFor", st.goals_against as "goalsAgainst",
        st.goals_for - st.goals_against as "goalDifference", st.points, st.points_adjustment as "pointsAdjustment", st.zone
      from standings st join clubs c on c.id = st.club_id
      where st.season_year = ${year}
      order by st.position
    `;
    return { season, rows };
  }

  /** Todos os clubes que já jogaram a Série A desde 2000 (para escolher o clube do coração). */
  async clubs(): Promise<ClubBadge[]> {
    return this.sql<ClubBadge[]>`
      select c.id, c.slug, c.name, c.short_name as "shortName", c.abbreviation, c.logo_url as "logoUrl",
        c.primary_color as "primaryColor", c.secondary_color as "secondaryColor"
      from clubs c
      where exists (select 1 from standings st where st.club_id = c.id)
      order by c.name
    `;
  }
}
