import { Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthService } from '@core/auth/auth.service';
import { BrlPipe } from '@shared/brl.pipe';
import { AdminApiService } from '../services/admin-api.service';
import { loader } from '../services/loader';

/** Visão geral do painel. Gráficos de vendas e câmbio entram na fase do painel. */
@Component({
  selector: 'app-admin-home-page',
  imports: [RouterLink, BrlPipe],
  template: `
    <header class="admin-head">
      <div>
        <h1>Olá, {{ auth.user()?.name }}</h1>
        <p class="hint">Você entrou com senha e código por e-mail. Toda alteração fica na auditoria.</p>
      </div>
    </header>
    @switch (orders.state()) {
      @case ('loading') { <div class="skeleton" style="height: 120px; border-radius: 18px"></div> }
      @case ('error') { <div class="state-box" role="alert">{{ orders.error() }} <button class="btn btn-quiet btn-sm" type="button" (click)="orders.load()">Tentar de novo</button></div> }
      @default {
        <div class="cards">
          <a class="card glass" routerLink="/admin/pedidos"><span>Para separar</span><strong>{{ count('paid') }}</strong></a>
          <a class="card glass" routerLink="/admin/pedidos"><span>Separando</span><strong>{{ count('preparing') }}</strong></a>
          <a class="card glass" routerLink="/admin/pedidos"><span>Aguardando Pix/cartão</span><strong>{{ count('pending_payment') }}</strong></a>
          <div class="card glass"><span>Vendido (pagos)</span><strong>{{ revenue() | brl }}</strong></div>
        </div>
      }
    }
  `,
  styles: `
    .cards { display: grid; grid-template-columns: repeat(auto-fill, minmax(200px, 1fr)); gap: var(--space-3); }
    .card { display: grid; gap: var(--space-2); padding: var(--space-5); border-radius: var(--radius); color: inherit; text-decoration: none; }
    .card span { color: var(--text-3); font-size: 13px; }
    .card strong { font-family: var(--font-display); font-size: 30px; font-weight: 800; }
    a.card:hover { border-color: var(--line-strong); }
  `,
})
export class AdminHomePage {
  protected readonly auth = inject(AuthService);
  private readonly api = inject(AdminApiService);
  protected readonly orders = loader(() => this.api.orders());
  protected readonly revenue = computed(() =>
    (this.orders.data() ?? []).filter((o) => ['paid', 'preparing', 'shipped', 'delivered'].includes(o.status)).reduce((s, o) => s + o.totalCents, 0),
  );

  constructor() {
    void this.orders.load();
  }

  protected count(status: string): number {
    return (this.orders.data() ?? []).filter((o) => o.status === status).length;
  }
}
