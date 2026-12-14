import type { Routes } from '@angular/router';

export const STANDINGS_ROUTES: Routes = [
  { path: '', title: 'Tabela do Brasileirão · Arquibancada', loadComponent: () => import('./pages/standings.page').then((m) => m.StandingsPage) },
  { path: ':ano', title: 'Tabela do Brasileirão · Arquibancada', loadComponent: () => import('./pages/standings.page').then((m) => m.StandingsPage) },
];
