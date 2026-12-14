import { Router } from 'express';
import type { AdminStoreService } from './admin-store.service.js';

/** Todas estas rotas já passaram por requireAdmin (ver app.ts). */
export function adminRoutes(store: AdminStoreService): Router {
  const r = Router();

  r.get('/products', async (req, res) => res.json(await store.listProducts(req.query)));
  r.post('/products', async (req, res) => res.status(201).json(await store.saveProduct(req, null, req.body)));
  r.put('/products/:id', async (req, res) => res.json(await store.saveProduct(req, req.params.id, req.body)));
  r.delete('/products/:id', async (req, res) => res.json(await store.deleteProduct(req, req.params.id)));

  r.get('/coupons', async (_req, res) => res.json(await store.listCoupons()));
  r.post('/coupons', async (req, res) => res.status(201).json(await store.saveCoupon(req, null, req.body)));
  r.put('/coupons/:id', async (req, res) => res.json(await store.saveCoupon(req, req.params.id, req.body)));
  r.delete('/coupons/:id', async (req, res) => res.json(await store.deleteCoupon(req, req.params.id)));

  r.get('/orders', async (req, res) => res.json(await store.listOrders(req.query)));
  r.get('/orders/:id', async (req, res) => res.json(await store.order(req.params.id)));
  r.patch('/orders/:id/status', async (req, res) => res.json(await store.updateOrderStatus(req, req.params.id, req.body)));

  r.get('/users', async (req, res) => res.json(await store.listUsers(req.query)));
  r.patch('/users/:id/blocked', async (req, res) => {
    await store.setBlocked(req, req.params.id, req.body);
    res.status(204).end();
  });

  r.get('/audit', async (_req, res) => res.json(await store.auditLog()));
  return r;
}
