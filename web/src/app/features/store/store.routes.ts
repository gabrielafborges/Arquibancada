import type { Routes } from '@angular/router';
import { authGuard } from '@core/auth/auth.guards';

export const STORE_ROUTES: Routes = [
  { path: 'loja', title: 'Loja · Arquibancada', loadComponent: () => import('./pages/catalog.page').then((m) => m.CatalogPage) },
  { path: 'loja/:slug', title: 'Produto · Arquibancada', data: { backTo: '/loja' }, loadComponent: () => import('./pages/product.page').then((m) => m.ProductPage) },
  { path: 'carrinho', title: 'Carrinho · Arquibancada', loadComponent: () => import('./pages/cart.page').then((m) => m.CartPage) },
  { path: 'checkout', title: 'Finalizar compra · Arquibancada', canMatch: [authGuard], loadComponent: () => import('./pages/checkout.page').then((m) => m.CheckoutPage) },
  { path: 'banco-teste', title: 'Banco de teste · Arquibancada', loadComponent: () => import('./pages/sandbox-bank.page').then((m) => m.SandboxBankPage) },
];
