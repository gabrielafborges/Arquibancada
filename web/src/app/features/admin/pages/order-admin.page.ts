import { DatePipe } from '@angular/common';
import { Component, inject, input, signal, type OnInit } from '@angular/core';
import { RouterLink } from '@angular/router';
import { apiMessage } from '@core/http/api-error';
import { STATUS_LABEL, type OrderStatus } from '@core/store/store.models';
import { BrlPipe } from '@shared/brl.pipe';
import { StatusBadgeComponent } from '@shared/status-badge.component';
import { firstValueFrom } from 'rxjs';
import { AdminApiService, type AdminOrder } from '../services/admin-api.service';
import { loader } from '../services/loader';

@Component({
  selector: 'app-order-admin-page',
  imports: [RouterLink, DatePipe, BrlPipe, StatusBadgeComponent],
  template: `
    <a class="link" routerLink="/admin/pedidos">← Pedidos</a>
    @switch (view.state()) {
      @case ('loading') { <div class="skeleton" style="height: 300px; margin-top: 16px; border-radius: 18px"></div> }
      @case ('error') { <div class="state-box top" role="alert">{{ view.error() }}</div> }
      @default {
        @let o = view.data()!;
        <header class="admin-head top">
          <div>
            <h1>Pedido #{{ o.number }}</h1>
            <p class="hint">{{ o.customer.name }} · {{ o.customer.email }} · {{ o.createdAt | date: "dd/MM/yyyy 'às' HH:mm" }}</p>
          </div>
          <app-status-badge [status]="o.status" />
        </header>

        <div class="glass box">
          <h2>Mudar status</h2>
          @if (o.nextStatuses.length) {
            @if (o.nextStatuses.includes('shipped')) {
              <div class="field track">
                <label for="tracking">Código de rastreio (obrigatório para "Enviado")</label>
                <input id="tracking" class="input" maxlength="20" placeholder="Ex.: BR123456789" [value]="tracking()" (input)="tracking.set($any($event.target).value.toUpperCase())" />
              </div>
            }
            <div class="actions">
              @for (s of o.nextStatuses; track s) {
                <button class="btn btn-sm" [class.btn-danger]="s === 'cancelled'" [class.btn-primary]="s !== 'cancelled'" type="button" [disabled]="busy()" (click)="setStatus(s)">
                  {{ s === 'cancelled' ? 'Cancelar pedido' : 'Marcar como ' + label[s].toLowerCase() }}
                </button>
              }
            </div>
            <p class="hint">"Pago" não aparece aqui: só o aviso assinado do banco ou da Stripe marca um pedido como pago.</p>
          } @else {
            <p class="hint">Este pedido não tem próximos passos.</p>
          }
          @if (message(); as m) {
            <p class="alert" [class.alert-ok]="m.ok" [class.alert-error]="!m.ok">{{ m.text }}</p>
          }
        </div>

        <div class="cols">
          <div class="table-wrap">
            <table class="table">
              <thead><tr><th>Item</th><th>Tam.</th><th class="num">Qtd.</th><th class="num">Unitário</th></tr></thead>
              <tbody>
                @for (i of o.items; track $index) {
                  <tr><td>{{ i.name }}</td><td>{{ i.size }}</td><td class="num">{{ i.quantity }}</td><td class="num">{{ i.unitPriceCents | brl }}</td></tr>
                }
              </tbody>
            </table>
          </div>
          <div class="glass box">
            <p>Subtotal: {{ o.subtotalCents | brl }}<br />Desconto: {{ o.discountCents | brl }} {{ o.couponCode ? '(' + o.couponCode + ')' : '' }}<br />Frete: {{ o.shippingCents | brl }}</p>
            <p class="total">Total: {{ o.totalCents | brl }}</p>
            <p class="hint">{{ o.paymentMethod === 'pix' ? 'Pix' : 'Cartão' }} · {{ o.paidAt ? 'pago em ' + (o.paidAt | date: 'dd/MM HH:mm') : 'não pago' }}</p>
            @if (o.trackingCode) {
              <p>Rastreio: <strong>{{ o.trackingCode }}</strong></p>
            }
            <p>{{ o.shipping.name }}<br />{{ o.shipping.street }}, {{ o.shipping.number }} {{ o.shipping.complement }}<br />{{ o.shipping.district }} · {{ o.shipping.city }}/{{ o.shipping.state }} · {{ o.shipping.cep }}</p>
          </div>
        </div>
      }
    }
  `,
  styles: `
    .top { margin-top: var(--space-4); }
    .box { padding: var(--space-4) var(--space-5); border-radius: var(--radius); margin-bottom: var(--space-4); }
    .box h2 { margin: 0 0 var(--space-3); font-size: 15px; font-weight: 700; color: var(--text-2); }
    .box p { color: var(--text-2); line-height: 1.6; }
    .actions { display: flex; flex-wrap: wrap; gap: var(--space-2); }
    .track { max-width: 360px; margin-bottom: var(--space-3); }
    .cols { display: grid; grid-template-columns: 1fr 320px; gap: var(--space-4); align-items: start; }
    .total { font-family: var(--font-display); font-size: 20px; font-weight: 800; color: var(--text) !important; }
    @media (max-width: 960px) { .cols { grid-template-columns: 1fr; } }
  `,
})
export class OrderAdminPage implements OnInit {
  private readonly api = inject(AdminApiService);
  readonly id = input.required<string>();
  protected readonly label = STATUS_LABEL;
  protected readonly view = loader(() => this.api.order(this.id()));
  protected readonly tracking = signal('');
  protected readonly busy = signal(false);
  protected readonly message = signal<{ ok: boolean; text: string } | null>(null);

  ngOnInit(): void {
    void this.view.load();
  }

  protected async setStatus(status: OrderStatus): Promise<void> {
    if (status === 'cancelled' && !confirm('Cancelar o pedido? O estoque volta e o cliente recebe um e-mail.')) return;
    this.busy.set(true);
    this.message.set(null);
    try {
      const updated: AdminOrder = await firstValueFrom(this.api.setOrderStatus(this.id(), status, this.tracking() || undefined));
      this.view.data.set(updated);
      this.message.set({ ok: true, text: `Status alterado para "${STATUS_LABEL[status]}". O cliente foi avisado por e-mail.` });
    } catch (e) {
      this.message.set({ ok: false, text: apiMessage(e) });
    } finally {
      this.busy.set(false);
    }
  }
}
