import { hash, verify } from '@node-rs/argon2';

// argon2id com os parâmetros recomendados pela OWASP (19 MiB, 2 iterações).
const OPTIONS = { memoryCost: 19_456, timeCost: 2, parallelism: 1 } as const;

export const hashPassword = (password: string) => hash(password, OPTIONS);

export async function verifyPassword(passwordHash: string, password: string): Promise<boolean> {
  try {
    return await verify(passwordHash, password);
  } catch {
    return false;
  }
}

/**
 * Hash de mentira usado quando o e-mail não existe: o login gasta o mesmo tempo
 * nos dois casos, e ninguém descobre quais e-mails têm conta medindo a resposta.
 */
let dummy: string | undefined;
export async function burnTime(password: string): Promise<void> {
  dummy ??= await hashPassword('senha-que-nao-existe-123');
  await verifyPassword(dummy, password);
}
