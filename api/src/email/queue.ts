import type { Tx } from '../db.js';
import type { RenderedEmail } from './templates.js';

/**
 * Coloca o e-mail na fila. Chamado dentro da mesma transação da ação (cadastro, pedido...),
 * então ou os dois ficam gravados ou nenhum. A resposta HTTP não espera o envio.
 */
export async function enqueueEmail(tx: Tx, to: string, email: RenderedEmail): Promise<void> {
  await tx`
    insert into email_jobs (to_email, template, subject, html, text_body)
    values (${to}, ${email.template}, ${email.subject}, ${email.html}, ${email.text})
  `;
}
