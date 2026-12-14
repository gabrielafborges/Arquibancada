import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { buildBrCode } from '../src/payments/br-code.js';
import { signPayload } from '../src/payments/signature.js';
import { adminBrowser, app, customerBrowser, env, orders, resetDb, SHIPPING, sql } from './helpers.js';

const PRICE = 15_000; // R$ 150,00
let productId = '';

async function setStock(size: string, stock: number) {
  await sql`update product_variants set stock = ${stock} where product_id = ${productId} and size = ${size}`;
}
const stockOf = async (size: string) =>
  (await sql<{ stock: number }[]>`select stock from product_variants where product_id = ${productId} and size = ${size}`)[0]!.stock;

const item = (quantity: unknown = 1, size = 'M') => ({ productId, size, quantity });
const checkout = (extra: object = {}) => ({ items: [item()], paymentMethod: 'pix', shipping: SHIPPING, ...extra });

beforeAll(async () => {
  await sql`delete from products where slug = 'produto-de-teste-automatizado'`;
  const [p] = await sql<{ id: string }[]>`
    insert into products (slug, name, category, price_cents) values ('produto-de-teste-automatizado', 'Produto de Teste', 'casual', ${PRICE})
    returning id`;
  productId = p!.id;
  await sql`insert into product_variants (product_id, size, stock) values (${productId}, 'M', 50), (${productId}, 'G', 50)`;
  await sql`insert into coupons (code, kind, value, description) values ('TESTEUNICO', 'percent', 10, 'teste') on conflict (code) do nothing`;
});

beforeEach(async () => {
  await resetDb();
  await setStock('M', 50);
  await setStock('G', 50);
  await sql`update coupons set uses = 0 where code = 'TESTEUNICO'`;
});

afterAll(async () => {
  await resetDb();
  await sql`delete from products where id = ${productId}`;
  await sql`delete from coupons where code = 'TESTEUNICO'`;
  await sql.end();
});

describe('preço e quantidade', () => {
  it('o total é calculado com o preço do banco (frete incluso abaixo de R$ 299)', async () => {
    const { b } = await customerBrowser();
    const res = await b.post('/api/store/orders', checkout({ items: [item(1)] }));
    expect(res.status).toBe(201);
    expect(res.body.order).toMatchObject({ subtotalCents: PRICE, shippingCents: 2490, totalCents: PRICE + 2490, status: 'pending_payment' });
  });

  it('ATAQUE: mandar preço no carrinho é recusado', async () => {
    const { b } = await customerBrowser();
    const res = await b.post('/api/store/orders', checkout({ items: [{ ...item(1), priceCents: 1 }] }));
    expect(res.status).toBe(400);
    const quote = await b.post('/api/store/quote', { items: [{ ...item(1), unitPriceCents: 1 }] });
    expect(quote.status).toBe(400);
  });

  it('ATAQUE: mandar total ou desconto no checkout é recusado', async () => {
    const { b } = await customerBrowser();
    expect((await b.post('/api/store/orders', checkout({ totalCents: 100 }))).status).toBe(400);
    expect((await b.post('/api/store/orders', checkout({ discountCents: PRICE }))).status).toBe(400);
  });

  it.each([-1, 0, 1.5, 11, 999, '2', null])('ATAQUE: quantidade %s é recusada', async (qty) => {
    const { b } = await customerBrowser();
    const res = await b.post('/api/store/orders', checkout({ items: [item(qty)] }));
    expect(res.status).toBe(400);
    expect(await stockOf('M')).toBe(50);
  });

  it('ATAQUE: dividir em linhas repetidas para passar do limite (6 + 6) é recusado', async () => {
    const { b } = await customerBrowser();
    const res = await b.post('/api/store/orders', checkout({ items: [item(6), item(6)] }));
    expect(res.status).toBe(400);
  });

  it('não vende mais do que o estoque', async () => {
    await setStock('M', 2);
    const { b } = await customerBrowser();
    const res = await b.post('/api/store/orders', checkout({ items: [item(3)] }));
    expect(res.status).toBe(409);
    expect(await stockOf('M')).toBe(2);
  });

  it('ATAQUE: duas compras simultâneas da última unidade — só uma passa e o estoque não fica negativo', async () => {
    await setStock('M', 1);
    const [one, two] = await Promise.all([customerBrowser(), customerBrowser()]);
    const results = await Promise.all([one.b.post('/api/store/orders', checkout()), two.b.post('/api/store/orders', checkout())]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
    expect(await stockOf('M')).toBe(0);
  });

  it('ATAQUE: não dá para reservar o estoque com pedidos infinitos sem pagar', async () => {
    const { b } = await customerBrowser();
    for (let i = 0; i < 3; i++) expect((await b.post('/api/store/orders', checkout())).status).toBe(201);
    expect((await b.post('/api/store/orders', checkout())).status).toBe(429);
  });

  it('comprar exige login', async () => {
    const res = await request(app).post('/api/store/orders').send(checkout());
    expect([401, 403]).toContain(res.status);
  });
});

describe('cupom', () => {
  it('aplica o desconto calculado no servidor', async () => {
    const { b } = await customerBrowser();
    const res = await b.post('/api/store/orders', checkout({ couponCode: 'testeunico' }));
    expect(res.status).toBe(201);
    expect(res.body.order.discountCents).toBe(PRICE / 10);
  });

  it('ATAQUE: o mesmo cupom duas vezes pela mesma pessoa — a segunda é recusada', async () => {
    const { b } = await customerBrowser();
    expect((await b.post('/api/store/orders', checkout({ couponCode: 'TESTEUNICO' }))).status).toBe(201);
    const second = await b.post('/api/store/orders', checkout({ couponCode: 'TESTEUNICO' }));
    expect(second.status).toBe(409);
    expect(second.body.error).toMatch(/já usou/);
    const quote = await b.post('/api/store/quote', { items: [item()], couponCode: 'TESTEUNICO' });
    expect(quote.body.coupon).toMatchObject({ applied: false, message: 'Você já usou este cupom.' });
  });

  it('ATAQUE: o mesmo cupom em 3 checkouts simultâneos — só um passa', async () => {
    const { b } = await customerBrowser();
    const results = await Promise.all(Array.from({ length: 3 }, () => b.post('/api/store/orders', checkout({ couponCode: 'TESTEUNICO' }))));
    expect(results.filter((r) => r.status === 201)).toHaveLength(1);
    const [{ uses }] = (await sql`select uses from coupons where code = 'TESTEUNICO'`) as unknown as [{ uses: number }];
    expect(uses).toBe(1);
  });

  it('cupom vencido e valor mínimo são conferidos no servidor', async () => {
    const { b } = await customerBrowser();
    expect((await b.post('/api/store/orders', checkout({ couponCode: 'VENCIDO' }))).status).toBe(409);
    const min = await b.post('/api/store/orders', checkout({ couponCode: 'ARQUI50' }));
    expect(min.status).toBe(409);
    expect(min.body.error).toMatch(/a partir de/);
  });

  it('pedido cancelado devolve o estoque e libera o cupom', async () => {
    const { b } = await customerBrowser();
    const res = await b.post('/api/store/orders', checkout({ items: [item(2)], couponCode: 'TESTEUNICO' }));
    expect(await stockOf('M')).toBe(48);
    expect((await b.post(`/api/store/orders/${res.body.order.id}/cancel`)).status).toBe(200);
    expect(await stockOf('M')).toBe(50);
    expect((await b.post('/api/store/orders', checkout({ couponCode: 'TESTEUNICO' }))).status).toBe(201);
  });

  it('pedido expirado devolve estoque e cupom', async () => {
    const { b } = await customerBrowser();
    const res = await b.post('/api/store/orders', checkout({ items: [item(3)], couponCode: 'TESTEUNICO' }));
    await sql`update orders set expires_at = now() - interval '1 second' where id = ${res.body.order.id}`;
    await orders.expireStale();
    expect((await b.get(`/api/store/orders/${res.body.order.id}`)).body.status).toBe('expired');
    expect(await stockOf('M')).toBe(50);
  });
});

describe('Pix', () => {
  async function pixOrder() {
    const { b } = await customerBrowser();
    const res = await b.post('/api/store/orders', checkout());
    const [o] = await sql<{ payment_ref: string; total_cents: number }[]>`select payment_ref, total_cents from orders where id = ${res.body.order.id}`;
    return { b, id: res.body.order.id as string, txid: o!.payment_ref, total: o!.total_cents, code: res.body.order.pix.code as string };
  }
  const event = (txid: string, amountCents: number, id = `evt_${Math.random().toString(36).slice(2, 12)}`) =>
    JSON.stringify({ id, type: 'pix.received', txid, amountCents, paidAt: new Date().toISOString() });
  const webhook = (body: string, signature?: string) => {
    const req = request(app).post('/api/webhooks/pix').set('Content-Type', 'application/json');
    return (signature ? req.set('X-Pix-Signature', signature) : req).send(body);
  };
  const statusOf = async (id: string) => (await sql<{ status: string }[]>`select status from orders where id = ${id}`)[0]!.status;

  it('o pedido Pix traz o "copia e cola" e o QR code', async () => {
    const { b, id } = await pixOrder();
    const view = (await b.get(`/api/store/orders/${id}`)).body;
    expect(view.pix.code).toMatch(/^000201/);
    expect(view.pix.qrDataUrl).toMatch(/^data:image\/png;base64,/);
  });

  it('ATAQUE: webhook sem assinatura não paga', async () => {
    const { id, txid, total } = await pixOrder();
    expect((await webhook(event(txid, total))).status).toBe(400);
    expect(await statusOf(id)).toBe('pending_payment');
  });

  it('ATAQUE: webhook assinado com outro segredo não paga', async () => {
    const { id, txid, total } = await pixOrder();
    const body = event(txid, total);
    expect((await webhook(body, signPayload('segredo-que-o-atacante-inventou', body))).status).toBe(400);
    expect(await statusOf(id)).toBe('pending_payment');
  });

  it('ATAQUE: corpo alterado depois de assinado não paga', async () => {
    const { id, txid, total } = await pixOrder();
    const signature = signPayload(env.PIX_WEBHOOK_SECRET, event(txid, 1));
    expect((await webhook(event(txid, total), signature)).status).toBe(400);
    expect(await statusOf(id)).toBe('pending_payment');
  });

  it('ATAQUE: aviso antigo reaproveitado (replay de mais de 5 min) não paga', async () => {
    const { id, txid, total } = await pixOrder();
    const body = event(txid, total);
    const old = signPayload(env.PIX_WEBHOOK_SECRET, body, Date.now() - 10 * 60_000);
    expect((await webhook(body, old)).status).toBe(400);
    expect(await statusOf(id)).toBe('pending_payment');
  });

  it('ATAQUE: pagar R$ 0,01 com aviso válido não libera o pedido', async () => {
    const { id, txid } = await pixOrder();
    const body = event(txid, 1);
    const res = await webhook(body, signPayload(env.PIX_WEBHOOK_SECRET, body));
    expect(res.body.outcome).toBe('amount_mismatch');
    expect(await statusOf(id)).toBe('pending_payment');
  });

  it('aviso válido paga uma vez só (o mesmo evento repetido é ignorado)', async () => {
    const { id, txid, total } = await pixOrder();
    const body = event(txid, total, `evt_repetido_${Date.now()}`);
    expect((await webhook(body, signPayload(env.PIX_WEBHOOK_SECRET, body))).body.outcome).toBe('paid');
    expect(await statusOf(id)).toBe('paid');
    expect((await webhook(body, signPayload(env.PIX_WEBHOOK_SECRET, body))).body.outcome).toBe('duplicate');
  });

  it('banco de teste: paga pelo código e o pedido vira pago', async () => {
    const { b, id, code } = await pixOrder();
    const res = await b.post('/api/sandbox-bank/pay', { pixCode: code });
    expect(res.body.outcome).toBe('paid');
    expect((await b.get(`/api/store/orders/${id}`)).body.status).toBe('paid');
  });

  it('ATAQUE: código Pix com valor adulterado é recusado pelo banco (CRC)', async () => {
    const { b, code } = await pixOrder();
    const tampered = code.replace(/5406\d{3}\.\d{2}/, '54040.01');
    expect((await b.post('/api/sandbox-bank/read', { pixCode: tampered })).status).toBe(400);
  });

  it('ATAQUE: código Pix novo com valor menor (CRC certo) não paga o pedido', async () => {
    const { b, id, txid } = await pixOrder();
    const res = await b.post('/api/sandbox-bank/pay', { pixCode: buildBrCode(txid, 1) });
    expect(res.body.outcome).toBe('amount_mismatch');
    expect(await statusOf(id)).toBe('pending_payment');
  });

  it('ATAQUE: não existe rota para o cliente marcar como pago', async () => {
    const { b, id } = await pixOrder();
    for (const res of [
      await b.patch(`/api/store/orders/${id}`, { status: 'paid' }),
      await b.put(`/api/store/orders/${id}`, { status: 'paid' }),
      await b.post(`/api/store/orders/${id}/pay`, {}),
    ]) expect(res.status).toBe(404);
    expect(await statusOf(id)).toBe('pending_payment');
  });

  it('pedido expirado não é pago depois', async () => {
    const { id, txid, total } = await pixOrder();
    await sql`update orders set expires_at = now() - interval '1 second' where id = ${id}`;
    await orders.expireStale();
    const body = event(txid, total);
    expect((await webhook(body, signPayload(env.PIX_WEBHOOK_SECRET, body))).body.outcome).toBe('not_pending');
  });
});

describe('IDOR: pedido de outra pessoa', () => {
  it('ATAQUE: usuário B não vê nem cancela o pedido do A (404, como se não existisse)', async () => {
    const a = await customerBrowser();
    const res = await a.b.post('/api/store/orders', checkout());
    const id = res.body.order.id;
    const b = await customerBrowser();
    expect((await b.b.get(`/api/store/orders/${id}`)).status).toBe(404);
    expect((await b.b.post(`/api/store/orders/${id}/cancel`)).status).toBe(404);
    expect((await b.b.get(`/api/store/orders/00000000-0000-0000-0000-000000000000`)).status).toBe(404);
    expect((await b.b.get(`/api/store/orders/1001`)).status).toBe(404);
    expect((await b.b.get('/api/store/orders')).body).toEqual([]);
  });
});

describe('admin da loja', () => {
  it('ATAQUE: cliente não acessa nenhuma rota de admin', async () => {
    const { b } = await customerBrowser();
    expect((await b.get('/api/admin/products')).status).toBe(403);
    expect((await b.post('/api/admin/products', {})).status).toBe(403);
    expect((await b.get('/api/admin/users')).status).toBe(403);
  });

  it('cria, edita e arquiva produto, com auditoria', async () => {
    const { admin, b } = await adminBrowser();
    const body = { name: 'Produto Admin Teste', category: 'casual', priceCents: 9990, sizes: [{ size: 'M', stock: 5 }] };
    const created = await b.post('/api/admin/products', body);
    expect(created.status).toBe(201);
    const pid = created.body.id;
    expect((await b.put(`/api/admin/products/${pid}`, { ...body, priceCents: 8990 })).status).toBe(200);
    expect((await b.delete(`/api/admin/products/${pid}`)).body).toEqual({ archived: false });
    const log = await sql`select action from audit_log where actor_id = ${admin.id} order by id`;
    expect(log.map((l) => l.action)).toEqual(['admin.login', 'product.create', 'product.update', 'product.delete']);
  });

  it('ATAQUE: estoque negativo ou preço quebrado pelo admin são recusados', async () => {
    const { b } = await adminBrowser();
    const base = { name: 'Produto Ruim', category: 'casual', priceCents: 9990, sizes: [{ size: 'M', stock: 1 }] };
    expect((await b.post('/api/admin/products', { ...base, sizes: [{ size: 'M', stock: -5 }] })).status).toBe(400);
    expect((await b.post('/api/admin/products', { ...base, priceCents: -100 })).status).toBe(400);
    expect((await b.post('/api/admin/products', { ...base, priceCents: 10.5 })).status).toBe(400);
  });

  it('ATAQUE: nem o admin marca pedido como pago; transições inválidas são recusadas', async () => {
    const { b: customer } = await customerBrowser();
    const id = (await customer.post('/api/store/orders', checkout())).body.order.id;
    const { b } = await adminBrowser();
    expect((await b.patch(`/api/admin/orders/${id}/status`, { status: 'paid' })).status).toBe(400);
    expect((await b.patch(`/api/admin/orders/${id}/status`, { status: 'shipped', trackingCode: 'BR123456789' })).status).toBe(409);
  });

  it('fluxo do pedido pago: separando → enviado (com rastreio) → entregue', async () => {
    const { b: customer } = await customerBrowser();
    const { id, pix } = (await customer.post('/api/store/orders', checkout())).body.order;
    await customer.post('/api/sandbox-bank/pay', { pixCode: pix.code });
    const { b } = await adminBrowser();
    expect((await b.patch(`/api/admin/orders/${id}/status`, { status: 'preparing' })).body.status).toBe('preparing');
    expect((await b.patch(`/api/admin/orders/${id}/status`, { status: 'shipped' })).status).toBe(400);
    expect((await b.patch(`/api/admin/orders/${id}/status`, { status: 'shipped', trackingCode: 'BR123456789' })).body.status).toBe('shipped');
    expect((await b.patch(`/api/admin/orders/${id}/status`, { status: 'delivered' })).body.status).toBe('delivered');
  });

  it('ATAQUE: não existe rota para promover usuário a admin; bloquear derruba a sessão', async () => {
    const { user, b: victim } = await customerBrowser();
    const { b } = await adminBrowser();
    expect((await b.patch(`/api/admin/users/${user.id}`, { role: 'admin' })).status).toBe(404);
    expect((await b.patch(`/api/admin/users/${user.id}/blocked`, { blocked: true, role: 'admin' })).status).toBe(400);
    expect((await b.patch(`/api/admin/users/${user.id}/blocked`, { blocked: true })).status).toBe(204);
    expect((await victim.get('/api/auth/me')).body.user).toBeNull();
    const [row] = await sql`select role from users where id = ${user.id}`;
    expect(row!.role).toBe('customer');
  });
});
