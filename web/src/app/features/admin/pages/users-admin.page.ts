import { DatePipe } from '@angular/common';
import { Component, inject, signal } from '@angular/core';
import { apiMessage } from '@core/http/api-error';
import { firstValueFrom } from 'rxjs';
import { AdminApiService, type AdminUser } from '../services/admin-api.service';
import { loader } from '../services/loader';

@Component({
  selector: 'app-users-admin-page',
  imports: [DatePipe],
  template: `
    <header class="admin-head"><h1>Usuários</h1></header>
    <form class="toolbar" (submit)="$event.preventDefault(); search(q.value)" role="search">
      <input #q class="input" type="search" placeholder="Nome ou e-mail" maxlength="80" aria-label="Buscar usuário" />
      <button class="btn btn-quiet btn-sm" type="submit">Buscar</button>
    </form>
    <p class="hint">Aqui só dá para bloquear ou desbloquear. Ninguém vira administrador pelo site.</p>
    @if (message(); as m) {
      <p class="alert" [class.alert-ok]="m.ok" [class.alert-error]="!m.ok" role="status">{{ m.text }}</p>
    }
    @switch (list.state()) {
      @case ('loading') { <div class="skeleton" style="height: 220px; border-radius: 18px"></div> }
      @case ('error') { <div class="state-box" role="alert">{{ list.error() }} <button class="btn btn-quiet btn-sm" type="button" (click)="list.load()">Tentar de novo</button></div> }
      @default {
        @if (list.data()?.length) {
          <div class="table-wrap">
            <table class="table">
              <thead><tr><th>Nome</th><th>E-mail</th><th>Papel</th><th>Desde</th><th class="num">Pedidos</th><th>Situação</th><th></th></tr></thead>
              <tbody>
                @for (u of list.data(); track u.id) {
                  <tr>
                    <td>{{ u.name }}</td>
                    <td>{{ u.email }}</td>
                    <td>{{ u.role === 'admin' ? 'Administrador' : 'Cliente' }}</td>
                    <td>{{ u.createdAt | date: 'dd/MM/yyyy' }}</td>
                    <td class="num">{{ u.orderCount }}</td>
                    <td>{{ u.blockedAt ? 'Bloqueado' : u.emailVerified ? 'Ativo' : 'E-mail não confirmado' }}</td>
                    <td class="num">
                      @if (u.role !== 'admin') {
                        <button class="btn btn-sm" [class.btn-danger]="!u.blockedAt" [class.btn-quiet]="u.blockedAt" type="button" (click)="toggle(u)">
                          {{ u.blockedAt ? 'Desbloquear' : 'Bloquear' }}
                        </button>
                      }
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        } @else {
          <div class="state-box">Nenhum usuário encontrado.</div>
        }
      }
    }
  `,
})
export class UsersAdminPage {
  private readonly api = inject(AdminApiService);
  private readonly term = signal('');
  protected readonly list = loader(() => this.api.users(this.term()));
  protected readonly message = signal<{ ok: boolean; text: string } | null>(null);

  constructor() {
    void this.list.load();
  }

  protected search(v: string): void {
    this.term.set(v.trim());
    void this.list.load();
  }

  protected async toggle(u: AdminUser): Promise<void> {
    const block = !u.blockedAt;
    if (block && !confirm(`Bloquear ${u.name}? A pessoa é desconectada na hora e não consegue mais entrar.`)) return;
    try {
      await firstValueFrom(this.api.setBlocked(u.id, block));
      this.message.set({ ok: true, text: `${u.name} ${block ? 'bloqueado' : 'desbloqueado'}.` });
      await this.list.load(true);
    } catch (e) {
      this.message.set({ ok: false, text: apiMessage(e) });
    }
  }
}
