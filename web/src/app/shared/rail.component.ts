import { afterNextRender, Component, DestroyRef, ElementRef, inject, input, signal, viewChild } from '@angular/core';

let nextId = 0;

/**
 * Fileira que rola para o lado, com setas (no estilo dos carrosséis de sites de futebol).
 * No celular rola com o dedo; no computador, pelas setas ou pelo teclado (a fileira recebe foco).
 * Quem usa define a largura dos itens com --rail-item e põe scroll-snap-align nos próprios itens.
 */
@Component({
  selector: 'app-rail',
  template: `
    <div class="head">
      <h2 [id]="headingId">{{ heading() }}</h2>
      <div class="ctrl">
        <ng-content select="[railExtra]" />
        <button class="arrow" type="button" (click)="go(-1)" [disabled]="atStart()" aria-label="Voltar">
          <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" /></svg>
        </button>
        <button class="arrow" type="button" (click)="go(1)" [disabled]="atEnd()" aria-label="Avançar">
          <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M9 5l7 7-7 7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" /></svg>
        </button>
      </div>
    </div>
    <div #track class="track" role="region" tabindex="0" [attr.aria-labelledby]="headingId" (scroll)="update()">
      <ng-content />
    </div>
  `,
  styles: `
    :host { display: block; }
    .head { display: flex; align-items: center; justify-content: space-between; gap: var(--space-4); margin-bottom: var(--space-4); }
    h2 { margin: 0; font-size: clamp(1.4rem, 2.6vw, 2rem); font-weight: var(--display-weight); font-stretch: var(--display-stretch); letter-spacing: -0.01em; line-height: 1; text-transform: uppercase; }
    .ctrl { display: flex; align-items: center; gap: var(--space-2); }
    .arrow { display: grid; place-items: center; width: 36px; height: 36px; border: 1px solid var(--line-strong); border-radius: 50%; background: transparent; color: var(--text); cursor: pointer; transition: background-color var(--dur-hover) ease, transform var(--dur-press) var(--ease-out); }
    .arrow:disabled { opacity: 0.35; cursor: default; }
    .arrow:not(:disabled):active { transform: scale(0.94); }
    .track {
      display: grid;
      grid-auto-flow: column;
      grid-auto-columns: min(var(--rail-item, 260px), 86%);
      gap: var(--space-4);
      overflow-x: auto;
      overscroll-behavior-x: contain;
      scroll-snap-type: x mandatory;
      scrollbar-width: none;
      border-radius: var(--radius);
    }
    .track::-webkit-scrollbar { display: none; }
    @media (hover: hover) and (pointer: fine) {
      .arrow:not(:disabled):hover { background: var(--surface-3); }
    }
    @media (max-width: 560px) {
      .arrow { display: none; }
    }
  `,
})
export class RailComponent {
  readonly heading = input.required<string>();
  protected readonly headingId = `rail-${++nextId}`;
  private readonly track = viewChild.required<ElementRef<HTMLElement>>('track');
  protected readonly atStart = signal(true);
  protected readonly atEnd = signal(false);

  constructor() {
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      this.update();
      const observer = new ResizeObserver(() => this.update());
      observer.observe(this.track().nativeElement);
      destroyRef.onDestroy(() => observer.disconnect());
    });
  }

  protected update(): void {
    const el = this.track().nativeElement;
    this.atStart.set(el.scrollLeft <= 4);
    this.atEnd.set(el.scrollLeft + el.clientWidth >= el.scrollWidth - 4);
  }

  protected go(direction: 1 | -1): void {
    const el = this.track().nativeElement;
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    el.scrollBy({ left: direction * el.clientWidth * 0.85, behavior: reduce ? 'auto' : 'smooth' });
  }
}
