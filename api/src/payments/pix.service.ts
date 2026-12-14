import { z } from 'zod';
import type { Env } from '../config/env.js';
import { badRequest } from '../shared/http-error.js';
import { parse } from '../shared/validate.js';
import type { OrderService, PaymentOutcome } from '../store/orders.service.js';
import { parseBrCode, PIX_TEST_KEY } from './br-code.js';
import { signPayload, verifySignature } from './signature.js';
import { randomToken } from '../shared/crypto.js';

const pixEvent = z
  .object({
    id: z.string().min(8).max(80),
    type: z.literal('pix.received'),
    txid: z.string().regex(/^[A-Za-z0-9]{10,35}$/),
    amountCents: z.number().int().positive(),
    paidAt: z.iso.datetime(),
  })
  .strict();

export class PixService {
  constructor(
    private readonly env: Env,
    private readonly orders: OrderService,
  ) {}

  /**
   * Recebe o aviso "Pix recebido" do banco. Sem assinatura válida (HMAC com o segredo
   * que só o banco e o servidor conhecem), nada acontece. É a ÚNICA porta para um Pix virar pago.
   */
  async handleWebhook(rawBody: string, signature: string | undefined): Promise<PaymentOutcome> {
    if (!verifySignature(this.env.PIX_WEBHOOK_SECRET, rawBody, signature)) throw badRequest('Assinatura inválida.');
    let json: unknown;
    try {
      json = JSON.parse(rawBody);
    } catch {
      throw badRequest('JSON inválido.');
    }
    const event = parse(pixEvent, json);
    return this.orders.markPaid('pix', event.id, event, { paymentRef: event.txid }, event.amountCents);
  }

  /** Banco de teste: lê o "copia e cola" como um app de banco leria. */
  read(pixCode: string) {
    try {
      const data = parseBrCode(pixCode);
      if (data.key !== PIX_TEST_KEY) throw new Error();
      return { merchant: 'ARQUIBANCADA TESTE', amountCents: data.amountCents, txid: data.txid };
    } catch {
      throw badRequest('Código Pix inválido ou de outro recebedor.');
    }
  }

  /**
   * Banco de teste: "paga" o código. Ele faz o papel do banco de verdade, que é outra empresa:
   * monta o aviso, assina com o segredo compartilhado e entrega no mesmo webhook que um banco real usaria.
   * O valor pago é o que está DENTRO do código Pix, e o webhook ainda confere com o total do pedido.
   */
  async pay(pixCode: string): Promise<PaymentOutcome> {
    const charge = this.read(pixCode);
    const body = JSON.stringify({
      id: `evt_${randomToken().slice(0, 24)}`,
      type: 'pix.received',
      txid: charge.txid,
      amountCents: charge.amountCents,
      paidAt: new Date().toISOString(),
    });
    return this.handleWebhook(body, signPayload(this.env.PIX_WEBHOOK_SECRET, body));
  }
}
