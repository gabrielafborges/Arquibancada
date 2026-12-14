import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { emails } from '../src/email/templates.js';
import type { EmailProvider } from '../src/email/providers.js';
import { processEmailBatch } from '../src/email/worker.js';
import { resetDb, sql, uniqueEmail } from './helpers.js';
import { enqueueEmail } from '../src/email/queue.js';

beforeEach(resetDb);
afterAll(async () => {
  await resetDb();
  await sql.end();
});

describe('templates', () => {
  it('ATAQUE: script no nome vira texto escapado no HTML do e-mail', () => {
    const mail = emails.verifyEmail('<script>alert(1)</script>', 'http://x/confirmar?token=abc');
    expect(mail.html).not.toContain('<script>');
    expect(mail.html).toContain('&lt;script&gt;');
  });
});

describe('fila de e-mails', () => {
  it('envia, marca como enviado e não manda duas vezes', async () => {
    const to = uniqueEmail();
    await enqueueEmail(sql, to, emails.passwordChanged('Ana'));
    const sent: string[] = [];
    const provider: EmailProvider = { name: 'fake', send: async (m) => (sent.push(m.to), { id: 'x1' }) };
    await processEmailBatch(sql, provider, 'a@b.c');
    await processEmailBatch(sql, provider, 'a@b.c');
    expect(sent.filter((t) => t === to)).toHaveLength(1);
    const [job] = await sql`select status, provider_id from email_jobs where to_email = ${to}`;
    expect(job).toMatchObject({ status: 'sent', provider_id: 'x1' });
  });

  it('se o provedor falhar, volta para a fila com espera e desiste depois de 5 tentativas', async () => {
    const to = uniqueEmail();
    await enqueueEmail(sql, to, emails.passwordChanged('Ana'));
    const failing: EmailProvider = { name: 'fake', send: async () => { throw new Error('fora do ar'); } };
    for (let i = 1; i <= 5; i++) {
      await processEmailBatch(sql, failing, 'a@b.c');
      const [job] = await sql`select status, attempts, run_at > now() as delayed from email_jobs where to_email = ${to}`;
      expect(job!.attempts).toBe(i);
      if (i < 5) {
        expect(job).toMatchObject({ status: 'pending', delayed: true });
        await sql`update email_jobs set run_at = now() where to_email = ${to}`;
      } else {
        expect(job!.status).toBe('failed');
      }
    }
  });
});
