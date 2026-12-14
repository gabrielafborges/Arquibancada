import { rateLimit, type Options } from 'express-rate-limit';

const base = (windowMinutes: number, limit: number, message: string): Partial<Options> => ({
  windowMs: windowMinutes * 60_000,
  limit,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: message },
});

/** Limites por IP. O bloqueio por conta (senha errada várias vezes) fica no banco, em auth.service. */
export function createRateLimits(enabled: boolean) {
  const make = (opts: Partial<Options>) => rateLimit({ ...opts, skip: () => !enabled });
  return {
    global: make(base(1, 300, 'Muitas requisições. Aguarde um pouco.')),
    login: make(base(15, 10, 'Muitas tentativas de login. Aguarde 15 minutos.')),
    twoFactor: make(base(15, 10, 'Muitas tentativas de código. Aguarde 15 minutos.')),
    register: make(base(60, 5, 'Muitos cadastros deste endereço. Tente mais tarde.')),
    emailLinks: make(base(60, 5, 'Muitos pedidos de e-mail. Tente mais tarde.')),
  };
}
