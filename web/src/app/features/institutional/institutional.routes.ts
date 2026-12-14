import type { Routes } from '@angular/router';

export const INSTITUTIONAL_ROUTES: Routes = [
  { path: 'sobre', title: 'Sobre nós · Arquibancada', loadComponent: () => import('./pages/about.page').then((m) => m.AboutPage) },
  { path: 'termos', title: 'Termos de uso · Arquibancada', loadComponent: () => import('./pages/terms.page').then((m) => m.TermsPage) },
  { path: 'privacidade', title: 'Política de privacidade · Arquibancada', loadComponent: () => import('./pages/privacy.page').then((m) => m.PrivacyPage) },
];
