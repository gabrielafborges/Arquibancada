import { z } from 'zod';

export const SIZES = ['P', 'M', 'G', 'GG', 'XG', 'U'] as const;
export const MAX_QTY = 10;

/**
 * Item do carrinho: SÓ produto, tamanho e quantidade. Qualquer campo a mais
 * (price, total, discount...) é recusado pelo .strict().
 * Quantidade: inteiro de 1 a 10 — nada de -1, 0, 1,5 ou 999.
 */
export const cartItem = z
  .object({
    productId: z.uuid({ message: 'Produto inválido.' }),
    size: z.enum(SIZES, { message: 'Tamanho inválido.' }),
    quantity: z
      .number({ message: 'Quantidade inválida.' })
      .int('A quantidade precisa ser um número inteiro.')
      .min(1, 'A quantidade mínima é 1.')
      .max(MAX_QTY, `A quantidade máxima é ${MAX_QTY} por item.`),
  })
  .strict();

export const couponCode = z
  .string()
  .trim()
  .max(20)
  .regex(/^[A-Za-z0-9]*$/, 'Cupom inválido.')
  .transform((v) => v.toUpperCase() || undefined)
  .optional();

export const quoteSchema = z
  .object({
    items: z.array(cartItem).min(1, 'O carrinho está vazio.').max(20, 'Carrinho grande demais.'),
    couponCode,
  })
  .strict();

const text = (max: number, label: string) => z.string().trim().min(1, `Preencha ${label}.`).max(max);

export const shippingSchema = z
  .object({
    name: text(80, 'o nome de quem recebe'),
    cep: z.string().regex(/^\d{5}-?\d{3}$/, 'CEP inválido.').transform((v) => v.replace('-', '')),
    street: text(120, 'a rua'),
    number: text(10, 'o número'),
    complement: z.string().trim().max(60).default(''),
    district: text(60, 'o bairro'),
    city: text(60, 'a cidade'),
    state: z.string().trim().toUpperCase().regex(/^[A-Z]{2}$/, 'UF inválida.'),
  })
  .strict();

export const checkoutSchema = z
  .object({
    items: quoteSchema.shape.items,
    couponCode,
    paymentMethod: z.enum(['pix', 'card'], { message: 'Escolha Pix ou cartão.' }),
    shipping: shippingSchema,
  })
  .strict();

/** Junta linhas repetidas (mesmo produto e tamanho) e confere o limite depois da soma. */
export function mergeItems(items: z.infer<typeof cartItem>[]) {
  const map = new Map<string, z.infer<typeof cartItem>>();
  for (const item of items) {
    const key = `${item.productId}:${item.size}`;
    const prev = map.get(key);
    map.set(key, { ...item, quantity: (prev?.quantity ?? 0) + item.quantity });
  }
  return [...map.values()];
}
