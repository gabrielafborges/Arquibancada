import type { Routes } from '@angular/router';

export const CLUBS_ROUTES: Routes = [
  { path: ':slug', title: 'Clube · Arquibancada', loadComponent: () => import('./pages/club.page').then((m) => m.ClubPage) },
];
