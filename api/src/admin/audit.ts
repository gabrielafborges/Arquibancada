import type { Request } from 'express';
import type { Tx } from '../db.js';

/** Registra quem fez o quê. Chamado dentro da mesma transação da alteração. */
export async function audit(tx: Tx, req: Request, action: string, target: string | null, details: object = {}): Promise<void> {
  await tx`
    insert into audit_log (actor_id, action, target, details, ip)
    values (${req.auth?.user.id ?? null}, ${action}, ${target}, ${tx.json(details as never)}, ${req.ip ?? null})
  `;
}
