import { describe, expect, it } from 'vitest';
import { base32Decode, base32Encode, codeAt, decryptSecret, encryptSecret, generateSecret, matchStep, otpauthUri, stepAt } from '../src/auth/totp.js';

describe('TOTP (app autenticador)', () => {
  // Vetores oficiais da RFC 6238, apêndice B (SHA1). A RFC usa 8 dígitos; os 6 finais são o código de 6.
  const rfc = base32Encode(Buffer.from('12345678901234567890'));
  it.each([
    [59, '94287082'],
    [1111111109, '07081804'],
    [1234567890, '89005924'],
    [2000000000, '69279037'],
  ])('bate com a RFC 6238 em t=%i', (t, expected) => {
    expect(codeAt(rfc, Math.floor(t / 30))).toBe(expected.slice(2));
  });

  it('base32 vai e volta', () => {
    const buf = Buffer.from('qualquer coisa 123');
    expect(base32Decode(base32Encode(buf)).equals(buf)).toBe(true);
  });

  it('aceita o intervalo anterior e o seguinte, mas não dois para trás', () => {
    const secret = generateSecret();
    const now = Date.now();
    const step = stepAt(now);
    expect(matchStep(secret, codeAt(secret, step), now)).toBe(step);
    expect(matchStep(secret, codeAt(secret, step - 1), now)).toBe(step - 1);
    expect(matchStep(secret, codeAt(secret, step + 1), now)).toBe(step + 1);
    const old = codeAt(secret, step - 2);
    if (![step - 1, step, step + 1].some((s) => codeAt(secret, s) === old)) expect(matchStep(secret, old, now)).toBeNull();
    expect(matchStep(secret, 'abc123', now)).toBeNull();
  });

  it('segredo cifrado: não aparece no texto, volta igual e não abre com outra chave', () => {
    const secret = generateSecret();
    const enc = encryptSecret(secret, 'chave-um-0123456789-0123456789-01');
    expect(enc).not.toContain(secret);
    expect(decryptSecret(enc, 'chave-um-0123456789-0123456789-01')).toBe(secret);
    expect(() => decryptSecret(enc, 'chave-dois-0123456789-0123456789')).toThrow();
  });

  it('o link do QR tem emissor, conta e segredo', () => {
    expect(otpauthUri('ABC', 'admin@x.com')).toBe('otpauth://totp/Arquibancada%3Aadmin%40x.com?secret=ABC&issuer=Arquibancada&algorithm=SHA1&digits=6&period=30');
  });
});
