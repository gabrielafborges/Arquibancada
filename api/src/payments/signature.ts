import { hmac, safeEqual } from '../shared/crypto.js';

/**
 * Assinatura de webhook no mesmo estilo da Stripe: "t=<timestamp>,v1=<hmac>".
 * O HMAC cobre o horário + o corpo cru; mudar 1 byte do corpo invalida a assinatura,
 * e avisos com mais de 5 minutos são recusados (ninguém reaproveita um aviso antigo).
 */
const TOLERANCE_SECONDS = 300;

export function signPayload(secret: string, body: string, now = Date.now()): string {
  const t = Math.floor(now / 1000);
  return `t=${t},v1=${hmac(secret, `${t}.${body}`).toString('hex')}`;
}

export function verifySignature(secret: string, body: string, header: string | undefined, now = Date.now()): boolean {
  if (!header) return false;
  const parts = Object.fromEntries(header.split(',').map((p) => p.split('=') as [string, string]));
  const t = Number(parts.t);
  if (!Number.isInteger(t) || !parts.v1 || !/^[0-9a-f]{64}$/.test(parts.v1)) return false;
  if (Math.abs(now / 1000 - t) > TOLERANCE_SECONDS) return false;
  return safeEqual(Buffer.from(parts.v1, 'hex'), hmac(secret, `${t}.${body}`));
}
