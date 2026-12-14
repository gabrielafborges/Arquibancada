import type { RequestHandler } from 'express';
import { randomToken, safeEqual } from '../shared/crypto.js';
import { forbidden } from '../shared/http-error.js';

/** Nomes que o HttpClient do Angular já usa por padrão. */
export const CSRF_COOKIE = 'XSRF-TOKEN';
export const CSRF_HEADER = 'x-xsrf-token';

const SAFE = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * Proteção contra CSRF em duas camadas:
 * 1. O cabeçalho Origin precisa ser o do site.
 * 2. "Double submit": o valor do cookie XSRF-TOKEN precisa vir também no cabeçalho.
 *    Outro site até faz o navegador mandar o cookie, mas não consegue lê-lo para pôr no cabeçalho.
 */
export function csrfProtection(appUrl: string, secure: boolean, exempt: (path: string) => boolean): RequestHandler {
  const allowedOrigin = new URL(appUrl).origin;
  return (req, res, next) => {
    let token: unknown = req.cookies?.[CSRF_COOKIE];
    if (typeof token !== 'string' || token.length < 20) {
      token = randomToken();
      res.cookie(CSRF_COOKIE, token, { httpOnly: false, secure, sameSite: 'lax', path: '/' });
    }
    if (SAFE.has(req.method) || exempt(req.path)) return next();

    const origin = req.get('origin');
    if (origin && origin !== allowedOrigin) throw forbidden('Origem não permitida.');

    const header = req.get(CSRF_HEADER);
    if (!header || !safeEqual(header, token as string)) throw forbidden('Token de segurança ausente ou inválido. Recarregue a página.');
    next();
  };
}
