import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';
import { MatchCenterService } from '../src/football/match-center.service.js';
import { app, sql } from './helpers.js';

let cru = 0;
let inter = 0;
let fla = 0;

beforeAll(async () => {
  const rows = await sql<{ slug: string; espn_id: number }[]>`select slug, espn_id from clubs where slug in ('cruzeiro', 'internacional', 'flamengo')`;
  cru = rows.find((r) => r.slug === 'cruzeiro')!.espn_id;
  inter = rows.find((r) => r.slug === 'internacional')!.espn_id;
  fla = rows.find((r) => r.slug === 'flamengo')!.espn_id;
});

const competitor = (id: number, homeAway: string, score: string, winner: boolean) => ({ homeAway, score, winner, team: { id: String(id), shortDisplayName: `Time ${id}`, abbreviation: 'TIM' } });

function fake() {
  const calls: string[] = [];
  const fetcher = async (url: string): Promise<unknown> => {
    calls.push(url);
    if (url.includes('/summary')) {
      return {
        header: { season: { year: 2026 }, competitions: [{ date: '2026-12-03T00:30Z', status: { type: { state: 'post', description: 'Final da Partida' } }, competitors: [competitor(cru, 'home', '3', true), competitor(inter, 'away', '2', false)] }] },
        gameInfo: { venue: { fullName: 'Mineirão', address: { city: 'Belo Horizonte' } }, attendance: 50000 },
        keyEvents: [
          { type: { type: 'goal', text: 'Gol' }, scoringPlay: true, clock: { displayValue: "60'" }, team: { id: String(cru) }, participants: [{ athlete: { displayName: 'Artilheiro' } }, { athlete: { displayName: 'Garçom' } }] },
          { type: { type: 'yellow-card' }, clock: { displayValue: "21'" }, team: { id: String(inter) }, participants: [{ athlete: { displayName: 'Volante' } }] },
          { type: { type: 'kickoff' }, clock: { displayValue: '' } },
        ],
        boxscore: {
          teams: [
            { team: { id: String(cru) }, statistics: [{ name: 'possessionPct', displayValue: '62.4' }, { name: 'foulsCommitted', displayValue: '11' }, { name: 'totalPasses', displayValue: '500' }, { name: 'accuratePasses', displayValue: '450' }] },
            { team: { id: String(inter) }, statistics: [{ name: 'possessionPct', displayValue: '37.6' }, { name: 'foulsCommitted', displayValue: '16' }, { name: 'totalPasses', displayValue: '300' }, { name: 'accuratePasses', displayValue: '240' }] },
          ],
        },
        rosters: [{ team: { id: String(cru) }, formation: '4-2-3-1', roster: [{ starter: true, jersey: '1', athlete: { displayName: 'Goleiro' }, position: { abbreviation: 'G' } }, { starter: false, jersey: '20', subbedIn: true, athlete: { displayName: 'Reserva' }, position: { abbreviation: 'SUB' } }] }],
        commentary: [{ time: { displayValue: "1'" }, text: 'Começa o jogo' }, { time: { displayValue: "90'" }, text: 'Fim' }],
      };
    }
    if (url.includes('/scoreboard')) {
      const year = Number(/dates=(\d{4})/.exec(url)?.[1]);
      // Como a ESPN de verdade: sem a temporada pedida, devolve a anterior.
      return { season: { year: Math.min(year, 2026) }, events: [{ id: '123456', date: '2026-12-03T00:30Z', competitions: [{ status: { type: { state: 'post' } }, competitors: [competitor(cru, 'home', '1', true), competitor(inter, 'away', '0', false)] }] }] };
    }
    if (url.includes('/news')) {
      return {
        articles: [
          { id: 1, headline: 'Cruzeiro fecha contratação de atacante', links: { web: { href: 'https://www.espn.com.br/a/1' } }, categories: [{ type: 'team', teamId: cru }] },
          { id: 2, headline: 'Cruzeiro vence clássico', links: { web: { href: 'https://www.espn.com.br/a/2' } } },
          { id: 3, headline: 'Proposta pelo meia', links: { web: { href: 'javascript:alert(1)' } } },
          { id: 4, headline: 'Libertadores define cabeças de chave', links: { web: { href: 'https://www.espn.com.br/a/4' } }, categories: [{ type: 'team', teamId: inter }] },
          { id: 5, headline: 'Ranking de clubes da CBF', links: { web: { href: 'https://www.espn.com.br/a/5' } }, categories: [cru, inter, fla].map((teamId) => ({ type: 'team', teamId })) },
          { id: 6, headline: 'Meia do Inter elogia o rival', links: { web: { href: 'https://www.espn.com.br/a/6' } }, categories: [inter, cru].map((teamId) => ({ type: 'team', teamId })) },
        ],
      };
    }
    if (url.includes('/roster')) return { athletes: [{ displayName: 'Camisa 9', jersey: '9', age: 25, position: { abbreviation: 'A' } }] };
    if (url.includes('/schedule')) return { events: [] };
    return { team: { standingSummary: '3° no Campeonato Brasileiro' } };
  };
  return { fetcher, calls };
}

describe('central de jogos', () => {
  it('traduz o jogo: placar, lances, estatísticas, escalação e narração', async () => {
    const m = await new MatchCenterService(sql, fake().fetcher).match('401841340');
    expect([m.home.club?.slug, m.home.score, m.away.score, m.away.club?.slug]).toEqual(['cruzeiro', 3, 2, 'internacional']);
    expect(m.venue).toEqual({ name: 'Mineirão', city: 'Belo Horizonte' });
    expect(m.events).toEqual([
      { minute: "60'", kind: 'gol', side: 'home', player: 'Artilheiro', detail: 'Garçom' },
      { minute: "21'", kind: 'amarelo', side: 'away', player: 'Volante', detail: null },
    ]);
    expect(m.stats.find((s) => s.key === 'possessionPct')).toMatchObject({ home: '62%', away: '38%', better: 'home' });
    expect(m.stats.find((s) => s.key === 'passAccuracy')).toMatchObject({ home: '90%', away: '80%' });
    // Menos faltas é melhor.
    expect(m.stats.find((s) => s.key === 'foulsCommitted')!.better).toBe('home');
    expect(m.lineups.home).toMatchObject({ formation: '4-2-3-1', starters: [{ name: 'Goleiro' }], bench: [{ name: 'Reserva', subbedIn: true }] });
    expect(m.lineups.away).toBeNull();
    expect(m.commentary[0]!.text).toBe('Fim');
  });

  it('temporada que a ESPN ainda não tem vem vazia (não mistura com a anterior)', async () => {
    const svc = new MatchCenterService(sql, fake().fetcher);
    expect((await svc.seasonMatches(2027)).matches).toEqual([]);
    expect((await svc.seasonMatches(2026)).matches).toHaveLength(1);
  });

  it('mercado traz só notícias de transferência com link seguro', async () => {
    const market = await new MatchCenterService(sql, fake().fetcher).market();
    expect(market.map((n) => n.title)).toEqual(['Cruzeiro fecha contratação de atacante']);
  });

  it('página do clube junta banco (títulos, histórico) e ESPN (elenco, notícias)', async () => {
    const page = await new MatchCenterService(sql, fake().fetcher).club('cruzeiro');
    expect(page.club.slug).toBe('cruzeiro');
    expect(page.titles).toEqual(expect.arrayContaining([2003, 2013, 2014]));
    expect(page.history.length).toBeGreaterThan(20);
    expect(page.roster).toEqual([{ group: 'Atacantes', players: [{ jersey: '9', name: 'Camisa 9', age: 25, nationality: null }] }]);
    expect(page.market.map((n) => n.title)).toEqual(['Cruzeiro fecha contratação de atacante']);
    // Entra o que cita o Cruzeiro ou é marcado com ele e no máximo mais um clube; ranking com vários clubes e notícia de outro clube, não.
    expect(page.news.map((n) => n.title)).toEqual(['Cruzeiro fecha contratação de atacante', 'Cruzeiro vence clássico', 'Meia do Inter elogia o rival']);
    expect(page.standingSummary).toBe('3° no Campeonato Brasileiro');
  });

  it('valida id de jogo e slug de clube', async () => {
    expect((await request(app).get('/api/football/matches/abc')).status).toBe(400);
    expect((await request(app).get('/api/football/matches/1%27%20or%201=1')).status).toBe(400);
    expect((await request(app).get('/api/football/clubs/NAO_EXISTE!')).status).toBe(400);
    expect((await request(app).get('/api/football/clubs/clube-que-nao-existe')).status).toBe(404);
    expect((await request(app).get('/api/football/matches?season=1999')).status).toBe(400);
  });

  it('sem a ESPN, o jogo responde erro e o clube ainda mostra o que está no banco', async () => {
    expect((await request(app).get('/api/football/matches/401841340')).status).toBe(503);
    const res = await request(app).get('/api/football/clubs/cruzeiro');
    expect(res.status).toBe(200);
    expect(res.body.titles.length).toBeGreaterThan(0);
    expect(res.body.news).toEqual([]);
  });
});
