import type { CookieOptions, Response } from 'express';
import type { Env } from '../config/env.js';
import type { Tx } from '../db.js';
import { randomToken, sha256 } from '../shared/crypto.js';
import type { UserRow } from './user.model.js';

export type SessionStage = 'full' | 'pending_2fa';

const PENDING_MINUTES = 10;

export class SessionCookies {
  readonly name: string;

  constructor(private readonly env: Env) {
    // __Host- só é aceito pelo navegador com Secure, Path=/ e sem Domain: ninguém de um subdomínio o sobrescreve.
    this.name = env.COOKIE_SECURE ? '__Host-sid' : 'sid';
  }

  options(maxAgeMs?: number): CookieOptions {
    return {
      httpOnly: true, // JavaScript da página não lê: um XSS não rouba a sessão.
      secure: this.env.COOKIE_SECURE,
      sameSite: 'lax',
      path: '/',
      ...(maxAgeMs ? { maxAge: maxAgeMs } : {}),
    };
  }

  set(res: Response, token: string, stage: SessionStage): void {
    const ms = stage === 'full' ? this.env.SESSION_DAYS * 86_400_000 : PENDING_MINUTES * 60_000;
    res.cookie(this.name, token, this.options(ms));
  }

  clear(res: Response): void {
    res.clearCookie(this.name, this.options());
  }
}

export interface SessionInfo {
  ip?: string | undefined;
  userAgent?: string | undefined;
}

/** Cria a sessão e devolve o token que vai no cookie. No banco fica só o hash. */
export async function createSession(
  tx: Tx,
  env: Env,
  user: Pick<UserRow, 'id'>,
  stage: SessionStage,
  info: SessionInfo,
): Promise<string> {
  const token = randomToken();
  const minutes = stage === 'full' ? env.SESSION_DAYS * 1440 : PENDING_MINUTES;
  await tx`
    insert into sessions (user_id, token_hash, stage, ip, user_agent, expires_at)
    values (${user.id}, ${sha256(token)}, ${stage}, ${info.ip ?? null}, ${info.userAgent?.slice(0, 300) ?? null},
            now() + make_interval(mins => ${minutes}))
  `;
  return token;
}

export interface SessionRow {
  session_id: string;
  stage: SessionStage;
  user: UserRow;
}

export async function findSession(tx: Tx, token: string): Promise<SessionRow | null> {
  const [row] = await tx<(UserRow & { session_id: string; stage: SessionStage })[]>`
    select s.id as session_id, s.stage, u.*
    from sessions s join users u on u.id = s.user_id
    where s.token_hash = ${sha256(token)} and s.expires_at > now()
  `;
  if (!row) return null;
  const { session_id, stage, ...user } = row;
  return { session_id, stage, user: user as UserRow };
}

export const deleteSession = (tx: Tx, sessionId: string) => tx`delete from sessions where id = ${sessionId}`;

export const deleteAllSessions = (tx: Tx, userId: string) => tx`delete from sessions where user_id = ${userId}`;
