import { Component, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { apiMessage } from '@core/http/api-error';
import { CATEGORY_LABEL } from '@core/store/store.models';
import { BrlPipe } from '@shared/brl.pipe';
import { firstValueFrom } from 'rxjs';
import { AdminApiService, type AdminProduct } from '../services/admin-api.service';
import { loader } from '../services/loader';

@Component({
  selector: 'app-products-admin-page',
  imports: [RouterLink, BrlPipe],
  template: `
    <header class="admin-head">
      <h1>Produtos</h1>
      <a class="btn btn-primary btn-sm" routerLink="/admin/produtos/novo">Novo produto</a>
    </header>
    <form class="toolbar" (submit)="$event.preventDefault(); search(q.value)" role="search">
      <input #q class="input" type="search" placeholder="Buscar pelo nome" maxlength="60" aria-label="Buscar produto" />
      <button class="btn btn-quiet btn-sm" type="submit">Buscar</button>
    </form>
    @if (message(); as m) {
      <p class="alert" [class.alert-ok]="m.ok" [class.alert-error]="!m.ok" role="status">{{ m.text }}</p>
    }
    @switch (list.state()) {
      @case ('loading') { <div class="skeleton" style="height: 300px; border-radius: 18px"></div> }
      @case ('error') { <div class="state-box" role="alert">{{ list.error() }} <button class="btn btn-quiet btn-sm" type="button" (click)="list.load()">Tentar de novo</button></div> }
      @default {
        @if (list.data()?.length) {
          <div class="table-wrap">
            <table class="table">
              <thead><tr><th>Produto</th><th>Categoria</th><th>Clube</th><th class="num">Preço</th><th class="num">Estoque</th><th>Situação</th><th></th></tr></thead>
              <tbody>
                @for (p of list.data(); track p.id) {
                  <tr>
                    <td><a [routerLink]="['/admin/produtos', p.id]">{{ p.name }}</a></td>
                    <td>{{ categories[p.category] }}</td>
                    <td>{{ p.clubName ?? '—' }}</td>
                    <td class="num">{{ p.priceCents | brl }}</td>
                    <td class="num" [class.low]="p.totalStock < 10">{{ p.totalStock }}</td>
                    <td>{{ p.active ? 'À venda' : 'Fora da loja' }}{{ p.featured ? ' · destaque' : '' }}</td>
                    <td class="num">
                      <a class="btn btn-quiet btn-sm" [routerLink]="['/admin/produtos', p.id]">Editar</a>
                      <button class="btn btn-danger btn-sm" type="button" (click)="remove(p)">Excluir</button>
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        } @else {
          <div class="state-box">Nenhum produto encontrado.</div>
        }
      }
    }
  `,
  styles: `.low { color: var(--draw); font-weight: 700; } td .btn { margin-left: 4px; }`,
})
export class ProductsAdminPage {
  private readonly api = inject(AdminApiService);
  protected readonly categories = CATEGORY_LABEL;
  private readonly term = signal('');
  protected readonly list = loader(() => this.api.products(this.term()));
  protected readonly message = signal<{ ok: boolean; text: string } | null>(null);

  constructor() {
    void this.list.load();
  }

  protected search(value: string): void {
    this.term.set(value.trim());
    void this.list.load();
  }

  protected async remove(p: AdminProduct): Promise<void> {
    if (!confirm(`Excluir "${p.name}"? Se ele já teve vendas, só sai da loja e o histórico fica.`)) return;
    try {
      const r = await firstValueFrom(this.api.deleteProduct(p.id));
      this.message.set({ ok: true, text: r.archived ? `"${p.name}" tinha vendas: foi tirado da loja, mas continua no histórico.` : `"${p.name}" excluído.` });
      await this.list.load(true);
    } catch (e) {
      this.message.set({ ok: false, text: apiMessage(e) });
    }
  }
}
