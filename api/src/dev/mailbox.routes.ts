import { Router } from 'express';
import type { Sql } from '../db.js';

/**
 * Caixa de entrada de desenvolvimento: mostra os e-mails da fila quando não há chave do Resend.
 * Só é montada fora de produção (ver app.ts). Em produção esta rota nem existe.
 */
export function devMailboxRoutes(sql: Sql): Router {
  const r = Router();
  r.get('/', async (_req, res) => {
    const rows = await sql`
      select id, to_email as "to", subject, template, status, attempts, html, text_body as text, created_at as "createdAt", sent_at as "sentAt"
      from email_jobs order by id desc limit 50
    `;
    res.json(rows);
  });
  return r;
}
