import { Component, inject } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { AuthService } from '@core/auth/auth.service';

@Component({
  selector: 'app-admin-shell',
  imports: [RouterOutlet, RouterLink, RouterLinkActive],
  template: `
    <div class="shell">
      <aside class="side glass">
        <p class="eyebrow">Painel de Admin.</p>
        <nav aria-label="Administração">
          @for (l of links; track l.path) {
            <a [routerLink]="l.path" routerLinkActive="on" [routerLinkActiveOptions]="{ exact: l.exact }">{{ l.label }}</a>
          }
        </nav>
        <p class="who hint">{{ auth.user()?.name }}<br />Sessão com 2FA</p>
      </aside>
      <section class="content"><router-outlet /></section>
    </div>
  `,
  styles: `
    .shell {
      display: grid;
      grid-template-columns: 220px 1fr;
      gap: var(--space-5);
      width: min(100% - 2 * var(--space-4), 1400px);
      margin: 0 auto;
      padding: calc(var(--header-h) + var(--back-h, 0px) + var(--space-6)) 0 var(--space-8);
      min-height: 100svh;
    }
    .side { position: sticky; top: calc(var(--header-h) + var(--space-5)); align-self: start; padding: var(--space-4); border-radius: var(--radius); }
    nav { display: grid; gap: 2px; margin: var(--space-2) 0 var(--space-4); }
    nav a { padding: 9px 12px; border-radius: var(--radius-sm); color: var(--text-2); text-decoration: none; font-size: 14px; }
    nav a:hover { background: var(--surface); color: var(--text); }
    nav a.on { background: var(--accent); color: var(--on-accent); }
    .who { margin: 0; line-height: 1.5; }
    .content { min-width: 0; }
    @media (max-width: 860px) {
      .shell { grid-template-columns: 1fr; }
      .side { position: static; }
      nav { display: flex; overflow-x: auto; }
      nav a { white-space: nowrap; }
      .who { display: none; }
    }
  `,
})
export class AdminShellComponent {
  protected readonly auth = inject(AuthService);
  protected readonly links = [
    { path: '/admin', label: 'Visão geral', exact: true },
    { path: '/admin/pedidos', label: 'Pedidos', exact: false },
    { path: '/admin/produtos', label: 'Produtos', exact: false },
    { path: '/admin/cupons', label: 'Cupons', exact: false },
    { path: '/admin/usuarios', label: 'Usuários', exact: false },
    { path: '/admin/auditoria', label: 'Auditoria', exact: false },
  ];
}
