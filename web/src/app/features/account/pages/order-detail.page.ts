import { HttpErrorResponse } from '@angular/common/http';
import { DatePipe } from '@angular/common';
import { Component, computed, DestroyRef, effect, inject, input, signal, untracked } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { apiMessage } from '@core/http/api-error';
import { PIX_HANDOFF_KEY } from '@core/store/pix-handoff';
import { StoreApiService } from '@core/store/store-api.service';
import type { Order } from '@core/store/store.models';
import { BrlPipe } from '@shared/brl.pipe';
import { ProductImageComponent } from '@shared/product-image.component';
import { StatusBadgeComponent } from '@shared/status-badge.component';
import { firstValueFrom } from 'rxjs';

const STEPS = ['paid', 'preparing', 'shipped', 'delivered'] as const;
const STEP_LABEL = { paid: 'Pago', preparing: 'Separando', shipped: 'Enviado', delivered: 'Entregue' };

@Component({
  selector: 'app-order-detail-page',
  imports: [RouterLink, DatePipe, BrlPipe, ProductImageComponent, StatusBadgeComponent],
  template: `
    <section class="page">
      <div class="container">
        <a class="link back" routerLink="/conta/pedidos">← Meus pedidos</a>
        @switch (state()) {
          @case ('loading') {
            <div class="skeleton" style="height: 320px; border-radius: 18px"></div>
          }
          @case ('missing') {
            <div class="form-card"><h1>Pedido não encontrado</h1><p>Confira o link ou veja a lista dos seus pedidos.</p></div>
          }
          @case ('error') {
            <p class="alert alert-error" role="alert">Não deu para carregar o pedido. <button class="plain link" type="button" (click)="reload()">Tentar de novo</button></p>
          }
          @default {
            @let o = order()!;
            <header class="head">
              <div>
                <p class="eyebrow">Pedido</p>
                <h1 class="display">#{{ o.number }}</h1>
                <p class="hint">Feito em {{ o.createdAt | date: "dd/MM/yyyy 'às' HH:mm" }}</p>
              </div>
              <app-status-badge [status]="o.status" />
            </header>

            @if (returnedFromCard() && o.status === 'pending_payment') {
              <p class="alert alert-ok" role="status">Conferindo o pagamento com a Stripe… esta página atualiza sozinha.</p>
            }

            @if (o.pix; as pix) {
              <div class="pix glass">
                <img [src]="pix.qrDataUrl" alt="QR Code do Pix" width="220" height="220" />
                <div class="pix-info">
                  <h2>Pague com Pix</h2>
                  <p>Escaneie o QR Code ou copie o código. {{ remaining() }}</p>
                  <div class="copy">
                    <input class="input mono" [value]="pix.code" readonly aria-label="Pix copia e cola" />
                    <button class="btn btn-quiet" type="button" (click)="copy(pix.code)">{{ copied() ? 'Copiado!' : 'Copiar' }}</button>
                  </div>
                  <div class="actions">
                    <button class="btn btn-primary" type="button" (click)="openBank(pix.code, o.id)">Pagar no banco de teste</button>
                    <button class="btn btn-danger" type="button" (click)="cancel()" [disabled]="busy()">Cancelar pedido</button>
                  </div>
                  <p class="hint">A página atualiza sozinha quando o pagamento for confirmado.</p>
                </div>
              </div>
            }

            @if (progress() >= 0) {
              <ol class="steps" aria-label="Andamento do pedido">
                @for (s of steps; track s; let i = $index) {
                  <li [class.done]="i <= progress()"><span>{{ i + 1 }}</span>{{ stepLabel[s] }}</li>
                }
              </ol>
            }
            @if (o.trackingCode) {
              <p class="alert alert-ok">Código de rastreio: <strong>{{ o.trackingCode }}</strong></p>
            }
            @if (error()) {
              <p class="alert alert-error" role="alert">{{ error() }}</p>
            }

            <div class="cols">
              <ul class="items glass">
                @for (i of o.items; track $index) {
                  <li>
                    <div class="thumb"><app-product-image [image]="i.image" [club]="i.club" [category]="i.category" [slug]="i.slug" [label]="i.name" /></div>
                    <span>{{ i.quantity }}× {{ i.name }} <small class="hint">({{ i.size }})</small></span>
                    <strong>{{ i.unitPriceCents * i.quantity | brl }}</strong>
                  </li>
                }
              </ul>
              <div class="side">
                <dl class="glass totals">
                  <div><dt>Subtotal</dt><dd>{{ o.subtotalCents | brl }}</dd></div>
                  @if (o.discountCents) {
                    <div class="discount"><dt>Desconto {{ o.couponCode ? '(' + o.couponCode + ')' : '' }}</dt><dd>− {{ o.discountCents | brl }}</dd></div>
                  }
                  <div><dt>Frete</dt><dd>{{ o.shippingCents ? (o.shippingCents | brl) : 'Grátis' }}</dd></div>
                  <div class="total"><dt>Total</dt><dd>{{ o.totalCents | brl }}</dd></div>
                </dl>
                <address class="glass">
                  <strong>Entrega</strong><br />
                  {{ o.shipping.name }}<br />
                  {{ o.shipping.street }}, {{ o.shipping.number }} {{ o.shipping.complement }}<br />
                  {{ o.shipping.district }} · {{ o.shipping.city }}/{{ o.shipping.state }}<br />
                  CEP {{ o.shipping.cep.slice(0, 5) }}-{{ o.shipping.cep.slice(5) }}
                </address>
              </div>
            </div>
          }
        }
      </div>
    </section>
  `,
  styles: `
    .back { display: inline-block; margin-bottom: var(--space-5); font-size: 14px; }
    .head { display: flex; justify-content: space-between; align-items: flex-start; gap: var(--space-4); }
    .head .display { margin: 0; }
    .pix { display: grid; grid-template-columns: 220px 1fr; gap: var(--space-6); margin: var(--space-5) 0; padding: var(--space-5); border-radius: var(--radius-lg); border-color: rgba(61, 220, 132, 0.3); }
    .pix img { width: 220px; height: 220px; border-radius: var(--radius-sm); background: #fff; }
    .pix h2 { margin: 0; font-size: 20px; font-weight: 700; }
    .pix-info p { color: var(--text-2); }
    .copy { display: flex; gap: var(--space-2); }
    .mono { font-family: ui-monospace, monospace; font-size: 12px; }
    .actions { display: flex; flex-wrap: wrap; gap: var(--space-2); margin-top: var(--space-3); }
    .steps { display: grid; grid-template-columns: repeat(4, 1fr); gap: var(--space-2); margin: var(--space-5) 0; padding: 0; list-style: none; }
    .steps li { display: flex; align-items: center; gap: var(--space-2); padding: var(--space-3); border-radius: var(--radius-sm); background: var(--surface); color: var(--text-3); font-size: 14px; }
    .steps li span { display: grid; place-items: center; width: 24px; height: 24px; border-radius: 50%; background: var(--surface-2); font-size: 12px; font-weight: 700; }
    .steps li.done { color: var(--text); background: rgba(61, 220, 132, 0.12); }
    .steps li.done span { background: var(--win); color: #fff; }
    .cols { display: grid; grid-template-columns: 1fr 340px; gap: var(--space-5); margin-top: var(--space-5); align-items: start; }
    .items { margin: 0; padding: var(--space-3) var(--space-4); border-radius: var(--radius); list-style: none; display: grid; gap: var(--space-2); }
    .items li { display: grid; grid-template-columns: 56px 1fr auto; align-items: center; gap: var(--space-3); }
    .thumb { width: 56px; height: 56px; }
    .side { display: grid; gap: var(--space-3); }
    .totals { margin: 0; padding: var(--space-4); border-radius: var(--radius); display: grid; gap: var(--space-2); }
    .totals div { display: flex; justify-content: space-between; color: var(--text-2); }
    dt, dd { margin: 0; }
    .discount { color: var(--win) !important; }
    .total { padding-top: var(--space-2); border-top: 1px solid var(--line); color: var(--text) !important; font-family: var(--font-display); font-size: 20px; font-weight: 800; }
    address { padding: var(--space-4); border-radius: var(--radius); font-style: normal; color: var(--text-2); line-height: 1.6; }
    .plain { border: 0; background: none; font: inherit; cursor: pointer; padding: 0; }
    @media (max-width: 860px) { .pix, .cols { grid-template-columns: 1fr; } .steps { grid-template-columns: 1fr 1fr; } }
  `,
})
export class OrderDetailPage {
  private readonly api = inject(StoreApiService);
  private readonly router = inject(Router);
  readonly id = input.required<string>();
  readonly pagamento = input<string>();

  protected readonly steps = STEPS;
  protected readonly stepLabel = STEP_LABEL;
  protected readonly order = signal<Order | null>(null);
  protected readonly state = signal<'loading' | 'ok' | 'missing' | 'error'>('loading');
  protected readonly busy = signal(false);
  protected readonly error = signal('');
  protected readonly copied = signal(false);
  protected readonly now = signal(Date.now());
  protected readonly returnedFromCard = computed(() => this.pagamento() === 'ok');
  protected readonly progress = computed(() => STEPS.indexOf(this.order()?.status as (typeof STEPS)[number]));
  protected readonly remaining = computed(() => {
    const exp = this.order()?.expiresAt;
    if (!exp) return '';
    const ms = new Date(exp).getTime() - this.now();
    if (ms <= 0) return 'O prazo acabou.';
    const m = Math.floor(ms / 60_000);
    const s = Math.floor((ms % 60_000) / 1000);
    return `Vence em ${m}:${String(s).padStart(2, '0')}.`;
  });
  private readonly reloads = signal(0);

  constructor() {
    effect(() => {
      const id = this.id();
      this.reloads();
      untracked(() => void this.load(id, true));
    });
    // Enquanto aguarda pagamento, consulta o servidor a cada 3 s (e o relógio do Pix a cada 1 s).
    const tick = setInterval(() => this.now.set(Date.now()), 1000);
    const poll = setInterval(() => {
      if (this.order()?.status === 'pending_payment' && document.visibilityState === 'visible') void this.load(this.id(), false);
    }, 3000);
    inject(DestroyRef).onDestroy(() => {
      clearInterval(tick);
      clearInterval(poll);
    });
  }

  private async load(id: string, showLoading: boolean): Promise<void> {
    if (showLoading) this.state.set('loading');
    try {
      this.order.set(await firstValueFrom(this.api.order(id)));
      this.state.set('ok');
    } catch (e) {
      if (showLoading) this.state.set(e instanceof HttpErrorResponse && e.status === 404 ? 'missing' : 'error');
    }
  }

  protected reload(): void {
    this.reloads.update((n) => n + 1);
  }

  protected async copy(code: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(code);
      this.copied.set(true);
      setTimeout(() => this.copied.set(false), 2000);
    } catch {
      /* sem permissão de área de transferência: a pessoa seleciona o texto */
    }
  }

  protected openBank(code: string, orderId: string): void {
    sessionStorage.setItem(PIX_HANDOFF_KEY, JSON.stringify({ code, orderId }));
    void this.router.navigateByUrl('/banco-teste');
  }

  protected async cancel(): Promise<void> {
    if (!confirm('Cancelar este pedido? Os itens voltam para o estoque.')) return;
    this.busy.set(true);
    this.error.set('');
    try {
      await firstValueFrom(this.api.cancel(this.id()));
      await this.load(this.id(), false);
    } catch (e) {
      this.error.set(apiMessage(e));
    } finally {
      this.busy.set(false);
    }
  }
}
