import { createApp } from './app.js';
import { loadEnv } from './config/env.js';
import { createDb } from './db.js';
import { DevMailboxProvider, ResendProvider } from './email/providers.js';
import { startEmailWorker } from './email/worker.js';
import { StripeGateway } from './payments/stripe.gateway.js';

const env = loadEnv();
const sql = createDb(env.DATABASE_URL);
const card = env.STRIPE_SECRET_KEY ? new StripeGateway(env.STRIPE_SECRET_KEY, env.STRIPE_WEBHOOK_SECRET) : undefined;
const app = createApp({ sql, env, card });

// A cada 30 s: pedidos não pagos a tempo expiram e devolvem estoque e cupom.
const expirer = setInterval(() => {
  app.orders.expireStale().then((n) => n && console.log(`[pedidos] ${n} pedido(s) expirado(s)`)).catch((e) => console.error('[pedidos]', e));
}, 30_000);

const provider = env.RESEND_API_KEY ? new ResendProvider(env.RESEND_API_KEY) : new DevMailboxProvider();
const stopWorker = env.EMAIL_WORKER ? startEmailWorker(sql, provider, env.EMAIL_FROM) : () => undefined;

const server = app.listen(env.PORT, () => {
  console.log(`API da Arquibancada em http://localhost:${env.PORT}`);
  console.log(`Pagamentos: Pix simulado${card ? ' + cartão (Stripe, modo teste)' : ' (cartão desligado: falta STRIPE_SECRET_KEY)'}`);
  console.log(`E-mails: ${provider.name === 'resend' ? 'enviados pelo Resend' : 'caixa de desenvolvimento em /api/dev/mailbox'}`);
});

async function shutdown() {
  stopWorker();
  clearInterval(expirer);
  server.close();
  await sql.end({ timeout: 5 });
  process.exit(0);
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
