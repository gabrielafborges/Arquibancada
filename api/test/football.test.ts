import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { app, browser, createUser, resetDb, sql } from './helpers.js';

const YEAR = 2099;

beforeAll(async () => {
  await resetDb();
  await sql`delete from seasons where year = ${YEAR}`;
  const clubs = await sql<{ id: string }[]>`select id from clubs where slug in ('cruzeiro', 'flamengo', 'remo') order by slug`;
  await sql`insert into seasons (year, name, format, source, finished, champion_club_id) values (${YEAR}, 'Brasileirão teste', 'pontos_corridos', 'espn', true, ${clubs[0]!.id})`;
  // cruzeiro 1º, flamengo 2º, remo 3º
  for (const [i, c] of clubs.entries()) {
    await sql`
      insert into standings (season_year, position, club_id, played, wins, draws, losses, goals_for, goals_against, points, zone)
      values (${YEAR}, ${i + 1}, ${c.id}, 4, ${3 - i}, 1, ${i}, ${10 - i * 3}, ${2 + i}, ${(3 - i) * 3 + 1}, ${i === 2 ? 'rebaixamento' : 'libertadores'})
    `;
  }
});

afterAll(async () => {
  await sql`delete from seasons where year = ${YEAR}`;
  await resetDb();
});

describe('tabelas do campeonato', () => {
  it('lista as temporadas da mais nova para a mais antiga, com o campeão', async () => {
    const res = await request(app).get('/api/football/seasons');
    expect(res.status).toBe(200);
    expect(res.body[0].year).toBe(YEAR);
    expect(res.body[0].champion.slug).toBe('cruzeiro');
    const years = res.body.map((s: { year: number }) => s.year);
    expect(years).toEqual([...years].sort((a: number, b: number) => b - a));
  });

  it('devolve a tabela na ordem, com saldo calculado e zona', async () => {
    const res = await request(app).get(`/api/football/standings/${YEAR}`);
    expect(res.status).toBe(200);
    expect(res.body.rows.map((r: { club: { slug: string } }) => r.club.slug)).toEqual(['cruzeiro', 'flamengo', 'remo']);
    expect(res.body.rows[0]).toMatchObject({ position: 1, goalsFor: 10, goalsAgainst: 2, goalDifference: 8, zone: 'libertadores' });
    expect(res.body.rows[2].zone).toBe('rebaixamento');
    expect(res.headers['cache-control']).toBe('public, max-age=300');
  });

  it('ano fora do intervalo ou inválido dá 400; temporada que não existe dá 404', async () => {
    expect((await request(app).get('/api/football/standings/1999')).status).toBe(400);
    expect((await request(app).get('/api/football/standings/abc')).status).toBe(400);
    expect((await request(app).get('/api/football/standings/2098')).status).toBe(404);
  });

  it('a lista de clubes para escolher o do coração traz quem jogou a Série A', async () => {
    const res = await request(app).get('/api/football/clubs');
    expect(res.body.some((c: { slug: string }) => c.slug === 'remo')).toBe(true);
  });
});

describe('clube do coração', () => {
  it('fica salvo na conta e volta no /me', async () => {
    const user = await createUser();
    const b = await browser();
    await b.login(user.email);
    const [club] = await sql<{ id: string }[]>`select id from clubs where slug = 'cruzeiro'`;
    const res = await b.patch('/api/auth/me/favorite-club', { clubId: club!.id });
    expect(res.status).toBe(200);
    expect(res.body.user.favoriteClubId).toBe(club!.id);
    expect((await b.get('/api/auth/me')).body.user.favoriteClubId).toBe(club!.id);
    expect((await b.patch('/api/auth/me/favorite-club', { clubId: null })).body.user.favoriteClubId).toBeNull();
  });

  it('sem login não salva; clube inexistente e campo a mais são recusados', async () => {
    const anon = await browser();
    expect((await anon.patch('/api/auth/me/favorite-club', { clubId: null })).status).toBe(401);
    const user = await createUser();
    const b = await browser();
    await b.login(user.email);
    expect((await b.patch('/api/auth/me/favorite-club', { clubId: '00000000-0000-4000-8000-000000000000' })).status).toBe(400);
    expect((await b.patch('/api/auth/me/favorite-club', { clubId: 'cruzeiro' })).status).toBe(400);
    expect((await b.patch('/api/auth/me/favorite-club', { clubId: null, role: 'admin' })).status).toBe(400);
  });
});
