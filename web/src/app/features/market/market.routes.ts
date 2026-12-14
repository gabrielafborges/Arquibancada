import type { Routes } from '@angular/router';

export const MARKET_ROUTES: Routes = [
  { path: '', title: 'Novidades da bola · Arquibancada', loadComponent: () => import('./pages/market.page').then((m) => m.MarketPage) },
];
