import { DOCUMENT, Location } from '@angular/common';
import { Component, computed, effect, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRouteSnapshot, NavigationEnd, Router } from '@angular/router';
import { filter } from 'rxjs';

/** Altura da faixa do botão logo abaixo do cabeçalho (as páginas descem esse tanto quando ele aparece). */
const BAR_HEIGHT = '48px';

/**
 * Botão "Voltar" numa faixa logo abaixo do cabeçalho. Volta para a página anterior do site; na primeira
 * página visitada não há para onde voltar, a não ser que a rota diga um destino (data.backTo, ex.: produto
 * volta para a loja). Some nas rotas com data.backButton = false (capa, entrar, criar conta...).
 */
@Component({
  selector: 'app-back-button',
  template: `
    @if (visible()) {
      <div class="container bar">
        <button class="back" type="button" (click)="back()">
          <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" /></svg>
          Voltar
        </button>
      </div>
    }
  `,
  styles: `
    :host { position: absolute; top: var(--header-h); left: 0; right: 0; z-index: 30; pointer-events: none; }
    .bar { display: flex; align-items: flex-end; height: ${BAR_HEIGHT}; }
    .back {
      pointer-events: auto;
      display: inline-flex; align-items: center; gap: 4px; height: 34px; padding: 0 var(--space-3) 0 var(--space-2);
      border: 1px solid var(--line-strong); border-radius: 999px; background: var(--bg); color: var(--text);
      font: inherit; font-size: 14px; font-weight: 700; cursor: pointer;
      transition: background-color var(--dur-calm) var(--ease-calm), transform var(--dur-calm) var(--ease-calm);
    }
    @media (hover: hover) and (pointer: fine) {
      .back:hover { background: var(--surface); transform: translateX(-2px); }
    }
    @media (prefers-reduced-motion: reduce) { .back { transition: none; } }
  `,
})
export class BackButtonComponent {
  private readonly location = inject(Location);
  private readonly router = inject(Router);
  /** Posição da primeira página do site nesta aba; voltar antes dela sairia do site. */
  private first: number | null = null;
  private readonly hasHistory = signal(false);
  private readonly route = signal<{ hidden: boolean; backTo: string | null }>({ hidden: true, backTo: null });
  protected readonly visible = computed(() => !this.route().hidden && (this.hasHistory() || !!this.route().backTo));

  constructor() {
    const root = inject(DOCUMENT).documentElement;
    effect(() => root.style.setProperty('--back-h', this.visible() ? BAR_HEIGHT : '0px'));

    this.router.events
      .pipe(
        filter((e) => e instanceof NavigationEnd),
        takeUntilDestroyed(),
      )
      .subscribe(() => {
        // Com canceledNavigationResolution: 'computed', o roteador grava a posição da página no histórico.
        const page = Number((this.location.getState() as { ɵrouterPageId?: number } | null)?.ɵrouterPageId ?? 0);
        this.first ??= page;
        this.hasHistory.set(page > this.first);
        let snap: ActivatedRouteSnapshot = this.router.routerState.snapshot.root;
        while (snap.firstChild) snap = snap.firstChild;
        this.route.set({ hidden: snap.data['backButton'] === false, backTo: (snap.data['backTo'] as string | undefined) ?? null });
      });
  }

  protected back(): void {
    const backTo = this.route().backTo;
    if (this.hasHistory()) this.location.back();
    else if (backTo) void this.router.navigateByUrl(backTo);
  }
}
