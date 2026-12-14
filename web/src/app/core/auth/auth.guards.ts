import { inject } from '@angular/core';
import { Router, type CanMatchFn } from '@angular/router';
import { AuthService } from './auth.service';

/*
 * Guards só deixam a navegação mais agradável (não mostram uma tela que vai falhar).
 * Eles NÃO são segurança: quem digita /admin sem ser admin vê a tela de login, e mesmo
 * que burlasse o guard, toda chamada à API de admin é recusada pelo servidor.
 */

export const authGuard: CanMatchFn = async (_route, segments) => {
  const auth = inject(AuthService);
  const router = inject(Router);
  await auth.ready();
  if (auth.isLoggedIn()) return true;
  const back = '/' + segments.map((s) => s.path).join('/');
  return router.createUrlTree(['/entrar'], { queryParams: { voltar: back } });
};

export const adminGuard: CanMatchFn = async () => {
  const auth = inject(AuthService);
  const router = inject(Router);
  await auth.ready();
  if (auth.isAdmin()) return true;
  return router.createUrlTree(auth.isLoggedIn() ? ['/'] : ['/entrar'], auth.isLoggedIn() ? {} : { queryParams: { voltar: '/admin' } });
};

export const guestGuard: CanMatchFn = async () => {
  const auth = inject(AuthService);
  const router = inject(Router);
  await auth.ready();
  return auth.isLoggedIn() ? router.createUrlTree(['/conta']) : true;
};

/** Só aceita voltar para caminhos internos: evita redirecionar para outro site (?voltar=https://...). */
export function safeReturnUrl(value: string | null | undefined, fallback = '/'): string {
  return value && /^\/(?!\/)[\w\-/]*$/.test(value) ? value : fallback;
}
