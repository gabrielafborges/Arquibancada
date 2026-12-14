import { z } from 'zod';

const bool = z
  .enum(['true', 'false'])
  .optional()
  .transform((v) => v === 'true');

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(3335),
  /** Endereço do site (Angular). Só requisições vindas dele podem alterar dados. */
  APP_URL: z.url().default('http://localhost:4203'),
  DATABASE_URL: z.string().default('postgresql://postgres:postgres@127.0.0.1:54322/postgres'),
  /** Segredo para assinar códigos e webhooks. Em produção precisa ter pelo menos 32 caracteres. */
  APP_SECRET: z.string().min(16).default('dev-secret-troque-em-producao-0123456789'),
  SESSION_DAYS: z.coerce.number().int().min(1).max(30).default(7),
  /** Em produção o cookie sai com Secure e o prefixo __Host-. */
  COOKIE_SECURE: bool,
  TRUST_PROXY: bool,
  RESEND_API_KEY: z
    .string()
    .optional()
    .transform((v) => v || undefined),
  EMAIL_FROM: z.string().default('Arquibancada <nao-responda@arquibancada.local>'),
  /** Segredo que o "banco" usa para assinar o aviso de Pix pago. Só o servidor conhece. */
  PIX_WEBHOOK_SECRET: z.string().min(16).default('dev-pix-secret-troque-em-producao-123'),
  /** Banco de teste para pagar o Pix simulado. Desligue se um dia usar um PSP de verdade. */
  PIX_SANDBOX: z
    .enum(['on', 'off'])
    .default('on')
    .transform((v) => v === 'on'),
  STRIPE_SECRET_KEY: z
    .string()
    .regex(/^sk_test_/, 'Use só chave de TESTE da Stripe (sk_test_...).')
    .optional()
    .or(z.literal('').transform(() => undefined)),
  STRIPE_WEBHOOK_SECRET: z
    .string()
    .regex(/^whsec_/)
    .optional()
    .or(z.literal('').transform(() => undefined)),
  EMAIL_WORKER: z
    .enum(['on', 'off'])
    .default('on')
    .transform((v) => v === 'on'),
});

export type Env = z.infer<typeof schema>;

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  // Variável vazia no .env conta como não definida (vale o padrão).
  const env = schema.parse(Object.fromEntries(Object.entries(source).filter(([, v]) => v !== '')));
  if (env.NODE_ENV === 'production') {
    if (env.APP_SECRET.length < 32 || env.APP_SECRET.startsWith('dev-')) {
      throw new Error('APP_SECRET de produção precisa ser aleatório e ter 32+ caracteres.');
    }
    if (!env.COOKIE_SECURE) throw new Error('Em produção, COOKIE_SECURE precisa ser true.');
    if (env.PIX_WEBHOOK_SECRET.startsWith('dev-')) throw new Error('PIX_WEBHOOK_SECRET de produção precisa ser aleatório.');
  }
  return env;
}
