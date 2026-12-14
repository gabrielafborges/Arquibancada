import type { Routes } from '@angular/router';

export const ACCOUNT_ROUTES: Routes = [
  { path: '', title: 'Minha conta · Arquibancada', loadComponent: () => import('./pages/account.page').then((m) => m.AccountPage) },
  { path: 'pedidos', title: 'Meus pedidos · Arquibancada', loadComponent: () => import('./pages/orders.page').then((m) => m.OrdersPage) },
  { path: 'pedidos/:id', title: 'Pedido · Arquibancada', loadComponent: () => import('./pages/order-detail.page').then((m) => m.OrderDetailPage) },
];
