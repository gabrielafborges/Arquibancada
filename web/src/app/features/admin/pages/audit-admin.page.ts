import { DatePipe, JsonPipe } from '@angular/common';
import { Component, inject } from '@angular/core';
import { AdminApiService } from '../services/admin-api.service';
import { loader } from '../services/loader';

const ACTION_LABEL: Partial<Record<string, string>> = {
  'product.create': 'Criou produto',
  'product.update': 'Editou produto',
  'product.delete': 'Excluiu produto',
  'product.archive': 'Tirou produto da loja',
  'coupon.create': 'Criou cupom',
  'coupon.update': 'Editou cupom',
  'coupon.delete': 'Excluiu cupom',
  'coupon.archive': 'Desativou cupom',
  'order.status': 'Mudou status do pedido',
  'user.block': 'Bloqueou usuário',
  'user.unblock': 'Desbloqueou usuário',
};

@Component({
  selector: 'app-audit-admin-page',
  imports: [DatePipe, JsonPipe],
  template: `
    <header class="admin-head"><h1>Auditoria</h1></header>
    <p class="hint">Toda alteração feita no painel fica registrada aqui, com quem fez e quando. Ninguém edita este registro pelo site.</p>
    @switch (list.state()) {
      @case ('loading') { <div class="skeleton" style="height: 220px; border-radius: 18px"></div> }
      @case ('error') { <div class="state-box" role="alert">{{ list.error() }} <button class="btn btn-quiet btn-sm" type="button" (click)="list.load()">Tentar de novo</button></div> }
      @default {
        @if (list.data()?.length) {
          <div class="table-wrap">
            <table class="table">
              <thead><tr><th>Quando</th><th>Quem</th><th>Ação</th><th>Detalhes</th></tr></thead>
              <tbody>
                @for (a of list.data(); track a.id) {
                  <tr>
                    <td>{{ a.createdAt | date: 'dd/MM HH:mm:ss' }}</td>
                    <td>{{ a.actorName ?? 'Sistema' }}</td>
                    <td>{{ labels[a.action] ?? a.action }}</td>
                    <td class="details">{{ a.details | json }}</td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        } @else {
          <div class="state-box">Nada registrado ainda.</div>
        }
      }
    }
  `,
  styles: `.details { max-width: 420px; overflow: hidden; text-overflow: ellipsis; font-family: ui-monospace, monospace; font-size: 12px; color: var(--text-3); }`,
})
export class AuditAdminPage {
  private readonly api = inject(AdminApiService);
  protected readonly labels = ACTION_LABEL;
  protected readonly list = loader(() => this.api.audit());

  constructor() {
    void this.list.load();
  }
}
