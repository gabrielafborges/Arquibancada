import { Router } from 'express';
import { currentUser, requireAuth } from '../auth/middleware.js';
import type { CatalogService } from './catalog.service.js';
import type { OrderService } from './orders.service.js';
import type { ProductImageService } from './official/import.js';
import { rateLimit } from 'express-rate-limit';

export function storeRoutes(catalog: CatalogService, orders: OrderService, images: ProductImageService, limitsEnabled: boolean): Router {
  const r = Router();
  const checkoutLimit = rateLimit({
    windowMs: 10 * 60_000,
    limit: 15,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    skip: () => !limitsEnabled,
    message: { error: 'Muitas tentativas de compra. Aguarde alguns minutos.' },
  });

  r.get('/clubs', async (_req, res) => {
    res.set('Cache-Control', 'public, max-age=300');
    res.json(await catalog.clubs());
  });

  r.get('/products', async (req, res) => {
    res.json(await catalog.list(req.query));
  });

  // Foto do produto oficial, reduzida e servida daqui (a loja do clube não recebe o visitante).
  r.get('/products/:slug/image', async (req, res) => {
    const image = await images.image(req.params.slug);
    res.set({ 'Content-Type': 'image/webp', 'Cache-Control': 'public, max-age=86400', 'Cross-Origin-Resource-Policy': 'cross-origin' });
    res.send(image);
  });

  r.get('/products/:slug', async (req, res) => {
    res.json(await catalog.bySlug(req.params.slug));
  });

  r.post('/quote', async (req, res) => {
    res.json(await orders.quote(req.auth?.stage === 'full' ? req.auth.user : null, req.body));
  });

  r.post('/orders', requireAuth, checkoutLimit, async (req, res) => {
    res.status(201).json(await orders.create(currentUser(req), req.body));
  });

  r.get('/orders', requireAuth, async (req, res) => {
    res.json(await orders.list(currentUser(req)));
  });

  r.get('/orders/:id', requireAuth, async (req, res) => {
    const user = currentUser(req);
    await orders.syncCard(user, req.params.id).catch((e) => console.error('[stripe sync]', e));
    res.json(await orders.view(user, req.params.id));
  });

  r.post('/orders/:id/cancel', requireAuth, async (req, res) => {
    await orders.cancel(currentUser(req), req.params.id);
    res.json({ message: 'Pedido cancelado. Os itens voltaram para o estoque.' });
  });

  return r;
}
