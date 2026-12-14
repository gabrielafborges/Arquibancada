import { Location } from '@angular/common';
import { Component, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router } from '@angular/router';
import { filter } from 'rxjs';

/**
 * Botão flutuante "Voltar": aparece depois da primeira navegação dentro do site
 * e leva à página anterior. Na primeira página visitada não há para onde voltar.
 */
@Component({
  selector: 'app-back-button',
  template: `
    @if (canGoBack()) {
      <button class="back" type="button" (click)="back()">
        <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" /></svg>
        Voltar
      </button>
    }
  `,
  styles: `
    .back {
      position: fixed; left: clamp(16px, 2.5vw, 40px); bottom: clamp(16px, 3vh, 28px); z-index: 40;
      display: inline-flex; align-items: center; gap: 6px; height: 44px; padding: 0 var(--space-4) 0 var(--space-3);
      border: 1px solid var(--line-strong); border-radius: 999px; background: var(--bg); color: var(--text);
      font: inherit; font-size: 14px; font-weight: 700; cursor: pointer;
      box-shadow: 0 6px 20px rgb(11 15 25 / 0.14);
      transition: background-color var(--dur-calm) var(--ease-calm), box-shadow var(--dur-calm) var(--ease-calm), transform var(--dur-calm) var(--ease-calm);
      animation: show var(--dur-calm) var(--ease-calm);
    }
    @media (hover: hover) and (pointer: fine) {
      .back:hover { background: var(--surface); box-shadow: 0 10px 26px rgb(11 15 25 / 0.18); transform: translateX(-2px); }
    }
    @keyframes show { from { opacity: 0; transform: translateY(8px); } }
    @media (prefers-reduced-motion: reduce) { .back { animation: none; transition: none; } }
  `,
})
export class BackButtonComponent {
  private readonly location = inject(Location);
  /** Posição da primeira página do site nesta aba; voltar antes dela sairia do site. */
  private first: number | null = null;
  protected readonly canGoBack = signal(false);

  constructor() {
    inject(Router)
      .events.pipe(
        filter((e) => e instanceof NavigationEnd),
        takeUntilDestroyed(),
      )
      .subscribe(() => {
        // Com canceledNavigationResolution: 'computed', o roteador grava a posição da página no histórico.
        const page = Number((this.location.getState() as { ɵrouterPageId?: number } | null)?.ɵrouterPageId ?? 0);
        this.first ??= page;
        this.canGoBack.set(page > this.first);
      });
  }

  protected back(): void {
    this.location.back();
  }
}
