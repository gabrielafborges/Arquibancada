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

export type SeasonFormat = 'pontos_corridos' | 'mata_mata' | 'copa_jh';
export type Zone = 'libertadores' | 'pre_libertadores' | 'sulamericana' | 'rebaixamento';

export interface Season {
  year: number;
  name: string;
  format: SeasonFormat;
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
  zone: Zone | null;
}

export interface StandingsResponse {
  season: Season;
  rows: StandingRow[];
}

export const ZONE_LABEL: Record<Zone, string> = {
  libertadores: 'Libertadores',
  pre_libertadores: 'Pré-Libertadores',
  sulamericana: 'Sul-Americana',
  rebaixamento: 'Rebaixamento',
};

/** Página inicial: conteúdo da ESPN entregue pela nossa API. */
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

/** Central de jogos e páginas de clube. */
export type MatchState = 'agendado' | 'ao_vivo' | 'encerrado';

export interface MatchSummary {
  id: string;
  date: string;
  state: MatchState;
  clock: string | null;
  venue: { name: string; city: string } | null;
  home: MatchSide;
  away: MatchSide;
}

export interface MatchEvent {
  minute: string;
  kind: 'gol' | 'gol_contra' | 'penalti' | 'amarelo' | 'vermelho' | 'substituicao';
  side: 'home' | 'away';
  player: string;
  detail: string | null;
}

export interface MatchStat {
  key: string;
  label: string;
  home: string;
  away: string;
  better: 'home' | 'away' | null;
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

export interface ClubPageData {
  club: ClubBadge;
  standingSummary: string | null;
  current: { year: number; position: number; played: number; wins: number; draws: number; losses: number; points: number } | null;
  titles: number[];
  history: { year: number; position: number; clubs: number; points: number; zone: Zone | null }[];
  matches: MatchSummary[];
  roster: { group: string; players: { jersey: string | null; name: string; age: number | null; nationality: string | null }[] }[];
  news: FeedItem[];
  market: FeedItem[];
}

export type SquadGroup = 'Goleiros' | 'Defensores' | 'Meio-campistas' | 'Atacantes' | 'Outros';

export interface SquadPlayer {
  name: string;
  number: string | null;
  group: SquadGroup;
  position: string | null;
  photo: string | null;
  nationality: string | null;
  birthDate: string | null;
}

/** Elenco lido do site oficial do clube. */
export interface Squad {
  page: string;
  updatedAt: string;
  players: SquadPlayer[];
}
