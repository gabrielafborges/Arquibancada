import express, { Router } from 'express';
import { z } from 'zod';
import { badRequest } from '../shared/http-error.js';
import { parse } from '../shared/validate.js';
import type { OrderService } from '../store/orders.service.js';
import type { PixService } from './pix.service.js';
import type { CardGateway } from './stripe.gateway.js';

const OUTCOME_MESSAGE: Record<string, string> = {
  paid: 'Pagamento confirmado.',
  duplicate: 'Este pagamento já tinha sido processado.',
  unknown_order: 'Cobrança não encontrada.',
  amount_mismatch: 'O valor pago não confere com o pedido. O pedido não foi liberado.',
  not_pending: 'Este pedido não está mais aguardando pagamento (expirou, foi cancelado ou já foi pago).',
};

/**
 * Webhooks chegam de outros servidores: corpo CRU (a assinatura é calculada sobre os bytes exatos),
 * sem cookie e sem CSRF. A segurança é a assinatura.
 */
export function webhookRoutes(pix: PixService, orders: OrderService, card: CardGateway | undefined): Router {
  const r = Router();
  const raw = express.raw({ type: 'application/json', limit: '64kb' });

  r.post('/pix', raw, async (req, res) => {
    const body = Buffer.isBuffer(req.body) ? req.body.toString('utf8') : '';
    const outcome = await pix.handleWebhook(body, req.get('x-pix-signature'));
    res.json({ received: true, outcome });
  });

  r.post('/stripe', raw, async (req, res) => {
    if (!card) throw badRequest('Stripe não configurada.');
    let event;
    try {
      event = card.constructEvent(req.body as Buffer, req.get('stripe-signature'));
    } catch {
      throw badRequest('Assinatura inválida.');
    }
    if (event.type === 'checkout.session.completed' || event.type === 'checkout.session.async_payment_succeeded') {
      const s = event.data.object;
      if (s.payment_status === 'paid') {
        const orderId = s.metadata?.orderId ?? s.client_reference_id ?? undefined;
        await orders.markPaid('stripe', event.id, { sessionId: s.id, type: event.type }, { orderId }, s.amount_total);
      }
    }
    if (event.type === 'checkout.session.expired') {
      const orderId = event.data.object.metadata?.orderId;
      if (orderId) await orders.expireOne(orderId);
    }
    res.json({ received: true });
  });

  return r;
}

const codeBody = z.object({ pixCode: z.string().min(20).max(512) }).strict();

/** Banco de teste para pagar o Pix simulado (pode ser desligado com PIX_SANDBOX=off). */
export function sandboxBankRoutes(pix: PixService): Router {
  const r = Router();
  r.post('/read', (req, res) => {
    res.json(pix.read(parse(codeBody, req.body).pixCode));
  });
  r.post('/pay', async (req, res) => {
    const outcome = await pix.pay(parse(codeBody, req.body).pixCode);
    res.status(outcome === 'paid' ? 200 : 409).json({ outcome, message: OUTCOME_MESSAGE[outcome] });
  });
  return r;
}
