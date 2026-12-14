import { DatePipe } from '@angular/common';
import { Component, inject, signal, type OnInit } from '@angular/core';
import { RouterLink } from '@angular/router';
import { StoreApiService } from '@core/store/store-api.service';
import type { OrderSummary } from '@core/store/store.models';
import { BrlPipe } from '@shared/brl.pipe';
import { StatusBadgeComponent } from '@shared/status-badge.component';
import { firstValueFrom } from 'rxjs';

@Component({
  selector: 'app-orders-page',
  imports: [RouterLink, DatePipe, BrlPipe, StatusBadgeComponent],
  template: `
    <section class="page">
      <div class="container">
        <p class="eyebrow">Minha conta</p>
        <h1 class="display">Meus <span class="accent">pedidos</span></h1>
        @switch (state()) {
          @case ('loading') {
            <div class="skeleton" style="height: 200px; margin-top: 32px; border-radius: 18px"></div>
          }
          @case ('error') {
            <p class="alert alert-error top" role="alert">Não deu para carregar os pedidos. <button class="plain link" type="button" (click)="ngOnInit()">Tentar de novo</button></p>
          }
          @default {
            <ul class="list">
              @for (o of orders(); track o.id) {
                <li>
                  <a class="row glass" [routerLink]="['/conta/pedidos', o.id]">
                    <strong>#{{ o.number }}</strong>
                    <span class="hint">{{ o.createdAt | date: "dd/MM/yyyy 'às' HH:mm" }} · {{ o.itemCount }} {{ o.itemCount === 1 ? 'item' : 'itens' }} · {{ o.paymentMethod === 'pix' ? 'Pix' : 'Cartão' }}</span>
                    <app-status-badge [status]="o.status" />
                    <span class="total">{{ o.totalCents | brl }}</span>
                  </a>
                </li>
              } @empty {
                <li class="empty glass">
                  <strong>Você ainda não fez nenhum pedido.</strong>
                  <a class="btn btn-primary" routerLink="/loja">Ir para a loja</a>
                </li>
              }
            </ul>
          }
        }
      </div>
    </section>
  `,
  styles: `
    .top { margin-top: var(--space-5); }
    .list { display: grid; gap: var(--space-3); margin: var(--space-6) 0 0; padding: 0; list-style: none; }
    .row { display: grid; grid-template-columns: 80px 1fr auto 120px; align-items: center; gap: var(--space-4); padding: var(--space-4) var(--space-5); border-radius: var(--radius); color: inherit; text-decoration: none; }
    .row { transition: border-color var(--dur-calm) var(--ease-calm), background-color var(--dur-calm) var(--ease-calm); }
    .row:hover { border-color: var(--line-strong); }
    .total { text-align: right; font-family: var(--font-display); font-weight: 800; }
    .empty { display: grid; justify-items: start; gap: var(--space-3); padding: var(--space-6); border-radius: var(--radius-lg); }
    .plain { border: 0; background: none; font: inherit; cursor: pointer; padding: 0; }
    @media (max-width: 700px) { .row { grid-template-columns: 1fr auto; } .row .hint { grid-column: 1 / -1; grid-row: 2; } .total { grid-column: 2; grid-row: 3; } }
  `,
})
export class OrdersPage implements OnInit {
  private readonly api = inject(StoreApiService);
  protected readonly orders = signal<OrderSummary[]>([]);
  protected readonly state = signal<'loading' | 'ok' | 'error'>('loading');

  async ngOnInit(): Promise<void> {
    this.state.set('loading');
    try {
      this.orders.set(await firstValueFrom(this.api.orders()));
      this.state.set('ok');
    } catch {
      this.state.set('error');
    }
  }
}
