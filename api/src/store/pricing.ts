/**
 * Toda conta de dinheiro da loja mora aqui, em centavos inteiros, usando só
 * preços lidos do banco. O navegador nunca manda preço: só produto, tamanho e quantidade.
 */

export const FREE_SHIPPING_FROM_CENTS = 29_900;
export const SHIPPING_CENTS = 2_490;

export interface CouponRow {
  id: string;
  code: string;
  description: string;
  kind: 'percent' | 'fixed' | 'free_shipping';
  value: number;
  min_order_cents: number;
  max_uses: number | null;
  uses: number;
  starts_at: Date | null;
  expires_at: Date | null;
  active: boolean;
}

export interface PricedLine {
  unitPriceCents: number;
  quantity: number;
}

export interface Totals {
  subtotalCents: number;
  discountCents: number;
  shippingCents: number;
  totalCents: number;
}

export type CouponCheck = { ok: true } | { ok: false; reason: string };

export function checkCoupon(coupon: CouponRow | undefined, subtotalCents: number, now = new Date()): CouponCheck {
  if (!coupon || !coupon.active) return { ok: false, reason: 'Cupom inválido.' };
  if (coupon.starts_at && coupon.starts_at > now) return { ok: false, reason: 'Este cupom ainda não começou a valer.' };
  if (coupon.expires_at && coupon.expires_at <= now) return { ok: false, reason: 'Este cupom expirou.' };
  if (coupon.max_uses !== null && coupon.uses >= coupon.max_uses) return { ok: false, reason: 'Este cupom esgotou.' };
  if (subtotalCents < coupon.min_order_cents) {
    const min = (coupon.min_order_cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
    return { ok: false, reason: `Este cupom vale para compras a partir de ${min}.` };
  }
  return { ok: true };
}

export function computeTotals(lines: PricedLine[], coupon?: CouponRow): Totals {
  const subtotalCents = lines.reduce((sum, l) => sum + l.unitPriceCents * l.quantity, 0);
  let shippingCents = subtotalCents >= FREE_SHIPPING_FROM_CENTS ? 0 : SHIPPING_CENTS;
  let discountCents = 0;
  if (coupon) {
    if (coupon.kind === 'percent') discountCents = Math.floor((subtotalCents * coupon.value) / 100);
    if (coupon.kind === 'fixed') discountCents = coupon.value;
    if (coupon.kind === 'free_shipping') shippingCents = 0;
  }
  // O desconto nunca passa do subtotal: o total mínimo é o frete (ou R$ 1,00 se o frete for grátis).
  discountCents = Math.min(discountCents, subtotalCents - (shippingCents > 0 ? 0 : 100));
  discountCents = Math.max(discountCents, 0);
  return { subtotalCents, discountCents, shippingCents, totalCents: subtotalCents - discountCents + shippingCents };
}
