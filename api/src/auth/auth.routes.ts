import { Router, type Request } from 'express';
import { unauthorized } from '../shared/http-error.js';
import type { AuthService } from './auth.service.js';
import { currentUser, requireAuth } from './middleware.js';
import type { SessionCookies } from './sessions.js';
import { toPublicUser } from './user.model.js';
import type { createRateLimits } from '../security/rate-limits.js';

const info = (req: Request) => ({ ip: req.ip, userAgent: req.get('user-agent') });

export function authRoutes(auth: AuthService, cookies: SessionCookies, limits: ReturnType<typeof createRateLimits>): Router {
  const r = Router();

  r.post('/register', limits.register, async (req, res) => {
    await auth.register(req.body);
    res.status(202).json({ message: 'Se o e-mail estiver certo, você vai receber um link para confirmar a conta.' });
  });

  r.post('/verify-email', limits.emailLinks, async (req, res) => {
    await auth.verifyEmail(req.body);
    res.json({ message: 'E-mail confirmado. Agora é só entrar.' });
  });

  r.post('/resend-verification', limits.emailLinks, async (req, res) => {
    await auth.resendVerification(req.body);
    res.status(202).json({ message: 'Se houver uma conta esperando confirmação, enviamos um novo link.' });
  });

  r.post('/login', limits.login, async (req, res) => {
    // Quem já estava logado ganha sessão nova: o token antigo não serve mais.
    if (req.auth) await auth.logout(req.auth.sessionId);
    const result = await auth.login(req.body, info(req));
    if (result.kind === 'two-factor') {
      cookies.set(res, result.token, 'pending_2fa');
      res.json({ twoFactorRequired: true });
      return;
    }
    cookies.set(res, result.token, 'full');
    res.json({ user: result.user });
  });

  r.post('/2fa', limits.twoFactor, async (req, res) => {
    if (req.auth?.stage !== 'pending_2fa') throw unauthorized('Entre com e-mail e senha primeiro.');
    const result = await auth.verifyAdminCode(req.auth.sessionId, req.auth.user, req.body, info(req));
    cookies.set(res, result.token, 'full');
    res.json({ user: result.user });
  });

  r.post('/logout', async (req, res) => {
    if (req.auth) await auth.logout(req.auth.sessionId);
    cookies.clear(res);
    res.status(204).end();
  });

  r.get('/me', (req, res) => {
    if (req.auth?.stage === 'pending_2fa') {
      res.json({ user: null, twoFactorPending: true });
      return;
    }
    res.json({ user: req.auth ? toPublicUser(req.auth.user) : null });
  });

  r.post('/forgot-password', limits.emailLinks, async (req, res) => {
    await auth.forgotPassword(req.body);
    res.status(202).json({ message: 'Se existir uma conta com esse e-mail, enviamos um link para criar uma nova senha.' });
  });

  r.post('/reset-password', limits.emailLinks, async (req, res) => {
    await auth.resetPassword(req.body);
    cookies.clear(res);
    res.json({ message: 'Senha alterada. Entre com a nova senha.' });
  });

  r.patch('/me', requireAuth, async (req, res) => {
    res.json({ user: await auth.updateProfile(currentUser(req), req.body) });
  });

  r.patch('/me/favorite-club', requireAuth, async (req, res) => {
    res.json({ user: await auth.setFavoriteClub(currentUser(req), req.body) });
  });

  r.post('/me/password', requireAuth, async (req, res) => {
    await auth.changePassword(currentUser(req), req.auth!.sessionId, req.body);
    res.json({ message: 'Senha alterada. As outras sessões foram encerradas.' });
  });

  return r;
}
