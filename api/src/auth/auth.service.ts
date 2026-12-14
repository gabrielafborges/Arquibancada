import { z } from 'zod';
import type { Env } from '../config/env.js';
import type { Sql, Tx } from '../db.js';
import { enqueueEmail } from '../email/queue.js';
import { emails } from '../email/templates.js';
import { randomToken, sha256 } from '../shared/crypto.js';
import { badRequest, HttpError, tooMany, unauthorized } from '../shared/http-error.js';
import { email, newPassword, parse, personName } from '../shared/validate.js';
import { burnTime, hashPassword, verifyPassword } from './passwords.js';
import { createSession, deleteAllSessions, deleteSession, type SessionInfo } from './sessions.js';
import { decryptSecret, matchStep } from './totp.js';
import { toPublicUser, type PublicUser, type UserRow } from './user.model.js';

// .strict(): qualquer campo a mais (como role: "admin") faz o cadastro ser recusado.
export const registerSchema = z.object({ name: personName, email, password: newPassword }).strict();
export const loginSchema = z.object({ email, password: z.string().min(1).max(128) }).strict();
const codeSchema = z.object({ code: z.string().regex(/^\d{6}$/, 'O código tem 6 dígitos.') }).strict();
const tokenSchema = z.object({ token: z.string().min(20).max(100) }).strict();
const resetSchema = z.object({ token: z.string().min(20).max(100), password: newPassword }).strict();
const forgotSchema = z.object({ email }).strict();
const profileSchema = z.object({ name: personName }).strict();
const favoriteClubSchema = z.object({ clubId: z.uuid('Clube inválido.').nullable() }).strict();
const changePasswordSchema = z.object({ currentPassword: z.string().min(1).max(128), newPassword }).strict();

const MAX_FAILED_LOGINS = 5;
const MAX_CODE_ATTEMPTS = 5;
/** Bloqueio depois de 5 códigos errados seguidos: 15 min, dobrando a cada novo erro, até 24 h. */
const lockMinutesAfter = (failures: number) => Math.min(15 * 2 ** (failures - MAX_CODE_ATTEMPTS), 1440);
const GENERIC_LOGIN_ERROR = 'E-mail ou senha inválidos.';

export type LoginResult =
  | { kind: 'ok'; token: string; user: PublicUser }
  | { kind: 'two-factor'; token: string };

export class AuthService {
  constructor(
    private readonly sql: Sql,
    private readonly env: Env,
  ) {}

  private link(path: string, token: string): string {
    return `${this.env.APP_URL}${path}?token=${encodeURIComponent(token)}`;
  }

  /** Token de link de e-mail: o banco guarda só o hash. */
  private async issueLinkToken(tx: Tx, userId: string, purpose: 'verify_email' | 'reset_password', minutes: number) {
    const token = randomToken();
    await tx`update auth_codes set used_at = now() where user_id = ${userId} and purpose = ${purpose} and used_at is null`;
    await tx`
      insert into auth_codes (user_id, purpose, code_hash, expires_at)
      values (${userId}, ${purpose}, ${sha256(token)}, now() + make_interval(mins => ${minutes}))
    `;
    return token;
  }

  /**
   * O cadastro responde sempre a mesma coisa, exista o e-mail ou não (não dá para
   * descobrir quem tem conta). O e-mail vai para a fila e sai depois.
   */
  async register(body: unknown): Promise<void> {
    const input = parse(registerSchema, body);
    const passwordHash = await hashPassword(input.password);
    await this.sql.begin(async (tx) => {
      const [existing] = await tx<UserRow[]>`select * from users where email = ${input.email}`;
      if (existing) {
        const reset = await this.issueLinkToken(tx, existing.id, 'reset_password', 60);
        await enqueueEmail(tx, existing.email, emails.alreadyRegistered(existing.name, `${this.env.APP_URL}/entrar`, this.link('/redefinir-senha', reset)));
        return;
      }
      const [user] = await tx<UserRow[]>`
        insert into users (email, name, password_hash) values (${input.email}, ${input.name}, ${passwordHash})
        returning *
      `;
      const token = await this.issueLinkToken(tx, user!.id, 'verify_email', 24 * 60);
      await enqueueEmail(tx, user!.email, emails.verifyEmail(user!.name, this.link('/confirmar-email', token)));
    });
  }

  async verifyEmail(body: unknown): Promise<void> {
    const { token } = parse(tokenSchema, body);
    const ok = await this.sql.begin(async (tx) => {
      const [code] = await tx<{ id: string; user_id: string }[]>`
        update auth_codes set used_at = now()
        where code_hash = ${sha256(token)} and purpose = 'verify_email' and used_at is null and expires_at > now()
        returning id, user_id
      `;
      if (!code) return false;
      await tx`update users set email_verified_at = coalesce(email_verified_at, now()), updated_at = now() where id = ${code.user_id}`;
      return true;
    });
    if (!ok) throw badRequest('Link inválido ou vencido. Peça um novo.');
  }

  async resendVerification(body: unknown): Promise<void> {
    const input = parse(forgotSchema, body);
    await this.sql.begin(async (tx) => {
      const [user] = await tx<UserRow[]>`select * from users where email = ${input.email} and email_verified_at is null`;
      if (!user) return;
      const token = await this.issueLinkToken(tx, user.id, 'verify_email', 24 * 60);
      await enqueueEmail(tx, user.email, emails.verifyEmail(user.name, this.link('/confirmar-email', token)));
    });
  }

  async login(body: unknown, info: SessionInfo): Promise<LoginResult> {
    const input = parse(loginSchema, body);
    const [user] = await this.sql<UserRow[]>`select * from users where email = ${input.email}`;
    if (!user) {
      await burnTime(input.password);
      throw unauthorized(GENERIC_LOGIN_ERROR);
    }
    if (user.locked_until && user.locked_until > new Date()) {
      throw tooMany('Conta temporariamente bloqueada por excesso de tentativas. Tente mais tarde ou crie uma nova senha.');
    }
    if (!(await verifyPassword(user.password_hash, input.password))) {
      await this.registerFailedLogin(user);
      throw unauthorized(GENERIC_LOGIN_ERROR);
    }
    if (user.blocked_at) throw new HttpError(403, 'Esta conta está bloqueada. Fale com o suporte.');
    if (!user.email_verified_at) {
      throw new HttpError(403, 'Confirme seu e-mail antes de entrar. Procure o link na sua caixa de entrada.', { code: 'EMAIL_NOT_VERIFIED' });
    }
    await this.sql`update users set failed_logins = 0, locked_until = null where id = ${user.id}`;

    if (user.role === 'admin') {
      // Admin: senha certa ainda não basta. Sessão provisória até digitar o código do app autenticador.
      if (!user.totp_secret_enc) {
        throw new HttpError(403, 'O app autenticador ainda não foi configurado. Rode "npm run seed:admin" na pasta api.');
      }
      const token = await createSession(this.sql, this.env, user, 'pending_2fa', info);
      return { kind: 'two-factor', token };
    }
    const token = await createSession(this.sql, this.env, user, 'full', info);
    return { kind: 'ok', token, user: toPublicUser(user) };
  }

  /** 5 erros seguidos bloqueiam a conta por 15 min; cada novo erro dobra o tempo (até 24 h). */
  private async registerFailedLogin(user: UserRow): Promise<void> {
    const failed = user.failed_logins + 1;
    const lockMinutes = failed >= MAX_FAILED_LOGINS ? Math.min(15 * 2 ** (failed - MAX_FAILED_LOGINS), 1440) : 0;
    await this.sql`
      update users set failed_logins = ${failed},
        locked_until = ${lockMinutes ? this.sql`now() + make_interval(mins => ${lockMinutes})` : this.sql`locked_until`}
      where id = ${user.id}
    `;
  }

  /**
   * Confere o código do app autenticador do admin.
   * - Vale o código do intervalo de 30 s atual, do anterior ou do seguinte.
   * - Um código já aceito não vale de novo (quem espiar a tela não reaproveita).
   * - 5 erros seguidos derrubam a sessão provisória e bloqueiam a conta por 15 min
   *   (o bloqueio dobra a cada novo erro). Entrar de novo com a senha não zera a conta:
   *   só um código certo zera.
   */
  async verifyAdminCode(sessionId: string, user: UserRow, body: unknown, info: SessionInfo): Promise<{ token: string; user: PublicUser }> {
    const { code } = parse(codeSchema, body);
    const result = await this.sql.begin(async (tx) => {
      const [row] = await tx<UserRow[]>`select * from users where id = ${user.id} for update`;
      if (!row?.totp_secret_enc || row.role !== 'admin' || row.blocked_at) {
        await deleteSession(tx, sessionId);
        return { ok: false as const, message: 'Entre com e-mail e senha de novo.' };
      }
      if (row.locked_until && row.locked_until > new Date()) {
        await deleteSession(tx, sessionId);
        return { ok: false as const, message: 'Conta temporariamente bloqueada por excesso de tentativas. Entre com a senha de novo mais tarde.' };
      }
      let secret: string;
      try {
        secret = decryptSecret(row.totp_secret_enc, this.env.APP_SECRET);
      } catch {
        // APP_SECRET mudou depois do QR: o segredo antigo não abre mais.
        await deleteSession(tx, sessionId);
        return { ok: false as const, message: 'O app autenticador precisa ser configurado de novo: rode "npm run seed:admin -- --novo-autenticador" na pasta api.' };
      }
      const step = matchStep(secret, code);
      const reused = step !== null && row.totp_last_step !== null && step <= Number(row.totp_last_step);
      if (step === null || reused) {
        const failures = row.totp_failures + 1;
        if (failures >= MAX_CODE_ATTEMPTS) {
          await tx`
            update users set totp_failures = ${failures}, locked_until = now() + make_interval(mins => ${lockMinutesAfter(failures)})
            where id = ${row.id}`;
          await deleteSession(tx, sessionId);
          return { ok: false as const, message: 'Tentativas esgotadas. A conta ficou bloqueada por um tempo; depois, entre com a senha de novo.' };
        }
        await tx`update users set totp_failures = ${failures} where id = ${row.id}`;
        const left = MAX_CODE_ATTEMPTS - failures;
        const why = reused ? 'Este código já foi usado. Espere o próximo aparecer no app.' : 'Código incorreto.';
        return { ok: false as const, message: `${why} Restam ${left} ${left === 1 ? 'tentativa' : 'tentativas'}.` };
      }
      await tx`update users set totp_last_step = ${step}, totp_failures = 0, locked_until = null where id = ${row.id}`;
      // Troca a sessão provisória por uma nova (token novo): evita fixação de sessão.
      await deleteSession(tx, sessionId);
      const token = await createSession(tx, this.env, row, 'full', info);
      await tx`insert into audit_log (actor_id, action, ip) values (${row.id}, 'admin.login', ${info.ip ?? null})`;
      return { ok: true as const, token };
    });
    if (!result.ok) throw unauthorized(result.message);
    return { token: result.token, user: toPublicUser(user) };
  }

  async logout(sessionId: string): Promise<void> {
    await deleteSession(this.sql, sessionId);
  }

  async forgotPassword(body: unknown): Promise<void> {
    const input = parse(forgotSchema, body);
    await this.sql.begin(async (tx) => {
      const [user] = await tx<UserRow[]>`select * from users where email = ${input.email}`;
      if (!user) return; // mesma resposta para e-mail que não existe
      const token = await this.issueLinkToken(tx, user.id, 'reset_password', 60);
      await enqueueEmail(tx, user.email, emails.resetPassword(user.name, this.link('/redefinir-senha', token)));
    });
  }

  async resetPassword(body: unknown): Promise<void> {
    const input = parse(resetSchema, body);
    const passwordHash = await hashPassword(input.password);
    const ok = await this.sql.begin(async (tx) => {
      const [code] = await tx<{ user_id: string }[]>`
        update auth_codes set used_at = now()
        where code_hash = ${sha256(input.token)} and purpose = 'reset_password' and used_at is null and expires_at > now()
        returning user_id
      `;
      if (!code) return false;
      const [user] = await tx<UserRow[]>`
        update users set password_hash = ${passwordHash}, failed_logins = 0, locked_until = null,
          email_verified_at = coalesce(email_verified_at, now()), updated_at = now()
        where id = ${code.user_id} returning *
      `;
      await deleteAllSessions(tx, code.user_id);
      await enqueueEmail(tx, user!.email, emails.passwordChanged(user!.name));
      return true;
    });
    if (!ok) throw badRequest('Link inválido ou vencido. Peça um novo.');
  }

  async updateProfile(user: UserRow, body: unknown): Promise<PublicUser> {
    const input = parse(profileSchema, body);
    const [updated] = await this.sql<UserRow[]>`update users set name = ${input.name}, updated_at = now() where id = ${user.id} returning *`;
    return toPublicUser(updated!);
  }

  /** Clube do coração: um por pessoa, ou nenhum (null). */
  async setFavoriteClub(user: UserRow, body: unknown): Promise<PublicUser> {
    const { clubId } = parse(favoriteClubSchema, body);
    if (clubId) {
      const [club] = await this.sql`select 1 from clubs where id = ${clubId}`;
      if (!club) throw badRequest('Clube não encontrado.');
    }
    const [updated] = await this.sql<UserRow[]>`update users set favorite_club_id = ${clubId}, updated_at = now() where id = ${user.id} returning *`;
    return toPublicUser(updated!);
  }

  async changePassword(user: UserRow, sessionId: string, body: unknown): Promise<void> {
    const input = parse(changePasswordSchema, body);
    if (!(await verifyPassword(user.password_hash, input.currentPassword))) throw badRequest('Senha atual incorreta.');
    const passwordHash = await hashPassword(input.newPassword);
    await this.sql.begin(async (tx) => {
      await tx`update users set password_hash = ${passwordHash}, updated_at = now() where id = ${user.id}`;
      // Derruba as outras sessões (outro computador, celular perdido...), mantém a atual.
      await tx`delete from sessions where user_id = ${user.id} and id <> ${sessionId}`;
      await enqueueEmail(tx, user.email, emails.passwordChanged(user.name));
    });
  }
}
