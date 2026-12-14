import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { app, browser, createUser, env, lastEmail, PASSWORD, resetDb, sql, tokenFrom, totpNow, uniqueEmail } from './helpers.js';
import request from 'supertest';

beforeEach(resetDb);
afterAll(async () => {
  await resetDb();
  await sql.end();
});

describe('cadastro', () => {
  it('cria a conta como customer, responde na hora e põe o e-mail na fila', async () => {
    const b = await browser();
    const email = uniqueEmail();
    const res = await b.post('/api/auth/register', { name: 'Ana Souza', email, password: PASSWORD });
    expect(res.status).toBe(202);
    const [user] = await sql`select role, email_verified_at from users where email = ${email}`;
    expect(user).toMatchObject({ role: 'customer', email_verified_at: null });
    const mail = await lastEmail(email);
    expect(mail?.template).toBe('verify_email');
  });

  it('ATAQUE: role "admin" no cadastro é recusado e nenhum usuário é criado', async () => {
    const b = await browser();
    const email = uniqueEmail();
    const res = await b.post('/api/auth/register', { name: 'Hacker', email, password: PASSWORD, role: 'admin' });
    expect(res.status).toBe(400);
    expect(await sql`select 1 from users where email = ${email}`).toHaveLength(0);
  });

  it('ATAQUE: script no nome é recusado', async () => {
    const b = await browser();
    const res = await b.post('/api/auth/register', { name: '<img src=x onerror=alert(1)>', email: uniqueEmail(), password: PASSWORD });
    expect(res.status).toBe(400);
  });

  it('e-mail já cadastrado: mesma resposta, sem revelar que a conta existe', async () => {
    const user = await createUser();
    const b = await browser();
    const res = await b.post('/api/auth/register', { name: 'Outra Pessoa', email: user.email, password: PASSWORD });
    expect(res.status).toBe(202);
    expect((await lastEmail(user.email))?.template).toBe('already_registered');
  });

  it('senha fraca é recusada', async () => {
    const b = await browser();
    const res = await b.post('/api/auth/register', { name: 'Ana', email: uniqueEmail(), password: '123' });
    expect(res.status).toBe(400);
  });
});

describe('confirmação de e-mail e login', () => {
  it('não entra antes de confirmar; entra depois do link', async () => {
    const b = await browser();
    const email = uniqueEmail();
    await b.post('/api/auth/register', { name: 'Bia Lima', email, password: PASSWORD });
    expect((await b.login(email)).status).toBe(403);

    const token = tokenFrom((await lastEmail(email))!.text_body)!;
    expect((await b.post('/api/auth/verify-email', { token })).status).toBe(200);
    // O link é de uso único.
    expect((await b.post('/api/auth/verify-email', { token })).status).toBe(400);

    const login = await b.login(email);
    expect(login.status).toBe(200);
    expect(login.body.user).toMatchObject({ email, role: 'customer' });
    expect((await b.get('/api/auth/me')).body.user.email).toBe(email);
  });

  it('cookie de sessão é HttpOnly e SameSite', async () => {
    const user = await createUser();
    const b = await browser();
    const res = await b.login(user.email);
    const cookie = ([] as string[]).concat(res.headers['set-cookie']).find((c) => c.startsWith('sid='))!;
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=Lax/i);
    expect(cookie).toMatch(/Path=\//);
  });

  it('o banco guarda só o hash do token, nunca o valor do cookie', async () => {
    const user = await createUser();
    const b = await browser();
    const res = await b.login(user.email);
    const token = ([] as string[]).concat(res.headers['set-cookie']).find((c) => c.startsWith('sid='))!.split(';')[0]!.slice(4);
    const rows = await sql`select token_hash from sessions where user_id = ${user.id}`;
    expect(rows).toHaveLength(1);
    expect(Buffer.from(rows[0]!.token_hash).toString()).not.toContain(token);
  });

  it('e-mail inexistente e senha errada dão a mesma mensagem', async () => {
    const user = await createUser();
    const b = await browser();
    const wrong = await b.login(user.email, 'SenhaErrada999');
    const ghost = await b.login(uniqueEmail(), 'SenhaErrada999');
    expect(wrong.status).toBe(401);
    expect(ghost.status).toBe(401);
    expect(wrong.body.error).toBe(ghost.body.error);
  });

  it('ATAQUE: força bruta na senha bloqueia a conta depois de 5 erros', async () => {
    const user = await createUser();
    const b = await browser();
    for (let i = 0; i < 5; i++) await b.login(user.email, `Errada${i}abc123`);
    const res = await b.login(user.email); // senha certa, mas a conta está bloqueada
    expect(res.status).toBe(429);
  });

  it('logout apaga a sessão no banco', async () => {
    const user = await createUser();
    const b = await browser();
    await b.login(user.email);
    expect((await b.post('/api/auth/logout')).status).toBe(204);
    expect(await sql`select 1 from sessions where user_id = ${user.id}`).toHaveLength(0);
    expect((await b.get('/api/auth/me')).body.user).toBeNull();
  });

  it('usuário bloqueado perde o acesso na hora', async () => {
    const user = await createUser();
    const b = await browser();
    await b.login(user.email);
    await sql`update users set blocked_at = now() where id = ${user.id}`;
    expect((await b.get('/api/auth/me')).body.user).toBeNull();
  });
});

describe('admin: /admin e código de acesso', () => {
  it('ATAQUE: sem login, cliente comum ou admin sem código não usam a API de admin', async () => {
    const anon = await browser();
    expect((await anon.get('/api/admin/qualquer-coisa')).status).toBe(401);

    const customer = await createUser();
    const c = await browser();
    await c.login(customer.email);
    expect((await c.get('/api/admin/qualquer-coisa')).status).toBe(403);

    const admin = await createUser({ role: 'admin' });
    const a = await browser();
    const login = await a.login(admin.email);
    expect(login.body).toEqual({ twoFactorRequired: true });
    expect((await a.get('/api/admin/qualquer-coisa')).status).toBe(401);
    expect((await a.get('/api/auth/me')).body).toEqual({ user: null, twoFactorPending: true });
  });

  it('admin entra com senha + código do app autenticador, e ganha um token de sessão novo', async () => {
    const admin = await createUser({ role: 'admin' });
    const a = await browser();
    const login = await a.login(admin.email);
    const pendingCookie = ([] as string[]).concat(login.headers['set-cookie']).find((c) => c.startsWith('sid='))!;
    const res = await a.post('/api/auth/2fa', { code: totpNow(admin.totpSecret) });
    expect(res.status).toBe(200);
    expect(res.body.user.role).toBe('admin');
    const fullCookie = ([] as string[]).concat(res.headers['set-cookie']).find((c) => c.startsWith('sid='))!;
    expect(fullCookie.split(';')[0]).not.toBe(pendingCookie.split(';')[0]);
    // A rota de admin agora passa do guard (404 porque não existe nada nela).
    expect((await a.get('/api/admin/qualquer-coisa')).status).toBe(404);
    expect(await sql`select 1 from audit_log where actor_id = ${admin.id} and action = 'admin.login'`).toHaveLength(1);
  });

  it('nenhum código de acesso sai por e-mail', async () => {
    const admin = await createUser({ role: 'admin' });
    const a = await browser();
    await a.login(admin.email);
    expect(await lastEmail(admin.email)).toBeUndefined();
  });

  it('aceita o código de 30 s atrás (relógio do celular atrasado)', async () => {
    const admin = await createUser({ role: 'admin' });
    const a = await browser();
    await a.login(admin.email);
    expect((await a.post('/api/auth/2fa', { code: totpNow(admin.totpSecret, -1) })).status).toBe(200);
  });

  it('ATAQUE: adivinhar o código — 5 erros bloqueiam a conta, e nem o código certo nem a senha certa entram', async () => {
    const admin = await createUser({ role: 'admin' });
    const a = await browser();
    await a.login(admin.email);
    const valid = new Set([-1, 0, 1].map((o) => totpNow(admin.totpSecret, o)));
    const wrong = ['000000', '111111', '222222', '333333'].find((c) => !valid.has(c))!;
    for (let i = 0; i < 4; i++) {
      const res = await a.post('/api/auth/2fa', { code: wrong });
      expect(res.status).toBe(401);
      expect(res.body.error).toMatch(/incorreto/);
    }
    const fifth = await a.post('/api/auth/2fa', { code: wrong });
    expect(fifth.body.error).toMatch(/esgotadas/);
    expect((await a.post('/api/auth/2fa', { code: totpNow(admin.totpSecret) })).status).toBe(401);
    expect((await a.get('/api/admin/qualquer-coisa')).status).toBe(401);
    // Entrar de novo com a senha não dá 5 chances novas: a conta está bloqueada.
    expect((await a.login(admin.email)).status).toBe(429);
  });

  it('ATAQUE: repetir um código já usado (quem espiou a tela) não entra', async () => {
    const admin = await createUser({ role: 'admin' });
    const code = totpNow(admin.totpSecret);
    const first = await browser();
    await first.login(admin.email);
    expect((await first.post('/api/auth/2fa', { code })).status).toBe(200);
    const thief = await browser();
    await thief.login(admin.email);
    const res = await thief.post('/api/auth/2fa', { code });
    expect(res.status).toBe(401);
    expect(res.body.error).toMatch(/já foi usado/);
  });

  it('admin sem app autenticador configurado não entra nem com a senha certa', async () => {
    const admin = await createUser({ role: 'admin', withTotp: false });
    const a = await browser();
    const res = await a.login(admin.email);
    expect(res.status).toBe(403);
    expect(res.body.error).toMatch(/autenticador/);
    expect((await a.get('/api/auth/me')).body.twoFactorPending).toBeFalsy();
  });

  it('o segredo do autenticador fica cifrado no banco', async () => {
    const admin = await createUser({ role: 'admin' });
    const [row] = await sql<{ totp_secret_enc: string }[]>`select totp_secret_enc from users where id = ${admin.id}`;
    expect(row!.totp_secret_enc).toMatch(/^v1\./);
    expect(row!.totp_secret_enc).not.toContain(admin.totpSecret);
  });
});

describe('CSRF e erros', () => {
  it('ATAQUE: POST de outro site é recusado', async () => {
    const res = await request(app).post('/api/auth/register').set('Origin', 'https://site-malicioso.com').send({});
    expect(res.status).toBe(403);
  });

  it('ATAQUE: POST sem o token XSRF é recusado', async () => {
    const res = await request(app).post('/api/auth/login').set('Origin', env.APP_URL).send({ email: 'a@teste.dev', password: 'x' });
    expect(res.status).toBe(403);
  });

  it('JSON malformado dá 400 sem stack trace', async () => {
    const b = await browser();
    const res = await b.post('/api/auth/login').set('Content-Type', 'application/json').send('{"email":');
    expect(res.status).toBe(400);
    expect(JSON.stringify(res.body)).not.toMatch(/at .*\.(js|ts)/);
  });

  it('cabeçalhos de segurança estão presentes', async () => {
    const res = await request(app).get('/api/health');
    expect(res.headers['content-security-policy']).toContain("default-src 'none'");
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-powered-by']).toBeUndefined();
  });
});

describe('senha', () => {
  it('esqueci a senha: link de uso único, derruba as sessões e avisa por e-mail', async () => {
    const user = await createUser();
    const other = await browser();
    await other.login(user.email);

    const b = await browser();
    expect((await b.post('/api/auth/forgot-password', { email: user.email })).status).toBe(202);
    const token = tokenFrom((await lastEmail(user.email))!.text_body)!;
    expect((await b.post('/api/auth/reset-password', { token, password: 'NovaSenha456' })).status).toBe(200);
    expect((await b.post('/api/auth/reset-password', { token, password: 'OutraSenha789' })).status).toBe(400);

    expect((await other.get('/api/auth/me')).body.user).toBeNull();
    expect((await b.login(user.email, 'NovaSenha456')).status).toBe(200);
    expect((await lastEmail(user.email))?.template).toBe('password_changed');
  });

  it('esqueci a senha com e-mail inexistente responde igual', async () => {
    const b = await browser();
    expect((await b.post('/api/auth/forgot-password', { email: uniqueEmail() })).status).toBe(202);
  });
});
