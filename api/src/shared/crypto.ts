import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

/** Token aleatório para cookie de sessão e links de e-mail (256 bits). */
export const randomToken = (): string => randomBytes(32).toString('base64url');

export const sha256 = (value: string): Buffer => createHash('sha256').update(value).digest();

export const hmac = (secret: string, value: string): Buffer => createHmac('sha256', secret).update(value).digest();

export function safeEqual(a: Buffer | string, b: Buffer | string): boolean {
  const x = Buffer.isBuffer(a) ? a : Buffer.from(a);
  const y = Buffer.isBuffer(b) ? b : Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/** Código de 6 dígitos com gerador criptográfico (Math.random seria previsível). */
