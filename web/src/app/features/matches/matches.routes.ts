import type { Routes } from '@angular/router';

export const MATCHES_ROUTES: Routes = [
  { path: '', title: 'Jogos · Arquibancada', loadComponent: () => import('./pages/matches.page').then((m) => m.MatchesPage) },
  { path: ':id', title: 'Jogo · Arquibancada', data: { backTo: '/jogos' }, loadComponent: () => import('./pages/match.page').then((m) => m.MatchPage) },
];
