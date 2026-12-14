import { afterNextRender, Component, computed, DestroyRef, inject, input, signal } from '@angular/core';
import type { ClubBadge } from '@core/football/football.models';
import { ClubCrestComponent } from '@shared/club-crest.component';

export interface IntroCounter {
  value: number;
  suffix?: string;
  label: string;
}

/** Luminância relativa (0 = preto, 1 = branco) de uma cor #RRGGBB. */
function luminance(hex: string): number {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex);
  if (!m) return 0.5;
  const [r, g, b] = [0, 2, 4].map((i) => {
    const c = parseInt(m[1]!.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

const INTRO_MS = 1300;
const COUNT_MS = 900;

/**
 * Abertura do clube, tocada ao abrir a página: faixas nas cores do clube cruzam o palco,
 * o nome surge enorme ao fundo, o escudo entra na frente das letras e os números contam até o valor.
 * Tudo em CSS (sem vídeo para baixar). Com "reduzir movimento" ligado, mostra direto o quadro final.
 */
@Component({
  selector: 'app-club-intro',
  imports: [ClubCrestComponent],
  template: `
    @for (run of [run()]; track run) {
      <div
        class="intro"
        [style.--c1]="club().primaryColor"
        [style.--c2]="club().secondaryColor"
        [style.--glow]="glow()"
        [style.--len]="name().length"
        aria-hidden="true"
      >
        <div class="streaks"><i></i><i></i><i></i></div>
        <p class="name">{{ name() }}</p>
        <div class="crest">
          <app-club-crest [club]="club()" [size]="300" [showStar]="false" />
        </div>
      </div>
    }
    <dl class="counters">
      @for (c of counters(); track c.label; let i = $index) {
        <div [style.--i]="i">
          <dd>{{ shown()[i] ?? c.value }}{{ c.suffix ?? '' }}</dd>
          <dt>{{ c.label }}</dt>
        </div>
      }
    </dl>
    <button class="replay" type="button" (click)="replay()">
      <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M4 12a8 8 0 1 0 2.6-5.9M4 4v5h5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" /></svg>
      Rever abertura
    </button>
  `,
  styles: `
    :host { position: relative; display: block; overflow: hidden; container-type: inline-size; }
    .intro { position: relative; display: grid; place-items: center; height: clamp(300px, 48cqi, 600px); }

    /* Brilho da cor do clube atrás do escudo */
    .intro::before { content: ''; position: absolute; inset: 0; background: radial-gradient(ellipse 36% 64% at 50% 56%, color-mix(in srgb, var(--glow) 55%, transparent) 0, transparent 70%); animation: fade 900ms var(--ease-out) 700ms both; }

    /* Faixas: cruzam o palco na diagonal, como uma linha de corrida */
    .streaks { position: absolute; inset: 0; overflow: hidden; pointer-events: none; }
    .streaks i { position: absolute; top: 50%; left: -30%; width: 160%; height: 22px; border-radius: 11px; transform-origin: center; opacity: 0; animation: streak 1100ms cubic-bezier(0.65, 0, 0.35, 1) both; }
    .streaks i:nth-child(1) { margin-top: -40px; background: linear-gradient(90deg, transparent, var(--c1), transparent); }
    .streaks i:nth-child(2) { margin-top: -4px; height: 10px; background: linear-gradient(90deg, transparent, var(--c2), transparent); animation-delay: 90ms; }
    .streaks i:nth-child(3) { margin-top: 26px; height: 4px; background: linear-gradient(90deg, transparent, var(--accent), transparent); animation-delay: 170ms; }

    /* Nome gigante ao fundo: o tamanho cabe na largura conforme o número de letras */
    .name { position: absolute; inset: auto 0 27%; margin: 0; text-align: center; white-space: nowrap; font-family: var(--font-display); font-weight: var(--display-weight); font-stretch: var(--display-stretch); font-size: min(15rem, calc(92cqi / (var(--len) * 0.86))); line-height: 0.9; letter-spacing: -0.02em; text-transform: uppercase;
      background: linear-gradient(180deg, #ffffff 0%, color-mix(in srgb, var(--glow) 30%, #ffffff) 100%); -webkit-background-clip: text; background-clip: text; color: transparent;
      animation: rise 800ms var(--ease-out) 450ms both; }

    /* Escudo na frente das letras */
    .crest { position: relative; z-index: 1; width: clamp(150px, 26cqi, 300px); margin-top: 6%; aspect-ratio: 1; filter: drop-shadow(0 24px 32px rgba(0, 0, 0, 0.55)); animation: crest 700ms var(--ease-out) 850ms both; }
    .crest app-club-crest { width: 100%; height: 100%; }
    .crest ::ng-deep .crest { width: 100% !important; height: 100% !important; }

    .counters { position: absolute; right: max(var(--space-5), calc((100% - var(--container)) / 2)); bottom: var(--space-4); z-index: 2; display: flex; gap: var(--space-6); margin: 0; }
    .counters div { display: grid; justify-items: end; animation: up 500ms var(--ease-out) calc(1100ms + var(--i) * 90ms) both; }
    .counters dd { margin: 0; font-size: clamp(1.6rem, 3.4cqi, 2.6rem); font-weight: var(--display-weight); font-stretch: var(--display-stretch); line-height: 1; font-variant-numeric: tabular-nums; }
    .counters dt { font-size: 12px; font-weight: 600; color: var(--text-3); text-align: right; }

    .replay { position: absolute; top: var(--space-4); right: max(var(--space-5), calc((100% - var(--container)) / 2)); z-index: 2; display: inline-flex; align-items: center; gap: 6px; min-height: 36px; padding: 0 14px; border: 1px solid var(--line-strong); border-radius: var(--radius-pill); background: color-mix(in srgb, var(--bg) 70%, transparent); color: var(--text-2); font-size: 13px; font-weight: 600; cursor: pointer; transition: color var(--dur-hover) ease, border-color var(--dur-hover) ease; }

    @keyframes streak {
      0% { opacity: 0; transform: translateX(-60%) rotate(-8deg); }
      25% { opacity: 1; }
      100% { opacity: 0; transform: translateX(60%) rotate(-8deg); }
    }
    @keyframes rise { from { opacity: 0; transform: translateY(18%) scale(1.06); clip-path: inset(0 0 100% 0); } to { opacity: 1; transform: none; clip-path: inset(0 0 0 0); } }
    @keyframes crest { from { opacity: 0; transform: translateY(40px) scale(0.82); } to { opacity: 1; transform: none; } }
    @keyframes up { from { opacity: 0; transform: translateY(12px); } to { opacity: 1; transform: none; } }
    @keyframes fade { from { opacity: 0; } to { opacity: 1; } }

    @media (hover: hover) and (pointer: fine) {
      .replay:hover { color: var(--text); border-color: var(--text-3); }
    }
    @media (max-width: 700px) {
      .intro { height: 300px; }
      .name { bottom: 24%; }
      .counters { position: static; justify-content: space-between; gap: var(--space-3); padding: 0 var(--space-5) var(--space-4); }
      .counters div { justify-items: start; }
      .counters dt { text-align: left; }
      .replay { top: var(--space-3); min-height: 32px; padding: 0 10px; font-size: 12px; }
    }
    @media (prefers-reduced-motion: reduce) {
      .intro::before, .streaks i, .name, .crest, .counters div { animation: none; }
      .streaks { display: none; }
    }
  `,
})
export class ClubIntroComponent {
  readonly club = input.required<ClubBadge>();
  readonly counters = input<IntroCounter[]>([]);

  protected readonly run = signal(0);
  /** Valores exibidos durante a contagem; vazio = valor final. */
  protected readonly shown = signal<(number | undefined)[]>([]);
  protected readonly name = computed(() => this.club().shortName.toLocaleUpperCase('pt-BR'));
  /** Cor do brilho: a primária, ou a secundária se a primária for escura demais para aparecer no palco. */
  protected readonly glow = computed(() => {
    const { primaryColor: p, secondaryColor: s } = this.club();
    return luminance(p) < 0.015 && luminance(s) > luminance(p) ? s : p;
  });

  private frame = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    afterNextRender(() => this.count());
    inject(DestroyRef).onDestroy(() => this.stop());
  }

  protected replay(): void {
    this.run.update((n) => n + 1);
    this.count();
  }

  /** Conta de 0 até o valor de cada número, depois que o escudo entra. */
  private count(): void {
    this.stop();
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
      this.shown.set([]);
      return;
    }
    const targets = this.counters().map((c) => c.value);
    this.shown.set(targets.map(() => 0));
    this.timer = setTimeout(() => {
      const start = performance.now();
      const tick = (now: number) => {
        const t = Math.min(1, (now - start) / COUNT_MS);
        const eased = 1 - (1 - t) ** 3;
        this.shown.set(targets.map((v) => Math.round(v * eased)));
        if (t < 1) this.frame = requestAnimationFrame(tick);
      };
      this.frame = requestAnimationFrame(tick);
    }, INTRO_MS);
  }

  private stop(): void {
    cancelAnimationFrame(this.frame);
    clearTimeout(this.timer);
  }
}
