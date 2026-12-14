import { escapeHtml } from '../shared/escape-html.js';

export interface RenderedEmail {
  template: string;
  subject: string;
  html: string;
  text: string;
}

const layout = (title: string, body: string) => `<!doctype html>
<html lang="pt-BR"><body style="margin:0;background:#020714;font-family:Arial,sans-serif;color:#fff">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:32px 16px">
<table role="presentation" width="560" cellpadding="0" cellspacing="0" style="max-width:560px;background:#06112b;border-radius:16px;padding:32px">
<tr><td style="font-size:13px;letter-spacing:3px;color:#4d86ff;text-transform:uppercase">Arquibancada</td></tr>
<tr><td style="padding-top:12px;font-size:24px;font-weight:bold">${title}</td></tr>
<tr><td style="padding-top:16px;font-size:15px;line-height:1.6;color:#d6e0f5">${body}</td></tr>
<tr><td style="padding-top:28px;font-size:12px;color:#7d8bab">Projeto de portfólio. Nenhuma cobrança real é feita.</td></tr>
</table></td></tr></table></body></html>`;

const button = (href: string, label: string) =>
  `<p style="padding-top:8px"><a href="${escapeHtml(href)}" style="display:inline-block;background:#1d4ed8;color:#fff;text-decoration:none;padding:12px 22px;border-radius:999px;font-weight:bold">${escapeHtml(label)}</a></p>`;

const brl = (cents: number) => (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

export interface OrderEmailData {
  number: number;
  totalCents: number;
  link: string;
  items: { name: string; size: string; quantity: number }[];
}

const itemsHtml = (items: OrderEmailData['items']) =>
  `<ul style="padding-left:18px">${items.map((i) => `<li>${i.quantity}× ${escapeHtml(i.name)} (${escapeHtml(i.size)})</li>`).join('')}</ul>`;
const itemsText = (items: OrderEmailData['items']) => items.map((i) => `- ${i.quantity}x ${i.name} (${i.size})`).join('\n');

export const STATUS_LABEL: Record<string, string> = {
  pending_payment: 'Aguardando pagamento',
  paid: 'Pagamento aprovado',
  preparing: 'Em separação',
  shipped: 'Enviado',
  delivered: 'Entregue',
  cancelled: 'Cancelado',
  expired: 'Expirado',
};

/**
 * Cada função recebe dados já validados, mas escapa tudo mesmo assim:
 * um nome como <img onerror=...> vira texto, nunca HTML.
 */
export const emails = {
  verifyEmail(name: string, link: string): RenderedEmail {
    const n = escapeHtml(name);
    return {
      template: 'verify_email',
      subject: 'Confirme seu e-mail na Arquibancada',
      html: layout(`Bem-vindo, ${n}!`, `Falta só confirmar seu e-mail para entrar.${button(link, 'Confirmar e-mail')}<br>O link vale por 24 horas.`),
      text: `Bem-vindo, ${name}! Confirme seu e-mail: ${link} (vale por 24 horas).`,
    };
  },

  alreadyRegistered(name: string, loginLink: string, resetLink: string): RenderedEmail {
    const n = escapeHtml(name);
    return {
      template: 'already_registered',
      subject: 'Você já tem conta na Arquibancada',
      html: layout(
        `Oi, ${n}`,
        `Alguém tentou criar uma conta com este e-mail, mas ela já existe.${button(loginLink, 'Entrar')}Esqueceu a senha? <a href="${escapeHtml(resetLink)}" style="color:#9cbcff">Crie uma nova</a>. Se não foi você, ignore esta mensagem.`,
      ),
      text: `Alguém tentou criar uma conta com este e-mail, mas ela já existe. Entrar: ${loginLink}. Nova senha: ${resetLink}`,
    };
  },

  resetPassword(name: string, link: string): RenderedEmail {
    return {
      template: 'reset_password',
      subject: 'Criar uma nova senha',
      html: layout(`Nova senha, ${escapeHtml(name)}`, `Recebemos um pedido para trocar sua senha.${button(link, 'Criar nova senha')}O link vale por 1 hora. Se não foi você, ignore.`),
      text: `Crie uma nova senha: ${link} (vale por 1 hora).`,
    };
  },

  passwordChanged(name: string): RenderedEmail {
    return {
      template: 'password_changed',
      subject: 'Sua senha foi alterada',
      html: layout(`Senha alterada, ${escapeHtml(name)}`, 'Sua senha acabou de ser trocada e todas as sessões abertas foram encerradas. Se não foi você, fale com a gente.'),
      text: 'Sua senha foi alterada e todas as sessões foram encerradas.',
    };
  },

  orderReceived(name: string, o: OrderEmailData, method: 'pix' | 'card'): RenderedEmail {
    const how = method === 'pix' ? 'Pague com o Pix em até 30 minutos para garantir os itens.' : 'Finalize o pagamento com cartão na página segura da Stripe.';
    return {
      template: 'order_received',
      subject: `Recebemos seu pedido #${o.number}`,
      html: layout(`Pedido #${o.number} recebido`, `Oi, ${escapeHtml(name)}! ${how}${itemsHtml(o.items)}<strong>Total: ${brl(o.totalCents)}</strong>${button(o.link, 'Ver pedido')}`),
      text: `Pedido #${o.number} recebido. ${how}\n${itemsText(o.items)}\nTotal: ${brl(o.totalCents)}\n${o.link}`,
    };
  },

  orderPaid(name: string, o: OrderEmailData): RenderedEmail {
    return {
      template: 'order_paid',
      subject: `Pagamento aprovado · pedido #${o.number}`,
      html: layout(`Pagamento aprovado!`, `${escapeHtml(name)}, o pagamento do pedido #${o.number} foi confirmado. Já estamos separando seus itens.${itemsHtml(o.items)}<strong>Total pago: ${brl(o.totalCents)}</strong>${button(o.link, 'Acompanhar pedido')}`),
      text: `Pagamento do pedido #${o.number} aprovado. Total pago: ${brl(o.totalCents)}. Acompanhe: ${o.link}`,
    };
  },

  orderStatus(name: string, o: OrderEmailData, status: string, tracking?: string | null): RenderedEmail {
    const label = STATUS_LABEL[status] ?? status;
    const extra = tracking ? ` Código de rastreio: <strong>${escapeHtml(tracking)}</strong>.` : '';
    return {
      template: 'order_status',
      subject: `Pedido #${o.number}: ${label}`,
      html: layout(`Pedido #${o.number}: ${escapeHtml(label)}`, `Oi, ${escapeHtml(name)}! Seu pedido mudou de status.${extra}${button(o.link, 'Ver pedido')}`),
      text: `Pedido #${o.number}: ${label}.${tracking ? ` Rastreio: ${tracking}.` : ''} ${o.link}`,
    };
  },
};
