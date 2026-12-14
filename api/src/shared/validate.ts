import { z } from 'zod';
import { badRequest } from './http-error.js';

// Mensagens padrão do Zod em português (ex.: campo a mais no corpo → "Chave não reconhecida").
z.config(z.locales.ptBR());

export function parse<T extends z.ZodType>(schema: T, data: unknown): z.infer<T> {
  const result = schema.safeParse(data);
  if (!result.success) {
    throw badRequest(
      'Dados inválidos.',
      result.error.issues.map((i) => ({ field: i.path.join('.') || null, message: i.message })),
    );
  }
  return result.data;
}

export const uuidParam = z.uuid({ message: 'Identificador inválido.' });

/** Nome de pessoa: letras (com acento), espaço, ponto, hífen e apóstrofo. Bloqueia <script> e afins. */
export const personName = z
  .string()
  .trim()
  .min(2, 'Nome muito curto.')
  .max(60, 'Nome muito longo.')
  .regex(/^\p{L}[\p{L}\p{M} .'-]*$/u, 'Use só letras, espaços, ponto, hífen ou apóstrofo.');

export const email = z
  .string()
  .trim()
  .toLowerCase()
  .max(254)
  .pipe(z.email({ message: 'E-mail inválido.' }));

export const newPassword = z
  .string()
  .min(10, 'A senha precisa de pelo menos 10 caracteres.')
  .max(128, 'Senha longa demais.')
  .refine((p) => /\p{L}/u.test(p) && /\d/.test(p), 'Use letras e números.');
