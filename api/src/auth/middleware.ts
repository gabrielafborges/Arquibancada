import type { NextFunction, Request, RequestHandler, Response } from 'express';
import type { Sql } from '../db.js';
import { forbidden, unauthorized } from '../shared/http-error.js';
import { findSession, type SessionCookies, type SessionStage } from './sessions.js';
import type { UserRow } from './user.model.js';

declare global {
  namespace Express {
    interface Request {
      auth?: { sessionId: string; stage: SessionStage; user: UserRow };
    }
  }
}

/** Lê o cookie e carrega a sessão. Não bloqueia nada: quem bloqueia são os guards abaixo. */
export function loadSession(sql: Sql, cookies: SessionCookies): RequestHandler {
  return async (req: Request, _res: Response, next: NextFunction) => {
    const token: unknown = req.cookies?.[cookies.name];
    if (typeof token === 'string' && token.length > 20 && token.length < 100) {
      const session = await findSession(sql, token);
      if (session && !session.user.blocked_at) {
        req.auth = { sessionId: session.session_id, stage: session.stage, user: session.user };
      }
    }
    next();
  };
}

/** Exige login completo (o admin que ainda não digitou o código de 2FA não passa). */
export const requireAuth: RequestHandler = (req, _res, next) => {
  if (req.auth?.stage !== 'full') throw unauthorized();
  next();
};

/**
 * O papel vem do banco (carregado junto com a sessão), nunca do que o navegador manda.
 * Digitar /admin no endereço só abre a tela; qualquer chamada à API de admin cai aqui.
 */
export const requireAdmin: RequestHandler = (req, _res, next) => {
  if (req.auth?.stage !== 'full') throw unauthorized();
  if (req.auth.user.role !== 'admin') throw forbidden();
  next();
};

export function currentUser(req: Request): UserRow {
  if (!req.auth || req.auth.stage !== 'full') throw unauthorized();
  return req.auth.user;
}
