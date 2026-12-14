import QRCode from 'qrcode';
import type { Env } from '../config/env.js';
import type { Sql, Tx } from '../db.js';
import { enqueueEmail } from '../email/queue.js';
import { emails, type OrderEmailData } from '../email/templates.js';
import { buildBrCode } from '../payments/br-code.js';
import type { CardGateway } from '../payments/stripe.gateway.js';
import type { UserRow } from '../auth/user.model.js';
import { randomToken } from '../shared/crypto.js';
import { badRequest, conflict, HttpError, notFound, tooMany } from '../shared/http-error.js';
import { parse, uuidParam } from '../shared/validate.js';
import { checkCoupon, computeTotals, type CouponRow } from './pricing.js';
import { checkoutSchema, MAX_QTY, mergeItems, quoteSchema } from './store.schemas.js';

const PIX_MINUTES = 30;
// A sessão da Stripe vence em 31 min; o pedido de cartão vence depois, para nunca expirar algo que a Stripe ainda pode cobrar.
const CARD_MINUTES = 40;
const MAX_PENDING_ORDERS = 3;

interface StockRow {
  product_id: string;
  variant_id: string;
  name: string;
  slug: string;
  size: string;
  price_cents: number;
  active: boolean;
  stock: number;
  club: { primaryColor: string; secondaryColor: string; kitPattern: string; abbreviation: string } | null;
  category: string;
  image: string | null;
}

interface OrderRow {
  id: string;
  number: string;
  user_id: string;
  status: string;
  payment_method: 'pix' | 'card';
  subtotal_cents: number;
  discount_cents: number;
  shipping_cents: number;
  total_cents: number;
  coupon_code: string | null;
  ship_name: string;
  ship_cep: string;
  ship_street: string;
  ship_number: string;
  ship_complement: string;
  ship_district: string;
  ship_city: string;
  ship_state: string;
  payment_ref: string | null;
  pix_code: string | null;
  tracking_code: string | null;
  paid_at: Date | null;
  expires_at: Date | null;
  created_at: Date;
  updated_at: Date;
}

export type PaymentOutcome = 'paid' | 'duplicate' | 'unknown_order' | 'amount_mismatch' | 'not_pending';

async function loadStock(tx: Tx, items: { productId: string; size: string }[], lock: boolean): Promise<StockRow[]> {
  const ids = items.map((i) => i.productId);
  const sizes = items.map((i) => i.size);
  return tx<StockRow[]>`
    select p.id as product_id, v.id as variant_id, p.name, p.slug, v.size, p.price_cents, p.active, v.stock, p.category,
      case when p.image_url is null then null else '/store/products/' || p.slug || '/image?v=' || extract(epoch from p.updated_at)::bigint end as image,
      case when c.id is null then null else json_build_object('primaryColor', c.primary_color, 'secondaryColor', c.secondary_color,
        'kitPattern', c.kit_pattern, 'abbreviation', c.abbreviation) end as club
    from unnest(${ids}::uuid[], ${sizes}::text[]) as want(pid, size)
    join products p on p.id = want.pid
    join product_variants v on v.product_id = p.id and v.size = want.size
    left join clubs c on c.id = p.club_id
    order by v.id
    ${lock ? tx`for update of v` : tx``}
  `;
}

export class OrderService {
  constructor(
    private readonly sql: Sql,
    private readonly env: Env,
    private readonly card?: CardGateway,
  ) {}

  get cardEnabled(): boolean {
    return !!this.card;
  }

  private orderLink(id: string): string {
    return `${this.env.APP_URL}/conta/pedidos/${id}`;
  }

  /** Orçamento do carrinho: preços, estoque, cupom e frete calculados aqui, nunca no navegador. */
  async quote(user: UserRow | null, body: unknown) {
    const input = parse(quoteSchema, body);
    const items = mergeItems(input.items);
    const stock = await loadStock(this.sql, items, false);
    const issues: string[] = [];

    const lines = items.map((item) => {
      const row = stock.find((s) => s.product_id === item.productId && s.size === item.size);
      if (!row || !row.active) {
        issues.push('Um produto do carrinho não está mais à venda.');
        return { ...item, unavailable: true as const };
      }
      const quantity = Math.min(item.quantity, MAX_QTY);
      if (row.stock < quantity) {
        issues.push(row.stock === 0 ? `${row.name} (${row.size}) esgotou.` : `Só restam ${row.stock} de ${row.name} (${row.size}).`);
      }
      return {
        productId: row.product_id,
        size: row.size,
        quantity,
        name: row.name,
        slug: row.slug,
        category: row.category,
        club: row.club,
        image: row.image,
        unitPriceCents: row.price_cents,
        lineTotalCents: row.price_cents * quantity,
        maxQuantity: Math.min(row.stock, MAX_QTY),
        unavailable: false as const,
      };
    });

    const priced = lines.filter((l) => !l.unavailable);
    const base = computeTotals(priced.map((l) => ({ unitPriceCents: l.unitPriceCents!, quantity: l.quantity })));
    let coupon: { code: string; applied: boolean; message: string } | null = null;
    let couponRow: CouponRow | undefined;
    if (input.couponCode) {
      const [row] = await this.sql<CouponRow[]>`select * from coupons where code = ${input.couponCode}`;
      const check = checkCoupon(row, base.subtotalCents);
      let message = check.ok ? row!.description : check.reason;
      let applied = check.ok;
      if (check.ok && user) {
        const [used] = await this.sql`select 1 from coupon_redemptions where coupon_id = ${row!.id} and user_id = ${user.id}`;
        if (used) {
          applied = false;
          message = 'Você já usou este cupom.';
        }
      }
      if (applied) couponRow = row;
      coupon = { code: input.couponCode, applied, message };
    }
    const totals = computeTotals(priced.map((l) => ({ unitPriceCents: l.unitPriceCents!, quantity: l.quantity })), couponRow);
    return { lines, issues, coupon, totals, cardEnabled: this.cardEnabled };
  }

  async create(user: UserRow, body: unknown): Promise<{ order: Awaited<ReturnType<OrderService['view']>>; checkoutUrl?: string }> {
    const input = parse(checkoutSchema, body);
    const items = mergeItems(input.items);
    if (items.some((i) => i.quantity > MAX_QTY)) throw badRequest(`A quantidade máxima é ${MAX_QTY} por item.`);
    if (input.paymentMethod === 'card' && !this.card) throw badRequest('Pagamento com cartão indisponível no momento. Use o Pix.');

    const [{ pending }] = (await this.sql`
      select count(*)::int as pending from orders where user_id = ${user.id} and status = 'pending_payment'
    `) as unknown as [{ pending: number }];
    // Sem isso, alguém poderia "reservar" o estoque inteiro criando pedidos que nunca paga.
    if (pending >= MAX_PENDING_ORDERS) throw tooMany(`Você já tem ${pending} pedidos aguardando pagamento. Pague ou cancele um deles antes.`);

    let orderId: string;
    try {
      orderId = await this.sql.begin(async (tx) => {
        const stock = await loadStock(tx, items, true);
        const lines = items.map((item) => {
          const row = stock.find((s) => s.product_id === item.productId && s.size === item.size);
          if (!row || !row.active) throw conflict('Um produto do carrinho não está mais à venda. Revise o carrinho.');
          if (row.stock < item.quantity) {
            throw conflict(row.stock === 0 ? `${row.name} (${row.size}) esgotou.` : `Só restam ${row.stock} de ${row.name} (${row.size}).`);
          }
          return { ...item, row };
        });

        let coupon: CouponRow | undefined;
        if (input.couponCode) {
          const [row] = await tx<CouponRow[]>`select * from coupons where code = ${input.couponCode} for update`;
          const subtotal = lines.reduce((s, l) => s + l.row.price_cents * l.quantity, 0);
          const check = checkCoupon(row, subtotal);
          if (!check.ok) throw conflict(check.reason);
          coupon = row;
        }
        const totals = computeTotals(lines.map((l) => ({ unitPriceCents: l.row.price_cents, quantity: l.quantity })), coupon);

        const isPix = input.paymentMethod === 'pix';
        const txid = isPix ? randomToken().replace(/[^A-Za-z0-9]/g, '').slice(0, 25) : null;
        const s = input.shipping;
        const [order] = await tx<{ id: string; number: string }[]>`
          insert into orders (user_id, payment_method, subtotal_cents, discount_cents, shipping_cents, total_cents, coupon_id,
            ship_name, ship_cep, ship_street, ship_number, ship_complement, ship_district, ship_city, ship_state,
            payment_ref, pix_code, expires_at)
          values (${user.id}, ${input.paymentMethod}, ${totals.subtotalCents}, ${totals.discountCents}, ${totals.shippingCents},
            ${totals.totalCents}, ${coupon?.id ?? null}, ${s.name}, ${s.cep}, ${s.street}, ${s.number}, ${s.complement},
            ${s.district}, ${s.city}, ${s.state}, ${txid}, ${txid ? buildBrCode(txid, totals.totalCents) : null},
            now() + make_interval(mins => ${isPix ? PIX_MINUTES : CARD_MINUTES}))
          returning id, number
        `;

        for (const l of lines) {
          // Baixa atômica: só desconta se ainda houver estoque (e o CHECK do banco impede negativo).
          const [ok] = await tx`
            update product_variants set stock = stock - ${l.quantity} where id = ${l.row.variant_id} and stock >= ${l.quantity} returning id
          `;
          if (!ok) throw conflict(`${l.row.name} (${l.row.size}) acabou de esgotar.`);
          await tx`
            insert into order_items (order_id, product_id, variant_id, product_name, size, unit_price_cents, quantity)
            values (${order!.id}, ${l.row.product_id}, ${l.row.variant_id}, ${l.row.name}, ${l.row.size}, ${l.row.price_cents}, ${l.quantity})
          `;
        }

        if (coupon) {
          const [used] = await tx`
            update coupons set uses = uses + 1 where id = ${coupon.id} and (max_uses is null or uses < max_uses) returning id
          `;
          if (!used) throw conflict('Este cupom esgotou.');
          // Se a mesma pessoa já usou, a restrição única (coupon_id, user_id) derruba a transação inteira.
          await tx`insert into coupon_redemptions (coupon_id, user_id, order_id) values (${coupon.id}, ${user.id}, ${order!.id})`;
        }

        const mail: OrderEmailData = {
          number: Number(order!.number),
          totalCents: totals.totalCents,
          link: this.orderLink(order!.id),
          items: lines.map((l) => ({ name: l.row.name, size: l.row.size, quantity: l.quantity })),
        };
        await enqueueEmail(tx, user.email, emails.orderReceived(user.name, mail, input.paymentMethod));
        return order!.id;
      });
    } catch (error) {
      if ((error as { code?: string }).code === '23505' && String((error as { constraint_name?: string }).constraint_name).includes('coupon_redemptions_coupon_id_user_id')) {
        throw conflict('Você já usou este cupom.');
      }
      throw error;
    }

    if (input.paymentMethod === 'card') {
      const [o] = await this.sql<{ number: string; total_cents: number }[]>`select number, total_cents from orders where id = ${orderId}`;
      try {
        const checkout = await this.card!.createCheckout({
          orderId,
          orderNumber: Number(o!.number),
          totalCents: o!.total_cents,
          email: user.email,
          appUrl: this.env.APP_URL,
        });
        await this.sql`update orders set payment_ref = ${checkout.sessionId}, updated_at = now() where id = ${orderId}`;
        return { order: await this.view(user, orderId), checkoutUrl: checkout.url };
      } catch (error) {
        console.error('[stripe]', error);
        await this.sql.begin((tx) => this.release(tx, orderId, 'cancelled'));
        throw new HttpError(502, 'Não foi possível abrir o pagamento com cartão. Nada foi cobrado; tente de novo ou use o Pix.');
      }
    }
    return { order: await this.view(user, orderId) };
  }

  /** Devolve estoque e cupom de um pedido que não vai ser pago. */
  async release(tx: Tx, orderId: string, status: 'expired' | 'cancelled', from: string[] = ['pending_payment']): Promise<boolean> {
    const [order] = await tx`
      update orders set status = ${status}, updated_at = now()
      where id = ${orderId} and status = any(${from}::text[]) returning id
    `;
    if (!order) return false;
    await tx`
      update product_variants v set stock = v.stock + i.quantity
      from order_items i where i.order_id = ${orderId} and v.id = i.variant_id
    `;
    const redemptions = await tx<{ coupon_id: string }[]>`delete from coupon_redemptions where order_id = ${orderId} returning coupon_id`;
    for (const r of redemptions) await tx`update coupons set uses = greatest(uses - 1, 0) where id = ${r.coupon_id}`;
    return true;
  }

  /**
   * ÚNICO caminho para um pedido virar "pago". Só é chamado depois de conferir a assinatura
   * do aviso (Pix ou Stripe) ou de perguntar direto à Stripe. Confere valor e idempotência.
   */
  async markPaid(
    provider: 'pix' | 'stripe',
    eventId: string,
    payload: unknown,
    match: { orderId?: string; paymentRef?: string },
    amountCents: number | null,
  ): Promise<PaymentOutcome> {
    return this.sql.begin(async (tx) => {
      const [order] = match.orderId
        ? await tx<(OrderRow & { email: string; name: string })[]>`select o.*, u.email, u.name from orders o join users u on u.id = o.user_id where o.id = ${match.orderId} for update of o`
        : await tx<(OrderRow & { email: string; name: string })[]>`select o.*, u.email, u.name from orders o join users u on u.id = o.user_id where o.payment_ref = ${match.paymentRef ?? ''} for update of o`;

      const [fresh] = await tx`
        insert into payment_events (provider, event_id, order_id, type, payload)
        values (${provider}, ${eventId}, ${order?.id ?? null}, 'payment', ${tx.json(payload as never)})
        on conflict (provider, event_id) do nothing returning id
      `;
      if (!fresh) return 'duplicate';
      if (!order) return 'unknown_order';
      if (amountCents !== order.total_cents) return 'amount_mismatch';
      if (order.status !== 'pending_payment') return 'not_pending';

      await tx`update orders set status = 'paid', paid_at = now(), updated_at = now() where id = ${order.id}`;
      const items = await tx<{ product_name: string; size: string; quantity: number }[]>`select product_name, size, quantity from order_items where order_id = ${order.id}`;
      await enqueueEmail(tx, order.email, emails.orderPaid(order.name, {
        number: Number(order.number),
        totalCents: order.total_cents,
        link: this.orderLink(order.id),
        items: items.map((i) => ({ name: i.product_name, size: i.size, quantity: i.quantity })),
      }));
      return 'paid';
    });
  }

  /** Expira pedidos não pagos a tempo e devolve estoque e cupom. Roda junto com a fila de e-mails. */
  async expireStale(): Promise<number> {
    return this.sql.begin(async (tx) => {
      const rows = await tx<{ id: string }[]>`
        select id from orders where status = 'pending_payment' and expires_at < now()
        order by expires_at limit 50 for update skip locked
      `;
      for (const r of rows) await this.release(tx, r.id, 'expired');
      return rows.length;
    });
  }

  async expireOne(orderId: string): Promise<void> {
    if (!uuidParam.safeParse(orderId).success) return;
    await this.sql.begin((tx) => this.release(tx, orderId, 'expired'));
  }

  async list(user: UserRow) {
    return this.sql`
      select o.id, o.number::int as number, o.status, o.payment_method as "paymentMethod", o.total_cents as "totalCents",
        o.created_at as "createdAt", (select coalesce(sum(quantity), 0)::int from order_items where order_id = o.id) as "itemCount"
      from orders o where o.user_id = ${user.id} order by o.created_at desc limit 100
    `;
  }

  /** Pedido do próprio usuário. De outra pessoa: 404, como se não existisse. */
  async view(user: Pick<UserRow, 'id'> | null, id: string, opts: { admin?: boolean } = {}) {
    if (!uuidParam.safeParse(id).success) throw notFound('Pedido');
    const [o] = await this.sql<OrderRow[]>`
      select o.*, c.code as coupon_code from orders o left join coupons c on c.id = o.coupon_id
      where o.id = ${id} ${opts.admin ? this.sql`` : this.sql`and o.user_id = ${user?.id ?? null}`}
    `;
    if (!o) throw notFound('Pedido');
    const items = await this.sql`
      select i.product_name as name, i.size, i.unit_price_cents as "unitPriceCents", i.quantity, p.slug, p.category,
        case when p.image_url is null then null else '/store/products/' || p.slug || '/image?v=' || extract(epoch from p.updated_at)::bigint end as image,
        case when c.id is null then null else json_build_object('primaryColor', c.primary_color, 'secondaryColor', c.secondary_color,
          'kitPattern', c.kit_pattern, 'abbreviation', c.abbreviation) end as club
      from order_items i left join products p on p.id = i.product_id left join clubs c on c.id = p.club_id
      where i.order_id = ${o.id} order by i.product_name
    `;
    const pixPending = o.payment_method === 'pix' && o.status === 'pending_payment' && o.pix_code;
    return {
      id: o.id,
      number: Number(o.number),
      status: o.status,
      paymentMethod: o.payment_method,
      subtotalCents: o.subtotal_cents,
      discountCents: o.discount_cents,
      shippingCents: o.shipping_cents,
      totalCents: o.total_cents,
      couponCode: o.coupon_code,
      shipping: {
        name: o.ship_name, cep: o.ship_cep, street: o.ship_street, number: o.ship_number, complement: o.ship_complement,
        district: o.ship_district, city: o.ship_city, state: o.ship_state,
      },
      items,
      pix: pixPending ? { code: o.pix_code!, qrDataUrl: await QRCode.toDataURL(o.pix_code!, { margin: 1, width: 320 }) } : null,
      trackingCode: o.tracking_code,
      paidAt: o.paid_at,
      expiresAt: o.expires_at,
      createdAt: o.created_at,
      updatedAt: o.updated_at,
    };
  }

  /**
   * Ao voltar do checkout da Stripe, o servidor pergunta à própria Stripe se pagou.
   * A palavra do navegador (?pagamento=ok) não vale nada.
   */
  async syncCard(user: UserRow, id: string): Promise<void> {
    if (!this.card || !uuidParam.safeParse(id).success) return;
    const [o] = await this.sql<OrderRow[]>`
      select * from orders where id = ${id} and user_id = ${user.id} and payment_method = 'card' and status = 'pending_payment'
    `;
    if (!o?.payment_ref) return;
    const s = await this.card.sessionStatus(o.payment_ref);
    if (s.paid && s.orderId === o.id) await this.markPaid('stripe', `sync:${o.payment_ref}`, { sessionId: o.payment_ref }, { orderId: o.id }, s.amountCents);
    else if (s.expired) await this.sql.begin((tx) => this.release(tx, o.id, 'expired'));
  }

  async cancel(user: UserRow, id: string): Promise<void> {
    if (!uuidParam.safeParse(id).success) throw notFound('Pedido');
    const [own] = await this.sql`select 1 from orders where id = ${id} and user_id = ${user.id}`;
    if (!own) throw notFound('Pedido');
    const ok = await this.sql.begin((tx) => this.release(tx, id, 'cancelled'));
    if (!ok) throw conflict('Só dá para cancelar pedidos que ainda aguardam pagamento.');
  }
}
