import type { Request } from 'express';
import { z } from 'zod';
import type { Sql } from '../db.js';
import { enqueueEmail } from '../email/queue.js';
import { emails } from '../email/templates.js';
import type { Env } from '../config/env.js';
import { badRequest, conflict, notFound } from '../shared/http-error.js';
import { parse, uuidParam } from '../shared/validate.js';
import type { OrderService } from '../store/orders.service.js';
import { SIZES } from '../store/store.schemas.js';
import { audit } from './audit.js';

const slugify = (v: string) =>
  v.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 80);

const cents = (max: number) => z.number().int('Use centavos inteiros.').min(100, 'Mínimo R$ 1,00.').max(max);

const productSchema = z
  .object({
    name: z.string().trim().min(3).max(90),
    slug: z.string().trim().regex(/^[a-z0-9-]{2,80}$/, 'Slug: letras minúsculas, números e hífen.').optional(),
    description: z.string().trim().max(2000).default(''),
    category: z.enum(['camisa', 'treino', 'casual', 'acessorio']),
    clubId: z.uuid().nullable().default(null),
    priceCents: cents(10_000_000),
    compareAtCents: cents(10_000_000).nullable().default(null),
    active: z.boolean().default(true),
    featured: z.boolean().default(false),
    sizes: z
      .array(z.object({ size: z.enum(SIZES), stock: z.number().int().min(0, 'Estoque não pode ser negativo.').max(99_999) }).strict())
      .min(1, 'Cadastre pelo menos um tamanho.')
      .max(6)
      .refine((s) => new Set(s.map((x) => x.size)).size === s.length, 'Tamanho repetido.'),
  })
  .strict()
  .refine((p) => p.compareAtCents === null || p.compareAtCents > p.priceCents, { message: 'O preço "de" precisa ser maior que o preço atual.', path: ['compareAtCents'] });

const couponSchema = z
  .object({
    code: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{3,20}$/, 'Código: 3 a 20 letras ou números.'),
    description: z.string().trim().max(200).default(''),
    kind: z.enum(['percent', 'fixed', 'free_shipping']),
    value: z.number().int().min(0).max(10_000_000).default(0),
    minOrderCents: z.number().int().min(0).max(10_000_000).default(0),
    maxUses: z.number().int().min(1).max(1_000_000).nullable().default(null),
    startsAt: z.iso.datetime({ offset: true }).nullable().default(null),
    expiresAt: z.iso.datetime({ offset: true }).nullable().default(null),
    active: z.boolean().default(true),
  })
  .strict()
  .refine((c) => c.kind !== 'percent' || (c.value >= 1 && c.value <= 90), { message: 'Porcentagem entre 1 e 90.', path: ['value'] })
  .refine((c) => c.kind !== 'fixed' || c.value >= 100, { message: 'Desconto fixo mínimo de R$ 1,00.', path: ['value'] })
  .refine((c) => !c.startsAt || !c.expiresAt || c.startsAt < c.expiresAt, { message: 'O fim precisa ser depois do início.', path: ['expiresAt'] });

/** Transições permitidas no fluxo do pedido. "Pago" só vem do webhook; o admin nunca marca como pago. */
export const ORDER_TRANSITIONS: Record<string, string[]> = {
  pending_payment: ['cancelled'],
  paid: ['preparing', 'cancelled'],
  preparing: ['shipped', 'cancelled'],
  shipped: ['delivered'],
  delivered: [],
  cancelled: [],
  expired: [],
};

const statusSchema = z
  .object({
    status: z.enum(['preparing', 'shipped', 'delivered', 'cancelled']),
    trackingCode: z.string().trim().regex(/^[A-Z0-9]{8,20}$/, 'Código de rastreio inválido.').optional(),
  })
  .strict();

const id = (value: string, what: string) => {
  if (!uuidParam.safeParse(value).success) throw notFound(what);
  return value;
};

const mapUnique = (error: unknown, message: string): never => {
  if ((error as { code?: string }).code === '23505') throw conflict(message);
  throw error;
};

export class AdminStoreService {
  constructor(
    private readonly sql: Sql,
    private readonly env: Env,
    private readonly orders: OrderService,
  ) {}

  // ---------------- Produtos ----------------
  async listProducts(query: { busca?: unknown }) {
    const busca = typeof query.busca === 'string' ? query.busca.trim().slice(0, 60) : '';
    return this.sql`
      select p.id, p.slug, p.name, p.description, p.category, p.club_id as "clubId", c.short_name as "clubName",
        p.price_cents as "priceCents", p.compare_at_cents as "compareAtCents", p.active, p.featured, p.updated_at as "updatedAt",
        p.origin, p.source_url as "sourceUrl",
        case when p.image_url is null then null else '/store/products/' || p.slug || '/image?v=' || extract(epoch from p.updated_at)::bigint end as image,
        coalesce((select json_agg(json_build_object('size', v.size, 'stock', v.stock)
          order by array_position(array['P','M','G','GG','XG','U'], v.size)) from product_variants v where v.product_id = p.id), '[]') as sizes,
        (select coalesce(sum(stock), 0)::int from product_variants v where v.product_id = p.id) as "totalStock"
      from products p left join clubs c on c.id = p.club_id
      ${busca ? this.sql`where p.name ilike ${'%' + busca.replace(/[\\%_]/g, (x) => '\\' + x) + '%'}` : this.sql``}
      order by p.updated_at desc
    `;
  }

  async saveProduct(req: Request, productId: string | null, body: unknown) {
    const input = parse(productSchema, body);
    const slug = input.slug ?? slugify(input.name);
    return this.sql
      .begin(async (tx) => {
        let pid = productId;
        if (pid) {
          const [row] = await tx`
            update products set name = ${input.name}, slug = ${slug}, description = ${input.description}, category = ${input.category},
              club_id = ${input.clubId}, price_cents = ${input.priceCents}, compare_at_cents = ${input.compareAtCents},
              active = ${input.active}, featured = ${input.featured}, updated_at = now()
            where id = ${id(pid, 'Produto')} returning id
          `;
          if (!row) throw notFound('Produto');
          // Tamanhos que saíram da lista são removidos; os demais têm o estoque atualizado.
          await tx`delete from product_variants where product_id = ${pid} and size <> all(${input.sizes.map((s) => s.size)}::text[])`;
        } else {
          const [row] = await tx<{ id: string }[]>`
            insert into products (name, slug, description, category, club_id, price_cents, compare_at_cents, active, featured)
            values (${input.name}, ${slug}, ${input.description}, ${input.category}, ${input.clubId}, ${input.priceCents},
              ${input.compareAtCents}, ${input.active}, ${input.featured})
            returning id
          `;
          pid = row!.id;
        }
        for (const s of input.sizes) {
          await tx`
            insert into product_variants (product_id, size, stock) values (${pid}, ${s.size}, ${s.stock})
            on conflict (product_id, size) do update set stock = excluded.stock
          `;
        }
        await audit(tx, req, productId ? 'product.update' : 'product.create', pid, { name: input.name, priceCents: input.priceCents });
        return { id: pid, slug };
      })
      .catch((e) => mapUnique(e, 'Já existe um produto com esse slug.'));
  }

  async deleteProduct(req: Request, productId: string) {
    return this.sql.begin(async (tx) => {
      const [sold] = await tx`select 1 from order_items where product_id = ${id(productId, 'Produto')} limit 1`;
      if (sold) {
        // Produto com vendas fica no histórico: só sai da loja.
        const [row] = await tx`update products set active = false, updated_at = now() where id = ${productId} returning id`;
        if (!row) throw notFound('Produto');
        await audit(tx, req, 'product.archive', productId);
        return { archived: true };
      }
      const [row] = await tx`delete from products where id = ${productId} returning id`;
      if (!row) throw notFound('Produto');
      await audit(tx, req, 'product.delete', productId);
      return { archived: false };
    });
  }

  // ---------------- Cupons ----------------
  async listCoupons() {
    return this.sql`
      select id, code, description, kind, value, min_order_cents as "minOrderCents", max_uses as "maxUses", uses,
        starts_at as "startsAt", expires_at as "expiresAt", active, created_at as "createdAt"
      from coupons order by created_at desc
    `;
  }

  async saveCoupon(req: Request, couponId: string | null, body: unknown) {
    const c = parse(couponSchema, body);
    return this.sql
      .begin(async (tx) => {
        const [row] = couponId
          ? await tx<{ id: string }[]>`
              update coupons set code = ${c.code}, description = ${c.description}, kind = ${c.kind}, value = ${c.value},
                min_order_cents = ${c.minOrderCents}, max_uses = ${c.maxUses}, starts_at = ${c.startsAt}, expires_at = ${c.expiresAt},
                active = ${c.active}
              where id = ${id(couponId, 'Cupom')} returning id`
          : await tx<{ id: string }[]>`
              insert into coupons (code, description, kind, value, min_order_cents, max_uses, starts_at, expires_at, active)
              values (${c.code}, ${c.description}, ${c.kind}, ${c.value}, ${c.minOrderCents}, ${c.maxUses}, ${c.startsAt}, ${c.expiresAt}, ${c.active})
              returning id`;
        if (!row) throw notFound('Cupom');
        await audit(tx, req, couponId ? 'coupon.update' : 'coupon.create', row.id, { code: c.code });
        return { id: row.id };
      })
      .catch((e) => {
        if ((e as { code?: string }).code === '23514') throw badRequest('O limite de usos não pode ser menor que os usos que o cupom já teve.');
        return mapUnique(e, 'Já existe um cupom com esse código.');
      });
  }

  async deleteCoupon(req: Request, couponId: string) {
    return this.sql.begin(async (tx) => {
      const [used] = await tx`select 1 from coupon_redemptions where coupon_id = ${id(couponId, 'Cupom')} limit 1`;
      const [usedInOrder] = await tx`select 1 from orders where coupon_id = ${couponId} limit 1`;
      if (used || usedInOrder) {
        const [row] = await tx`update coupons set active = false where id = ${couponId} returning id`;
        if (!row) throw notFound('Cupom');
        await audit(tx, req, 'coupon.archive', couponId);
        return { archived: true };
      }
      const [row] = await tx`delete from coupons where id = ${couponId} returning id`;
      if (!row) throw notFound('Cupom');
      await audit(tx, req, 'coupon.delete', couponId);
      return { archived: false };
    });
  }

  // ---------------- Pedidos ----------------
  async listOrders(query: { status?: unknown }) {
    const status = typeof query.status === 'string' && Object.hasOwn(ORDER_TRANSITIONS, query.status) ? query.status : null;
    return this.sql`
      select o.id, o.number::int as number, o.status, o.payment_method as "paymentMethod", o.total_cents as "totalCents",
        o.created_at as "createdAt", o.paid_at as "paidAt", o.tracking_code as "trackingCode", u.name as "customerName", u.email as "customerEmail",
        (select coalesce(sum(quantity), 0)::int from order_items where order_id = o.id) as "itemCount"
      from orders o join users u on u.id = o.user_id
      ${status ? this.sql`where o.status = ${status}` : this.sql``}
      order by o.created_at desc limit 300
    `;
  }

  async order(orderId: string) {
    const view = await this.orders.view(null, orderId, { admin: true });
    const [customer] = await this.sql`select u.name, u.email from orders o join users u on u.id = o.user_id where o.id = ${orderId}`;
    return { ...view, customer, nextStatuses: ORDER_TRANSITIONS[view.status] ?? [] };
  }

  async updateOrderStatus(req: Request, orderId: string, body: unknown) {
    const input = parse(statusSchema, body);
    id(orderId, 'Pedido');
    if (input.status === 'shipped' && !input.trackingCode) throw badRequest('Informe o código de rastreio para marcar como enviado.');
    await this.sql.begin(async (tx) => {
      const [o] = await tx<{ status: string; number: string; total_cents: number; email: string; name: string }[]>`
        select o.status, o.number, o.total_cents, u.email, u.name from orders o join users u on u.id = o.user_id
        where o.id = ${orderId} for update of o
      `;
      if (!o) throw notFound('Pedido');
      if (!(ORDER_TRANSITIONS[o.status] ?? []).includes(input.status)) {
        throw conflict(`Não dá para mudar de "${o.status}" para "${input.status}".`);
      }
      if (input.status === 'cancelled') {
        await this.orders.release(tx, orderId, 'cancelled', [o.status]);
      } else {
        await tx`
          update orders set status = ${input.status}, updated_at = now(),
            tracking_code = coalesce(${input.trackingCode ?? null}, tracking_code)
          where id = ${orderId}
        `;
      }
      await audit(tx, req, 'order.status', orderId, { from: o.status, to: input.status });
      await enqueueEmail(tx, o.email, emails.orderStatus(o.name, { number: Number(o.number), totalCents: o.total_cents, link: `${this.env.APP_URL}/conta/pedidos/${orderId}`, items: [] }, input.status, input.trackingCode));
    });
    return this.order(orderId);
  }

  // ---------------- Usuários ----------------
  async listUsers(query: { busca?: unknown }) {
    const busca = typeof query.busca === 'string' ? query.busca.trim().slice(0, 60) : '';
    const like = '%' + busca.replace(/[\\%_]/g, (x) => '\\' + x) + '%';
    return this.sql`
      select u.id, u.name, u.email, u.role, u.email_verified_at is not null as "emailVerified", u.blocked_at as "blockedAt",
        u.created_at as "createdAt", (select count(*)::int from orders o where o.user_id = u.id) as "orderCount"
      from users u
      ${busca ? this.sql`where u.name ilike ${like} or u.email ilike ${like}` : this.sql``}
      order by u.created_at desc limit 300
    `;
  }

  /** Bloqueia ou desbloqueia. Não existe rota para promover alguém a admin. */
  async setBlocked(req: Request, userId: string, body: unknown) {
    const { blocked } = parse(z.object({ blocked: z.boolean() }).strict(), body);
    id(userId, 'Usuário');
    if (userId === req.auth!.user.id) throw badRequest('Você não pode bloquear a própria conta.');
    await this.sql.begin(async (tx) => {
      const [u] = await tx<{ role: string }[]>`select role from users where id = ${userId}`;
      if (!u) throw notFound('Usuário');
      if (u.role === 'admin') throw badRequest('Administradores não podem ser bloqueados pelo painel.');
      await tx`update users set blocked_at = ${blocked ? tx`now()` : null}, updated_at = now() where id = ${userId}`;
      if (blocked) await tx`delete from sessions where user_id = ${userId}`;
      await audit(tx, req, blocked ? 'user.block' : 'user.unblock', userId);
    });
  }

  async auditLog() {
    return this.sql`
      select a.id::int as id, a.action, a.target, a.details, a.created_at as "createdAt", u.name as "actorName"
      from audit_log a left join users u on u.id = a.actor_id order by a.id desc limit 200
    `;
  }
}
