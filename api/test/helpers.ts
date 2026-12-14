import request from 'supertest';
import type { Test } from 'supertest';
import { createApp } from '../src/app.js';
import { hashPassword } from '../src/auth/passwords.js';
import { codeAt, encryptSecret, generateSecret, stepAt } from '../src/auth/totp.js';
import { loadEnv } from '../src/config/env.js';
import { createDb } from '../src/db.js';

export const env = loadEnv({
  NODE_ENV: 'test',
  APP_URL: 'http://localhost:4200',
  DATABASE_URL: process.env.TEST_DATABASE_URL ?? 'postgresql://postgres:postgres@127.0.0.1:54322/postgres',
  EMAIL_WORKER: 'off',
});
export const sql = createDb(env.DATABASE_URL);
// Testes não usam a rede: a ESPN "falha" e a página inicial vem com as seções vazias.
export const app = createApp({ sql, env, espnFetch: async () => { throw new Error('sem rede nos testes'); } });
export const orders = app.orders;
export const ORIGIN = env.APP_URL;
export const PASSWORD = 'SenhaForte123';

/** Apaga tudo que os testes criam (só e-mails terminados em @teste.dev). */
export async function resetDb(): Promise<void> {
  await sql`delete from email_jobs where to_email like '%@teste.dev'`;
  await sql`delete from orders where user_id in (select id from users where email like '%@teste.dev')`;
  await sql`delete from audit_log where actor_id in (select id from users where email like '%@teste.dev')`;
  await sql`delete from users where email like '%@teste.dev'`;
}

let seq = 0;
export const uniqueEmail = (prefix = 'user') => `${prefix}-${Date.now()}-${++seq}@teste.dev`;

/** Admins de teste já saem com app autenticador configurado (o segredo volta em `totpSecret`). */
export async function createUser(opts: { role?: 'customer' | 'admin'; verified?: boolean; email?: string; name?: string; withTotp?: boolean } = {}) {
  const email = opts.email ?? uniqueEmail(opts.role ?? 'customer');
  const totpSecret = opts.role === 'admin' && opts.withTotp !== false ? generateSecret() : null;
  const [u] = await sql<{ id: string; email: string }[]>`
    insert into users (email, name, password_hash, role, email_verified_at, totp_secret_enc)
    values (${email}, ${opts.name ?? 'Pessoa Teste'}, ${await hashPassword(PASSWORD)}, ${opts.role ?? 'customer'},
            ${opts.verified === false ? null : new Date()}, ${totpSecret ? encryptSecret(totpSecret, env.APP_SECRET) : null})
    returning id, email
  `;
  return { ...u!, totpSecret: totpSecret ?? '' };
}

/** O código que o app autenticador mostraria agora (ou `offset` intervalos de 30 s antes/depois). */
export const totpNow = (secret: string, offset = 0) => codeAt(secret, stepAt() + offset);

/**
 * Agente que guarda cookies, como um navegador. Faz um GET antes para receber o
 * cookie XSRF-TOKEN e manda o cabeçalho em todo POST/PATCH/DELETE, igual ao Angular.
 */
export class Browser {
  readonly agent = request.agent(app);
  private xsrf = '';

  async init(): Promise<this> {
    const res = await this.agent.get('/api/auth/me');
    const cookie = ([] as string[]).concat(res.headers['set-cookie'] ?? []).find((c) => c.startsWith('XSRF-TOKEN='));
    if (cookie) this.xsrf = cookie.split(';')[0]!.split('=')[1]!;
    return this;
  }

  get(url: string): Test {
    return this.agent.get(url);
  }

  private write(method: 'post' | 'patch' | 'put' | 'delete', url: string, body?: object): Test {
    const req = this.agent[method](url).set('Origin', ORIGIN).set('X-XSRF-TOKEN', this.xsrf);
    return body ? req.send(body) : req;
  }

  post = (url: string, body?: object) => this.write('post', url, body);
  patch = (url: string, body?: object) => this.write('patch', url, body);
  put = (url: string, body?: object) => this.write('put', url, body);
  delete = (url: string) => this.write('delete', url);

  async login(email: string, password = PASSWORD) {
    return this.post('/api/auth/login', { email, password });
  }
}

export const browser = () => new Browser().init();

/** Último e-mail na fila para o endereço (o que o worker mandaria). */
export async function lastEmail(to: string) {
  const [row] = await sql<{ subject: string; html: string; text_body: string; template: string }[]>`
    select subject, html, text_body, template from email_jobs where to_email = ${to} order by id desc limit 1
  `;
  return row;
}

export const tokenFrom = (text: string) => /token=([A-Za-z0-9_-]+)/.exec(text)?.[1];

/** Admin completo: senha + código do app autenticador. */
export async function adminBrowser() {
  const admin = await createUser({ role: 'admin' });
  const b = await browser();
  await b.login(admin.email);
  const res = await b.post('/api/auth/2fa', { code: totpNow(admin.totpSecret) });
  if (res.status !== 200) throw new Error('2FA do admin falhou no teste');
  return { admin, b };
}

export async function customerBrowser() {
  const user = await createUser();
  const b = await browser();
  await b.login(user.email);
  return { user, b };
}

export const SHIPPING = {
  name: 'Ana Souza',
  cep: '30130-010',
  street: 'Avenida Afonso Pena',
  number: '1000',
  complement: '',
  district: 'Centro',
  city: 'Belo Horizonte',
  state: 'MG',
};
