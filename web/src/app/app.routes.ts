import type { Routes } from '@angular/router';
import { adminGuard, authGuard } from '@core/auth/auth.guards';

export const routes: Routes = [
  { path: '', title: 'Arquibancada · Brasileirão', data: { backButton: false }, loadComponent: () => import('@features/home/home.page').then((m) => m.HomePage) },
  { path: '', loadChildren: () => import('@features/auth/auth.routes').then((m) => m.AUTH_ROUTES) },
  { path: '', loadChildren: () => import('@features/store/store.routes').then((m) => m.STORE_ROUTES) },
  { path: 'tabela', loadChildren: () => import('@features/standings/standings.routes').then((m) => m.STANDINGS_ROUTES) },
  { path: 'jogos', loadChildren: () => import('@features/matches/matches.routes').then((m) => m.MATCHES_ROUTES) },
  { path: 'clubes', loadChildren: () => import('@features/clubs/clubs.routes').then((m) => m.CLUBS_ROUTES) },
  { path: 'novidades-da-bola', loadChildren: () => import('@features/market/market.routes').then((m) => m.MARKET_ROUTES) },
  { path: '', loadChildren: () => import('@features/institutional/institutional.routes').then((m) => m.INSTITUTIONAL_ROUTES) },
  { path: 'conta', canMatch: [authGuard], loadChildren: () => import('@features/account/account.routes').then((m) => m.ACCOUNT_ROUTES) },
  { path: 'admin', canMatch: [adminGuard], loadChildren: () => import('@features/admin/admin.routes').then((m) => m.ADMIN_ROUTES) },
  // Rota que só existe para testar entrega de e-mails no desenvolvimento.
  { path: 'dev/caixa-de-entrada', title: 'Caixa de e-mails (dev)', loadComponent: () => import('@features/dev/mailbox.page').then((m) => m.MailboxPage) },
  { path: '**', title: 'Página não encontrada', loadComponent: () => import('@features/home/not-found.page').then((m) => m.NotFoundPage) },
];
