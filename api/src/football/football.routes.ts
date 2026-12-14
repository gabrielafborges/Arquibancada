import { Router } from 'express';
import { z } from 'zod';
import { parse } from '../shared/validate.js';
import type { FootballService } from './football.service.js';
import type { HomeFeedService } from './home-feed.service.js';
import type { MatchCenterService } from './match-center.service.js';
import type { SquadService } from './squads/squad.service.js';

const yearParam = z.coerce.number().int('Ano inválido.').min(2000, 'Temos tabelas a partir de 2000.').max(2100, 'Ano inválido.');

/** Dados públicos do campeonato. Podem ficar 5 min em cache no navegador. */
const matchId = z.string().regex(/^\d{5,12}$/, 'Jogo inválido.');
const clubSlug = z.string().regex(/^[a-z0-9-]{1,40}$/, 'Clube inválido.');
const photoIndex = z.coerce.number().int('Foto inválida.').min(0, 'Foto inválida.').max(79, 'Foto inválida.');

export function footballRoutes(football: FootballService, feed: HomeFeedService, center: MatchCenterService, squads: SquadService): Router {
  const r = Router();
  r.use((_req, res, next) => {
    res.set('Cache-Control', 'public, max-age=300');
    next();
  });
  r.get('/seasons', async (_req, res) => res.json(await football.seasons()));
  r.get('/standings/:year', async (req, res) => res.json(await football.standings(parse(yearParam, req.params.year))));
  r.get('/clubs', async (_req, res) => res.json(await football.clubs()));
  r.get('/home', async (_req, res) => res.json(await feed.home()));
  r.get('/market', async (_req, res) => res.json(await center.market()));
  r.get('/matches', async (req, res) => {
    const season = req.query['season'] === undefined ? new Date().getFullYear() : parse(yearParam, req.query['season']);
    res.json(await center.seasonMatches(season));
  });
  r.get('/matches/:id', async (req, res) => res.json(await center.match(parse(matchId, req.params.id))));
  r.get('/clubs/:slug', async (req, res) => res.json(await center.club(parse(clubSlug, req.params.slug))));
  // Elenco lido do site oficial: muda pouco, pode ficar 1 hora no navegador.
  r.get('/clubs/:slug/squad', async (req, res) => {
    const squad = await squads.squad(parse(clubSlug, req.params.slug));
    res.set('Cache-Control', 'public, max-age=3600').json(squad);
  });
  r.get('/clubs/:slug/squad/photos/:n', async (req, res) => {
    const photo = await squads.photo(parse(clubSlug, req.params.slug), parse(photoIndex, req.params.n));
    // A imagem é usada pelo site em outro domínio: libera o uso cruzado só para ela.
    res
      .set({ 'Cache-Control': 'public, max-age=86400', 'Cross-Origin-Resource-Policy': 'cross-origin' })
      .type('image/webp')
      .send(photo);
  });
  return r;
}
