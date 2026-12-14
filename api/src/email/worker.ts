import type { Sql } from '../db.js';
import type { EmailProvider } from './providers.js';

const MAX_ATTEMPTS = 5;
const BATCH = 5;

interface Job {
  id: string;
  to_email: string;
  subject: string;
  html: string;
  text_body: string;
  attempts: number;
}

/**
 * Pega até 5 e-mails prontos e envia. "for update skip locked" deixa rodar mais de um
 * worker ao mesmo tempo sem mandar o mesmo e-mail duas vezes.
 * Se falhar, tenta de novo com espera crescente (1, 2, 4, 8 min); depois da 5ª, desiste.
 */
export async function processEmailBatch(sql: Sql, provider: EmailProvider, from: string): Promise<number> {
  const jobs = await sql<Job[]>`
    update email_jobs set status = 'sending', attempts = attempts + 1
    where id in (
      select id from email_jobs
      where status = 'pending' and run_at <= now()
      order by run_at
      limit ${BATCH}
      for update skip locked
    )
    returning id, to_email, subject, html, text_body, attempts
  `;

  for (const job of jobs) {
    try {
      const { id } = await provider.send({ from, to: job.to_email, subject: job.subject, html: job.html, text: job.text_body });
      await sql`update email_jobs set status = 'sent', sent_at = now(), provider_id = ${id}, last_error = null where id = ${job.id}`;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      const giveUp = job.attempts >= MAX_ATTEMPTS;
      await sql`
        update email_jobs
        set status = ${giveUp ? 'failed' : 'pending'},
            last_error = ${message.slice(0, 500)},
            run_at = now() + make_interval(mins => ${2 ** (job.attempts - 1)})
        where id = ${job.id}
      `;
    }
  }
  return jobs.length;
}

export function startEmailWorker(sql: Sql, provider: EmailProvider, from: string, intervalMs = 2_000): () => void {
  let running = false;
  const timer = setInterval(async () => {
    if (running) return;
    running = true;
    try {
      // Esvazia a fila em lotes antes de dormir de novo.
      while ((await processEmailBatch(sql, provider, from)) > 0);
    } catch (error) {
      console.error('[email-worker]', error);
    } finally {
      running = false;
    }
  }, intervalMs);
  return () => clearInterval(timer);
}
