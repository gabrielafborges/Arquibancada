import { DatePipe } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { Component, inject, signal, type OnInit } from '@angular/core';
import { environment } from '@env/environment';
import { firstValueFrom } from 'rxjs';

interface DevEmail {
  id: string;
  to: string;
  subject: string;
  template: string;
  status: string;
  attempts: number;
  text: string;
  createdAt: string;
}

type Part = { text: string; href?: string };

/**
 * Caixa de entrada de desenvolvimento: lê os e-mails da fila quando o Resend não está
 * configurado. Em produção a API nem tem essa rota, então a tela mostra só o aviso.
 */
@Component({
  selector: 'app-mailbox-page',
  imports: [DatePipe],
  template: `
    <section class="page">
      <div class="container">
        <p class="eyebrow">Desenvolvimento</p>
        <h1 class="display">Caixa de <span class="accent">e-mails</span></h1>
        <p class="lead">E-mails que a fila enviaria. Em produção eles saem de verdade pelo Resend e esta página não funciona.</p>
        <button class="btn btn-quiet" type="button" (click)="load()">Atualizar</button>

        @switch (state()) {
          @case ('loading') {
            <p class="hint top">Carregando…</p>
          }
          @case ('error') {
            <p class="alert alert-error top">Caixa indisponível (só existe com a API em modo de desenvolvimento).</p>
          }
          @default {
            @for (mail of emails(); track mail.id) {
              <article class="mail glass">
                <header>
                  <strong>{{ mail.subject }}</strong>
                  <span class="hint">para {{ mail.to }} · {{ mail.createdAt | date: 'dd/MM HH:mm:ss' }} · {{ mail.status }}</span>
                </header>
                <p>
                  @for (part of split(mail.text); track $index) {
                    @if (part.href) {
                      <a class="link" [href]="part.href">{{ part.text }}</a>
                    } @else {
                      {{ part.text }}
                    }
                  }
                </p>
              </article>
            } @empty {
              <p class="hint top">Nenhum e-mail ainda.</p>
            }
          }
        }
      </div>
    </section>
  `,
  styles: `
    .top { margin-top: var(--space-5); }
    .mail { margin-top: var(--space-4); padding: var(--space-4) var(--space-5); border-radius: var(--radius); }
    .mail header { display: grid; gap: 4px; margin-bottom: var(--space-2); }
    .mail p { margin: 0; color: var(--text-2); line-height: 1.6; word-break: break-word; }
  `,
})
export class MailboxPage implements OnInit {
  private readonly http = inject(HttpClient);
  protected readonly emails = signal<DevEmail[]>([]);
  protected readonly state = signal<'loading' | 'ok' | 'error'>('loading');

  ngOnInit(): void {
    void this.load();
  }

  async load(): Promise<void> {
    this.state.set('loading');
    try {
      this.emails.set(await firstValueFrom(this.http.get<DevEmail[]>(`${environment.apiUrl}/dev/mailbox`)));
      this.state.set('ok');
    } catch {
      this.state.set('error');
    }
  }

  /** Transforma em link só os endereços do próprio site (localhost), o resto fica como texto. */
  protected split(text: string): Part[] {
    const parts: Part[] = [];
    let last = 0;
    for (const m of text.matchAll(/https?:\/\/localhost:\d+\/[^\s)]+/g)) {
      if (m.index! > last) parts.push({ text: text.slice(last, m.index) });
      const url = new URL(m[0]);
      parts.push({ text: m[0], href: url.pathname + url.search });
      last = m.index! + m[0].length;
    }
    if (last < text.length) parts.push({ text: text.slice(last) });
    return parts;
  }
}
