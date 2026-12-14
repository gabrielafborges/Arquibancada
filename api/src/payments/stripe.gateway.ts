import Stripe from 'stripe';

export interface CardCheckout {
  sessionId: string;
  url: string;
}

export interface CardGateway {
  createCheckout(input: { orderId: string; orderNumber: number; totalCents: number; email: string; appUrl: string }): Promise<CardCheckout>;
  /** Pergunta direto à Stripe (servidor → servidor) se a sessão foi paga. */
  sessionStatus(sessionId: string): Promise<{ paid: boolean; amountCents: number | null; orderId: string | null; expired: boolean }>;
  constructEvent(rawBody: Buffer, signature: string | undefined): Stripe.Event;
}

export class StripeGateway implements CardGateway {
  private readonly stripe: Stripe;

  constructor(
    secretKey: string,
    private readonly webhookSecret: string | undefined,
  ) {
    this.stripe = new Stripe(secretKey);
  }

  async createCheckout({ orderId, orderNumber, totalCents, email, appUrl }: Parameters<CardGateway['createCheckout']>[0]) {
    const session = await this.stripe.checkout.sessions.create(
      {
        mode: 'payment',
        customer_email: email,
        client_reference_id: orderId,
        metadata: { orderId },
        // Um item só com o total calculado no servidor: a Stripe cobra exatamente esse valor.
        line_items: [
          {
            quantity: 1,
            price_data: {
              currency: 'brl',
              unit_amount: totalCents,
              product_data: { name: `Pedido #${orderNumber} · Arquibancada` },
            },
          },
        ],
        success_url: `${appUrl}/conta/pedidos/${orderId}?pagamento=ok`,
        cancel_url: `${appUrl}/conta/pedidos/${orderId}?pagamento=cancelado`,
        expires_at: Math.floor(Date.now() / 1000) + 31 * 60,
      },
      // Idempotência: repetir a chamada não cria duas cobranças para o mesmo pedido.
      { idempotencyKey: `checkout-${orderId}` },
    );
    if (!session.url) throw new Error('A Stripe não devolveu a URL do checkout.');
    return { sessionId: session.id, url: session.url };
  }

  async sessionStatus(sessionId: string) {
    const s = await this.stripe.checkout.sessions.retrieve(sessionId);
    return {
      paid: s.payment_status === 'paid',
      amountCents: s.amount_total,
      orderId: s.metadata?.orderId ?? s.client_reference_id ?? null,
      expired: s.status === 'expired',
    };
  }

  constructEvent(rawBody: Buffer, signature: string | undefined): Stripe.Event {
    if (!this.webhookSecret || !signature) throw new Error('Webhook da Stripe sem assinatura ou sem segredo configurado.');
    return this.stripe.webhooks.constructEvent(rawBody, signature, this.webhookSecret);
  }
}
