import { createCipheriv, createDecipheriv, createHmac, hkdfSync, randomBytes, timingSafeEqual } from 'node:crypto';

/**
 * Códigos de 6 dígitos de app autenticador (TOTP, RFC 6238), os mesmos do
 * Google Authenticator, Microsoft Authenticator, 1Password etc.
 * O app e o servidor guardam o mesmo segredo; a cada 30 s os dois calculam
 * HMAC-SHA1(segredo, número do intervalo) e tiram 6 dígitos do resultado.
 */
export const STEP_SECONDS = 30;
const DIGITS = 6;
const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function base32Encode(buf: Buffer): string {
  let bits = 0;
  let value = 0;
  let out = '';
  for (const byte of buf) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += ALPHABET[(value << (5 - bits)) & 31];
  return out;
}

export function base32Decode(text: string): Buffer {
  const clean = text.replace(/[\s=-]/g, '').toUpperCase();
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (const char of clean) {
    const idx = ALPHABET.indexOf(char);
    if (idx < 0) throw new Error('Segredo base32 inválido.');
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

/** 160 bits aleatórios, o tamanho que a RFC recomenda para HMAC-SHA1. */
export const generateSecret = (): string => base32Encode(randomBytes(20));

export const stepAt = (ms = Date.now()): number => Math.floor(ms / 1000 / STEP_SECONDS);

export function codeAt(secret: string, step: number): string {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const mac = createHmac('sha1', base32Decode(secret)).update(counter).digest();
  const offset = mac[mac.length - 1]! & 0x0f;
  const number = (mac.readUInt32BE(offset) & 0x7fffffff) % 10 ** DIGITS;
  return number.toString().padStart(DIGITS, '0');
}

/**
 * Procura o código no intervalo atual e no anterior/seguinte (relógio do celular
 * um pouco adiantado ou atrasado). Devolve o intervalo que bateu, ou null.
 */
export function matchStep(secret: string, code: string, ms = Date.now(), window = 1): number | null {
  if (!/^\d{6}$/.test(code)) return null;
  const now = stepAt(ms);
  let found: number | null = null;
  for (let step = now - window; step <= now + window; step++) {
    // Compara todos sem parar no primeiro acerto: o tempo de resposta não entrega nada.
    if (timingSafeEqual(Buffer.from(codeAt(secret, step)), Buffer.from(code)) && found === null) found = step;
  }
  return found;
}

/** Link que vira o QR Code lido pelo app. */
export function otpauthUri(secret: string, account: string, issuer = 'Arquibancada'): string {
  const label = encodeURIComponent(`${issuer}:${account}`);
  return `otpauth://totp/${label}?secret=${secret}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=${DIGITS}&period=${STEP_SECONDS}`;
}

// ---------- Segredo cifrado no banco ----------

const keyFrom = (appSecret: string) => Buffer.from(hkdfSync('sha256', appSecret, 'arquibancada', 'totp-secret-v1', 32));

/** AES-256-GCM: "v1.<iv|tag|texto cifrado em base64url>". */
export function encryptSecret(secret: string, appSecret: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', keyFrom(appSecret), iv);
  const data = Buffer.concat([cipher.update(secret, 'utf8'), cipher.final()]);
  return `v1.${Buffer.concat([iv, cipher.getAuthTag(), data]).toString('base64url')}`;
}

export function decryptSecret(stored: string, appSecret: string): string {
  const [version, payload] = stored.split('.');
  if (version !== 'v1' || !payload) throw new Error('Formato de segredo desconhecido.');
  const raw = Buffer.from(payload, 'base64url');
  const decipher = createDecipheriv('aes-256-gcm', keyFrom(appSecret), raw.subarray(0, 12));
  decipher.setAuthTag(raw.subarray(12, 28));
  return Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString('utf8');
}
