import cookieParser from 'cookie-parser';
import express, { type ErrorRequestHandler } from 'express';
import helmet from 'helmet';
import { authRoutes } from './auth/auth.routes.js';
import { AuthService } from './auth/auth.service.js';
import { loadSession, requireAdmin } from './auth/middleware.js';
import { SessionCookies } from './auth/sessions.js';
import type { Env } from './config/env.js';
import type { Sql } from './db.js';
import { devMailboxRoutes } from './dev/mailbox.routes.js';
import { csrfProtection } from './security/csrf.js';
import { createRateLimits } from './security/rate-limits.js';
import { HttpError } from './shared/http-error.js';
import { adminRoutes } from './admin/admin.routes.js';
import { AdminStoreService } from './admin/admin-store.service.js';
import { sandboxBankRoutes, webhookRoutes } from './payments/payments.routes.js';
import { PixService } from './payments/pix.service.js';
import type { CardGateway } from './payments/stripe.gateway.js';
import { CatalogService } from './store/catalog.service.js';
import { OrderService } from './store/orders.service.js';
import { storeRoutes } from './store/store.routes.js';
import { ProductImageService } from './store/official/import.js';
import { storeSources } from './store/official/clubs/index.js';
import type { StoreSource } from './store/official/types.js';
import { ImageResizer } from './shared/image-resizer.js';
import { httpGetBytes } from './football/squads/http.js';
import { FootballService } from './football/football.service.js';
import { footballRoutes } from './football/football.routes.js';
import { squadSources } from './football/squads/clubs/index.js';
import { SquadService } from './football/squads/squad.service.js';
import { HomeFeedService, type JsonFetcher } from './football/home-feed.service.js';
import { MatchCenterService } from './football/match-center.service.js';

export interface AppDeps {
  sql: Sql;
  env: Env;
  /** Rotas isentas de CSRF (webhooks assinados chegam de outros servidores, sem cookie). */
  csrfExempt?: (path: string) => boolean;
  /** Gateway de cartão (Stripe). Sem ele, o checkout só aceita Pix. */
  card?: CardGateway;
  /** Busca JSON na ESPN (os testes passam uma versão falsa, sem rede). */
  espnFetch?: JsonFetcher;
  /** Elencos dos sites dos clubes (nos testes, um falso). */
  squads?: SquadService;
  /** Baixa a foto original dos produtos oficiais (nos testes, uma falsa). */
  productImageBytes?: (url: string) => Promise<Buffer>;
  /** Lojas oficiais (define de quais domínios as fotos dos produtos podem vir). */
  officialStores?: ReadonlyMap<string, StoreSource>;
}

export function createApp({ sql, env, card, espnFetch, squads = new SquadService(squadSources), productImageBytes = httpGetBytes, officialStores = storeSources, csrfExempt = (p) => p.startsWith('/api/webhooks/') }: AppDeps) {
  const app = express();
  const cookies = new SessionCookies(env);
  const limits = createRateLimits(env.NODE_ENV !== 'test');
  const orders = new OrderService(sql, env, card);
  const pix = new PixService(env, orders);

  app.disable('x-powered-by');
  if (env.TRUST_PROXY) app.set('trust proxy', 1);

  // A API só devolve JSON: a CSP mais fechada possível.
  app.use(
    helmet({
      contentSecurityPolicy: { directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] } },
      crossOriginResourcePolicy: { policy: 'same-site' },
    }),
  );
  app.use(limits.global);
  // Webhooks antes do parser de JSON: a assinatura é conferida sobre o corpo cru, byte a byte.
  app.use('/api/webhooks', webhookRoutes(pix, orders, card));
  // Corpo limitado a 50 kB.
  app.use(express.json({ limit: '50kb' }));
  app.use(cookieParser());
  app.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });
  app.use(csrfProtection(env.APP_URL, env.COOKIE_SECURE, csrfExempt));
  app.use(loadSession(sql, cookies));

  app.get('/api/health', async (_req, res) => {
    await sql`select 1`;
    res.json({ status: 'ok' });
  });

  app.use('/api/auth', authRoutes(new AuthService(sql, env), cookies, limits));

  app.use('/api/football', footballRoutes(new FootballService(sql), new HomeFeedService(sql, espnFetch), new MatchCenterService(sql, espnFetch), squads));
  app.use('/api/store', storeRoutes(new CatalogService(sql), orders, new ProductImageService(sql, officialStores, new ImageResizer(productImageBytes, 640, 600, undefined, 'square')), env.NODE_ENV !== 'test'));
  if (env.PIX_SANDBOX) app.use('/api/sandbox-bank', sandboxBankRoutes(pix));

  // Todas as rotas de admin passam por requireAdmin, inclusive as que ainda não existem.
  app.use('/api/admin', requireAdmin, adminRoutes(new AdminStoreService(sql, env, orders)));

  if (env.NODE_ENV !== 'production') app.use('/api/dev/mailbox', devMailboxRoutes(sql));

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'Rota não encontrada.' });
  });

  const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
    // Erro nunca fica em cache: a próxima tentativa tem que chegar ao servidor.
    res.set('Cache-Control', 'no-store');
    if (err instanceof HttpError) {
      res.status(err.status).json({ error: err.message, ...(err.details ? { details: err.details } : {}) });
      return;
    }
    // JSON malformado ou corpo grande demais.
    if (err?.type === 'entity.parse.failed') return void res.status(400).json({ error: 'JSON inválido.' });
    if (err?.type === 'entity.too.large') return void res.status(413).json({ error: 'Corpo da requisição grande demais.' });
    // Nunca devolve stack trace nem mensagem interna para o navegador.
    console.error(err);
    res.status(500).json({ error: 'Erro interno. Tente de novo em instantes.' });
  };
  app.use(errorHandler);

  return Object.assign(app, { orders });
}
