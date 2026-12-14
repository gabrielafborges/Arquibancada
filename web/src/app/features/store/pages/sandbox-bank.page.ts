import { HttpClient } from '@angular/common/http';
import { Component, inject, signal, type OnInit } from '@angular/core';
import { RouterLink } from '@angular/router';
import { environment } from '@env/environment';
import { apiMessage } from '@core/http/api-error';
import { BrlPipe } from '@shared/brl.pipe';
import { firstValueFrom } from 'rxjs';

import { PIX_HANDOFF_KEY } from '@core/store/pix-handoff';

/**
 * Simula o app de um banco. Ele não fala com a loja: lê o "copia e cola", mostra o valor
 * e, ao pagar, o "banco" manda para a loja um aviso assinado — como um banco de verdade faria.
 */
@Component({
  selector: 'app-sandbox-bank-page',
  imports: [BrlPipe, RouterLink],
  template: `
    <section class="form-page bank">
      <div class="form-card">
        <p class="eyebrow">Banco de teste</p>
        <h1>Pagar com Pix</h1>
        <p>Este é um banco de mentira para testar a loja. Nenhum dinheiro de verdade é movimentado.</p>

        @if (result(); as r) {
          <p class="alert" [class.alert-ok]="r.ok" [class.alert-error]="!r.ok" role="status">{{ r.message }}</p>
          @if (orderId()) {
            <a class="btn btn-primary" [routerLink]="['/conta/pedidos', orderId()]">Voltar para o pedido</a>
          }
        } @else {
          <div class="form">
            <div class="field">
              <label for="code">Pix copia e cola</label>
              <textarea id="code" class="input" rows="4" [value]="code()" (input)="code.set($any($event.target).value); charge.set(null)"></textarea>
            </div>
            @if (charge(); as c) {
              <div class="charge glass">
                <span class="hint">Pagar para</span>
                <strong>{{ c.merchant }}</strong>
                <span class="amount">{{ c.amountCents | brl }}</span>
              </div>
              <button class="btn btn-primary btn-block" type="button" [disabled]="busy()" (click)="pay()">Confirmar pagamento</button>
            } @else {
              <button class="btn btn-quiet btn-block" type="button" [disabled]="busy() || code().length < 20" (click)="read()">Ler código</button>
            }
            @if (error()) {
              <p class="alert alert-error" role="alert">{{ error() }}</p>
            }
          </div>
        }
      </div>
    </section>
  `,
  styles: `
    .bank .form-card { border-color: rgba(61, 220, 132, 0.25); }
    .charge { display: grid; gap: 2px; padding: var(--space-4); border-radius: var(--radius-sm); }
    .amount { font-family: var(--font-display); font-size: 30px; font-weight: 800; color: var(--win); }
    textarea { font-family: ui-monospace, monospace; font-size: 12px; word-break: break-all; }
  `,
})
export class SandboxBankPage implements OnInit {
  private readonly http = inject(HttpClient);
  private readonly base = `${environment.apiUrl}/sandbox-bank`;

  protected readonly code = signal('');
  protected readonly orderId = signal<string | null>(null);
  protected readonly charge = signal<{ merchant: string; amountCents: number } | null>(null);
  protected readonly busy = signal(false);
  protected readonly error = signal('');
  protected readonly result = signal<{ ok: boolean; message: string } | null>(null);

  ngOnInit(): void {
    // O pedido passa o código por sessionStorage (não pela URL, para não ficar no histórico).
    try {
      const handoff = JSON.parse(sessionStorage.getItem(PIX_HANDOFF_KEY) ?? 'null') as { code: string; orderId: string } | null;
      if (handoff?.code) {
        this.code.set(handoff.code);
        this.orderId.set(handoff.orderId);
        void this.read();
      }
    } catch {
      /* sem handoff: a pessoa cola o código */
    }
  }

  protected async read(): Promise<void> {
    await this.run(async () => this.charge.set(await firstValueFrom(this.http.post<{ merchant: string; amountCents: number }>(`${this.base}/read`, { pixCode: this.code().trim() }))));
  }

  protected async pay(): Promise<void> {
    await this.run(async () => {
      try {
        const r = await firstValueFrom(this.http.post<{ outcome: string; message: string }>(`${this.base}/pay`, { pixCode: this.code().trim() }));
        this.result.set({ ok: true, message: r.message });
        sessionStorage.removeItem(PIX_HANDOFF_KEY);
      } catch (e) {
        this.result.set({ ok: false, message: apiMessage(e) });
      }
    });
  }

  private async run(action: () => Promise<void>): Promise<void> {
    this.busy.set(true);
    this.error.set('');
    try {
      await action();
    } catch (e) {
      this.error.set(apiMessage(e));
    } finally {
      this.busy.set(false);
    }
  }
}
