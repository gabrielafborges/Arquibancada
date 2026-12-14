import { DatePipe } from '@angular/common';
import { Component, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { STATUS_LABEL, type OrderStatus } from '@core/store/store.models';
import { BrlPipe } from '@shared/brl.pipe';
import { StatusBadgeComponent } from '@shared/status-badge.component';
import { AdminApiService } from '../services/admin-api.service';
import { loader } from '../services/loader';

@Component({
  selector: 'app-orders-admin-page',
  imports: [RouterLink, DatePipe, BrlPipe, StatusBadgeComponent],
  template: `
    <header class="admin-head"><h1>Pedidos</h1></header>
    <div class="toolbar" role="group" aria-label="Filtrar por status">
      <button class="chip" type="button" [attr.aria-pressed]="!status()" (click)="filter('')">Todos</button>
      @for (s of statuses; track s) {
        <button class="chip" type="button" [attr.aria-pressed]="status() === s" (click)="filter(s)">{{ label[s] }}</button>
      }
    </div>
    @switch (list.state()) {
      @case ('loading') { <div class="skeleton" style="height: 260px; border-radius: 18px"></div> }
      @case ('error') {
        <div class="state-box" role="alert">{{ list.error() }} <button class="btn btn-quiet btn-sm" type="button" (click)="list.load()">Tentar de novo</button></div>
      }
      @default {
        @if (list.data()?.length) {
          <div class="table-wrap">
            <table class="table">
              <thead><tr><th>Pedido</th><th>Cliente</th><th>Data</th><th>Itens</th><th>Pagamento</th><th>Status</th><th class="num">Total</th></tr></thead>
              <tbody>
                @for (o of list.data(); track o.id) {
                  <tr>
                    <td><a [routerLink]="['/admin/pedidos', o.id]">#{{ o.number }}</a></td>
                    <td>{{ o.customerName }}<br /><span class="hint">{{ o.customerEmail }}</span></td>
                    <td>{{ o.createdAt | date: 'dd/MM HH:mm' }}</td>
                    <td>{{ o.itemCount }}</td>
                    <td>{{ o.paymentMethod === 'pix' ? 'Pix' : 'Cartão' }}</td>
                    <td><app-status-badge [status]="o.status" /></td>
                    <td class="num">{{ o.totalCents | brl }}</td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        } @else {
          <div class="state-box">Nenhum pedido {{ status() ? 'com este status' : 'ainda' }}.</div>
        }
      }
    }
  `,
})
export class OrdersAdminPage {
  private readonly api = inject(AdminApiService);
  protected readonly label = STATUS_LABEL;
  protected readonly statuses = Object.keys(STATUS_LABEL) as OrderStatus[];
  protected readonly status = signal('');
  protected readonly list = loader(() => this.api.orders(this.status()));

  constructor() {
    void this.list.load();
  }

  protected filter(s: string): void {
    this.status.set(s);
    void this.list.load();
  }
}
