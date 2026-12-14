import { afterNextRender, Component, computed, DestroyRef, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FootballApiService } from '@core/football/football-api.service';
import type { ClubBadge } from '@core/football/football.models';
import { ClubCrestComponent } from '@shared/club-crest.component';
import { catchError, of } from 'rxjs';

const COLUMNS = 5;
const PER_COLUMN = 6;
const INTRO_MS = 1400;
const COUNT_MS = 1000;

/**
 * Abertura do Brasileirão ao lado dos formulários de conta: um paredão de escudos subindo e
 * descendo devagar, faixas verde, amarela e azul cruzando a tela, o nome do campeonato surgindo
 * enorme e os números contando. Tudo em CSS; com "reduzir movimento", mostra o quadro final parado.
 */
@Component({
  selector: 'app-brasileirao-showcase',
  imports: [ClubCrestComponent],
  template: `
    <div class="show" aria-hidden="true">
      <div class="wall">
        @for (col of columns(); track $index; let i = $index) {
          <div class="col" [class.down]="i % 2 === 1" [style.--dur]="48 + i * 9 + 's'">
            <div class="track">
              @for (c of col; track $index) {
                <app-club-crest [club]="c" [size]="80" [showStar]="false" />
              }
            </div>
          </div>
        }
      </div>
      <div class="streaks"><i></i><i></i><i></i></div>
      <div class="copy">
        <p class="kicker">Campeonato Brasileiro · Série A</p>
        <p class="word">Brasileirão</p>
        <dl class="counters">
          @for (c of counters; track c.label; let i = $index) {
            <div [style.--i]="i">
              <dd>{{ shown()[i] ?? c.value }}</dd>
              <dt>{{ c.label }}</dt>
            </div>
          }
        </dl>
      </div>
    </div>
  `,
  styles: `
    :host { position: relative; display: block; overflow: hidden; container-type: inline-size; background: var(--stage-bg); color: #fff; }
    .show { position: absolute; inset: 0; }

    /* Paredão de escudos: colunas que sobem e descem sem parar, apagadas para não roubar a cena */
    .wall { position: absolute; inset: -10% -6%; display: grid; grid-template-columns: repeat(5, 1fr); gap: 4cqi; transform: rotate(-8deg); opacity: 0; animation: fade 1200ms var(--ease-out) 200ms both; }
    .col { overflow: visible; }
    .track { display: grid; justify-items: center; gap: 4cqi; animation: drift var(--dur) linear infinite; }
    .col.down .track { animation-direction: reverse; }
    .track app-club-crest { width: clamp(48px, 9cqi, 96px); aspect-ratio: 1; opacity: 0.22; filter: grayscale(0.35); }
    .track ::ng-deep .crest { width: 100% !important; height: 100% !important; }

    /* Escurece o paredão embaixo, onde fica o texto */
    .show::after { content: ''; position: absolute; inset: 0; background: linear-gradient(180deg, color-mix(in srgb, var(--stage-bg) 10%, transparent) 0%, color-mix(in srgb, var(--stage-bg) 55%, transparent) 45%, var(--stage-bg) 92%); pointer-events: none; }

    /* Faixas nas cores da bandeira */
    .streaks { position: absolute; inset: 0; z-index: 1; overflow: hidden; pointer-events: none; }
    .streaks i { position: absolute; top: 58%; left: -30%; width: 160%; height: 22px; border-radius: 11px; opacity: 0; animation: streak 1200ms cubic-bezier(0.65, 0, 0.35, 1) both; }
    .streaks i:nth-child(1) { margin-top: -40px; background: linear-gradient(90deg, transparent, #12a150, transparent); }
    .streaks i:nth-child(2) { margin-top: -4px; height: 10px; background: linear-gradient(90deg, transparent, var(--accent), transparent); animation-delay: 100ms; }
    .streaks i:nth-child(3) { margin-top: 26px; height: 4px; background: linear-gradient(90deg, transparent, #2f6bff, transparent); animation-delay: 190ms; }

    .copy { position: absolute; inset: auto 0 0; z-index: 2; padding: 0 7cqi 8cqi; }
    .kicker { margin: 0 0 var(--space-2); font-size: 13px; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase; color: var(--accent); animation: up 500ms var(--ease-out) 500ms both; }
    .word { margin: 0; white-space: nowrap; font-family: var(--font-display); font-weight: var(--display-weight); font-stretch: var(--display-stretch); font-size: min(8rem, 7.6cqi); line-height: 0.9; letter-spacing: -0.02em; text-transform: uppercase;
      background: linear-gradient(180deg, #ffffff 30%, #c9cfdb 100%); -webkit-background-clip: text; background-clip: text; color: transparent;
      padding-block: 0.06em 0.04em; animation: rise 850ms var(--ease-out) 550ms both; }

    .counters { display: flex; gap: 6cqi; margin: var(--space-5) 0 0; }
    .counters div { display: grid; animation: up 500ms var(--ease-out) calc(1150ms + var(--i) * 90ms) both; }
    .counters dd { margin: 0; font-size: clamp(1.5rem, 4cqi, 2.5rem); font-weight: var(--display-weight); font-stretch: var(--display-stretch); line-height: 1; font-variant-numeric: tabular-nums; }
    .counters dt { order: 2; font-size: 12px; font-weight: 600; color: #aab2c2; }

    @keyframes drift { from { transform: translateY(0); } to { transform: translateY(-50%); } }
    @keyframes streak {
      0% { opacity: 0; transform: translateX(-60%) rotate(-8deg); }
      25% { opacity: 1; }
      100% { opacity: 0; transform: translateX(60%) rotate(-8deg); }
    }
    @keyframes rise { from { opacity: 0; transform: translateY(18%) scale(1.04); clip-path: inset(0 0 100% 0); } to { opacity: 1; transform: none; clip-path: inset(0 0 0 0); } }
    @keyframes up { from { opacity: 0; transform: translateY(12px); } to { opacity: 1; transform: none; } }
    @keyframes fade { from { opacity: 0; } to { opacity: 1; } }

    @media (prefers-reduced-motion: reduce) {
      .wall, .track, .kicker, .word, .counters div { animation: none; }
      .wall { opacity: 1; }
      .streaks { display: none; }
    }
  `,
})
export class BrasileiraoShowcaseComponent {
  private readonly clubs = toSignal(inject(FootballApiService).clubs$.pipe(catchError(() => of([] as ClubBadge[]))), {
    initialValue: [] as ClubBadge[],
  });

  /** Escudos repartidos em colunas; cada coluna vem repetida para a rolagem emendar sem salto. */
  protected readonly columns = computed(() => {
    const withLogo = this.clubs().filter((c) => c.logoUrl).slice(0, COLUMNS * PER_COLUMN);
    if (!withLogo.length) return [];
    return Array.from({ length: COLUMNS }, (_, i) => {
      const col = Array.from({ length: PER_COLUMN }, (_, j) => withLogo[(i * PER_COLUMN + j) % withLogo.length]!);
      return [...col, ...col];
    });
  });

  protected readonly counters = [
    { value: 20, label: 'clubes' },
    { value: 38, label: 'rodadas' },
    { value: 380, label: 'jogos por edição' },
  ];
  /** Valores exibidos durante a contagem; vazio = valor final. */
  protected readonly shown = signal<(number | undefined)[]>([]);

  private frame = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    afterNextRender(() => this.count());
    inject(DestroyRef).onDestroy(() => {
      cancelAnimationFrame(this.frame);
      clearTimeout(this.timer);
    });
  }

  private count(): void {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const targets = this.counters.map((c) => c.value);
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
}
