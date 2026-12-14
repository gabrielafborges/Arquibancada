export interface OutgoingEmail {
  from: string;
  to: string;
  subject: string;
  html: string;
  text: string;
}

export interface EmailProvider {
  readonly name: string;
  send(email: OutgoingEmail): Promise<{ id: string }>;
}

/** Envio real pela API do Resend (https://resend.com/docs/api-reference/emails/send-email). */
export class ResendProvider implements EmailProvider {
  readonly name = 'resend';

  constructor(
    private readonly apiKey: string,
    private readonly fetchFn: typeof fetch = fetch,
  ) {}

  async send(email: OutgoingEmail): Promise<{ id: string }> {
    const res = await this.fetchFn('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${this.apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(email),
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) throw new Error(`Resend respondeu ${res.status}: ${(await res.text()).slice(0, 200)}`);
    return (await res.json()) as { id: string };
  }
}

/** Sem chave do Resend: não envia nada; o e-mail fica visível na caixa de desenvolvimento. */
export class DevMailboxProvider implements EmailProvider {
  readonly name = 'dev-mailbox';

  async send(): Promise<{ id: string }> {
    return { id: `dev-${Date.now()}` };
  }
}
