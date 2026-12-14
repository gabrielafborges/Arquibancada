import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';
import { HomeFeedService, safeUrl } from '../src/football/home-feed.service.js';
import { app, sql } from './helpers.js';

let cruzeiroEspn = 0;
let cruzeiroId = '';

beforeAll(async () => {
  const [c] = await sql<{ id: string; espn_id: number }[]>`select id, espn_id from clubs where slug = 'cruzeiro'`;
  cruzeiroEspn = c!.espn_id;
  cruzeiroId = c!.id;
});

const article = (over: Record<string, unknown>) => ({
  id: 1,
  type: 'dStory',
  headline: 'Notícia de teste',
  published: '2026-12-14T10:00:00Z',
  images: [{ url: 'https://a.espncdn.com/photo/x.jpg', alt: 'Foto' }],
  links: { web: { href: 'https://www.espn.com.br/futebol/artigo/_/id/1' } },
  categories: [],
  ...over,
});

function fakeEspn(overrides: Partial<Record<'news' | 'scoreboard' | 'statistics', unknown>> = {}) {
  const calls: string[] = [];
  const fetcher = async (url: string) => {
    calls.push(url);
    const part = (['news', 'scoreboard', 'statistics'] as const).find((p) => url.includes(`/${p}`))!;
    if (overrides[part] instanceof Error) throw overrides[part];
    if (overrides[part] !== undefined) return overrides[part];
    if (part === 'news') {
      return {
        articles: [
          article({ id: 1, categories: [{ type: 'team', teamId: cruzeiroEspn }] }),
          article({ id: 2, type: 'Media', headline: 'Vídeo de teste', links: { web: { href: 'https://www.espn.com.br/video/clip/_/id/2' } } }),
          article({ id: 3, headline: 'Link perigoso', links: { web: { href: 'javascript:alert(1)' } } }),
          article({ id: 4, headline: 'Outro domínio', links: { web: { href: 'https://espn.com.br.golpe.net/x' } } }),
          article({ id: 5, headline: 'Imagem de fora', images: [{ url: 'http://a.espncdn.com/x.jpg' }] }),
        ],
      };
    }
    if (part === 'scoreboard') {
      return {
        season: { year: 2026 },
        events: [
          {
            id: '10',
            date: '2026-12-03T00:30Z',
            links: [{ rel: ['summary', 'desktop'], href: 'https://www.espn.com.br/futebol/partida/_/jogoId/10' }],
            competitions: [
              {
                status: { type: { state: 'post' } },
                competitors: [
                  { homeAway: 'home', score: '3', winner: true, team: { id: String(cruzeiroEspn), shortDisplayName: 'Cruzeiro', abbreviation: 'CRU' } },
                  { homeAway: 'away', score: '1', winner: false, team: { id: '999999', shortDisplayName: 'Visitante', abbreviation: 'VIS', logo: 'https://evil.example/x.png' } },
                ],
              },
            ],
          },
        ],
      };
    }
    return {
      stats: [
        { name: 'goalsLeaders', leaders: [{ value: 21, displayValue: 'Matches: 38, Goals: 21', athlete: { displayName: 'Artilheiro', team: { id: String(cruzeiroEspn) } } }] },
        { name: 'assistsLeaders', leaders: [] },
      ],
    };
  };
  return { fetcher, calls };
}

describe('página inicial (dados da ESPN)', () => {
  it('separa notícias e vídeos, liga ao clube e descarta links perigosos', async () => {
    const { fetcher } = fakeEspn();
    const feed = await new HomeFeedService(sql, fetcher).home();
    expect(feed.news.map((n) => n.title)).toEqual(['Notícia de teste', 'Imagem de fora']);
    expect(feed.news[0]!.clubIds).toEqual([cruzeiroId]);
    expect(feed.news[1]!.image).toBeNull();
    expect(feed.videos.map((v) => v.title)).toEqual(['Vídeo de teste']);
  });

  it('monta os placares da rodada e os líderes', async () => {
    const { fetcher } = fakeEspn();
    const feed = await new HomeFeedService(sql, fetcher).home();
    const [m] = feed.round!.matches;
    expect(m!.state).toBe('encerrado');
    expect([m!.home.score, m!.away.score]).toEqual([3, 1]);
    expect(m!.home.club?.slug).toBe('cruzeiro');
    expect(m!.away.club).toBeNull();
    expect(m!.away.logoUrl).toBeNull();
    expect(feed.leaders!.goals[0]).toMatchObject({ name: 'Artilheiro', value: 21, matches: 38, rank: 1 });
    expect(feed.leaders!.goals[0]!.club?.slug).toBe('cruzeiro');
  });

  it('guarda em cache por 10 minutos', async () => {
    const { fetcher, calls } = fakeEspn();
    let now = 0;
    const svc = new HomeFeedService(sql, fetcher, () => now);
    await svc.home();
    await svc.home();
    expect(calls).toHaveLength(3);
    now += 11 * 60 * 1000;
    await svc.home();
    expect(calls).toHaveLength(6);
  });

  it('se a ESPN cair, mantém a última cópia boa; sem cópia, a seção vem vazia', async () => {
    let now = 0;
    let down = false;
    const ok = fakeEspn().fetcher;
    const svc = new HomeFeedService(sql, async (url) => (down ? Promise.reject(new Error('fora do ar')) : ok(url)), () => now);
    await svc.home();
    down = true;
    now += 11 * 60 * 1000;
    const stale = await svc.home();
    expect(stale.news).toHaveLength(2);

    const empty = await new HomeFeedService(sql, async () => Promise.reject(new Error('fora do ar'))).home();
    expect(empty).toEqual({ news: [], videos: [], round: null, leaders: null });
  });

  it('safeUrl aceita só https da ESPN', () => {
    expect(safeUrl('https://a.espncdn.com/x.png')).toBe('https://a.espncdn.com/x.png');
    expect(safeUrl('https://espnmedia-cdn.akamaized.net/x.jpg')).not.toBeNull();
    expect(safeUrl('http://www.espn.com.br/')).toBeNull();
    expect(safeUrl('javascript:alert(1)')).toBeNull();
    expect(safeUrl('https://espn.com.evil.net/')).toBeNull();
    expect(safeUrl(42)).toBeNull();
  });

  it('GET /api/football/home responde mesmo com a ESPN fora do ar', async () => {
    const res = await request(app).get('/api/football/home');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ news: [], videos: [], round: null, leaders: null });
  });
});
