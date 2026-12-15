import { DatePipe } from '@angular/common';
import { Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { MatchSide, MatchSummary } from '@core/football/football.models';
import { SideCrestComponent } from './side-crest.component';

const NEUTRAL = '#334155';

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

/**
 * Jogo em faixa larga e escura: as cores dos dois clubes ao fundo (mandante à esquerda), com os escudos
 * grandes e apagados; horário à esquerda, confronto com o placar no meio e a situação logo abaixo.
 */
@Component({
  selector: 'app-fixture-band',
  imports: [RouterLink, DatePipe, SideCrestComponent],
  template: `
    @let m = match();
    <a class="band" [routerLink]="['/jogos', m.id]" [attr.aria-label]="label(m)" [style.--home]="color(m.home)" [style.--away]="color(m.away)">
      <span class="art" aria-hidden="true">
        <span class="ghost home"><app-side-crest [side]="m.home" [size]="200" /></span>
        <span class="ghost away"><app-side-crest [side]="m.away" [size]="200" /></span>
      </span>

      <span class="when">
        <b>{{ m.date | date: 'HH:mm' }}</b>
        @if (showDate()) {
          <small>{{ m.date | date: 'EEE, dd/MM' }}</small>
        }
      </span>

      <span class="comp"><i></i>Série A</span>

      <span class="match">
        <span class="teams">
          <span class="team">
            <app-side-crest [side]="m.home" [size]="34" />
            <strong>{{ name(m.home) }}</strong>
            @if (hasScore(m)) {
              <b class="side-score">{{ m.home.score }}</b>
            }
          </span>
          @if (hasScore(m)) {
            <span class="score">{{ m.home.score }}<em>x</em>{{ m.away.score }}</span>
          } @else {
            <span class="vs">x</span>
          }
          <span class="team">
            <strong>{{ name(m.away) }}</strong>
            <app-side-crest [side]="m.away" [size]="34" />
            @if (hasScore(m)) {
              <b class="side-score">{{ m.away.score }}</b>
            }
          </span>
        </span>
        <span class="status" [class.live]="m.state === 'ao_vivo'" [class.done]="m.state === 'encerrado'">
          @switch (m.state) {
            @case ('ao_vivo') {
              <i></i>Ao vivo{{ m.clock ? ' · ' + m.clock : '' }}
            }
            @case ('encerrado') {
              Encerrado
            }
            @default {
              Agendado
            }
          }
        </span>
        @if (m.venue) {
          <small class="venue">{{ m.venue.name }}{{ m.venue.city ? ' · ' + m.venue.city : '' }}</small>
        }
      </span>

      <span class="cta" aria-hidden="true">
        Ficha do jogo
        <svg viewBox="0 0 24 24" width="16" height="16"><path d="M9 5l7 7-7 7" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" /></svg>
      </span>
    </a>
  `,
  styles: `
    :host { display: block; }
    .band {
      position: relative; isolation: isolate; overflow: hidden;
      display: grid; grid-template-columns: 112px 108px minmax(0, 1fr) 148px; align-items: center; gap: var(--space-4);
      min-height: 104px; padding: var(--space-3) var(--space-3) var(--space-3) var(--space-5);
      border-radius: var(--radius-lg); color: #fff; text-decoration: none;
      background:
        repeating-linear-gradient(115deg, rgba(255, 255, 255, 0.035) 0 2px, transparent 2px 16px),
        linear-gradient(90deg,
          color-mix(in srgb, var(--home) 72%, #05070d) 0%,
          color-mix(in srgb, var(--home) 30%, #070b14) 34%,
          #0a0f1c 50%,
          color-mix(in srgb, var(--away) 30%, #070b14) 66%,
          color-mix(in srgb, var(--away) 72%, #05070d) 100%);
    }
    /* Escudos grandes e apagados atrás de cada lado */
    .art { position: absolute; inset: 0; z-index: -1; pointer-events: none; }
    .ghost { position: absolute; top: 50%; opacity: 0.16; filter: grayscale(0.2); transition: transform var(--dur-calm-img) var(--ease-calm), opacity var(--dur-calm) var(--ease-calm); }
    .ghost.home { left: 26%; transform: translate(-50%, -50%) rotate(-10deg); }
    .ghost.away { left: 74%; transform: translate(-50%, -50%) rotate(10deg); }
    .band::after { content: ''; position: absolute; inset: 0; z-index: -1; background: linear-gradient(180deg, rgba(255, 255, 255, 0.06), transparent 40%, rgba(0, 0, 0, 0.25)); }

    .when { display: grid; gap: 2px; }
    .when b { font-family: var(--font-display); font-size: 30px; font-weight: var(--display-weight); font-stretch: var(--display-stretch); line-height: 1; letter-spacing: -0.02em; font-variant-numeric: tabular-nums; }
    .when small { font-size: 12px; font-weight: 600; color: rgba(255, 255, 255, 0.7); text-transform: capitalize; }

    .comp { display: inline-flex; align-items: center; gap: 6px; font-size: 12px; font-weight: 800; letter-spacing: 0.06em; text-transform: uppercase; color: rgba(255, 255, 255, 0.82); }
    .comp i { width: 7px; height: 7px; border-radius: 50%; background: var(--accent); }

    .match { display: grid; justify-items: center; gap: 8px; min-width: 0; }
    .teams { display: grid; grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr); align-items: center; gap: var(--space-4); width: 100%; }
    .team { display: flex; align-items: center; gap: var(--space-3); min-width: 0; }
    .team:first-child { justify-content: flex-end; }
    .team strong { overflow: hidden; font-size: 19px; font-weight: 800; text-overflow: ellipsis; white-space: nowrap; }
    .side-score { display: none; }
    .vs { font-family: var(--font-serif); font-size: 22px; font-style: italic; color: rgba(255, 255, 255, 0.7); }
    /* Placar no meio do confronto */
    .score { font-family: var(--font-display); font-size: 34px; font-weight: var(--display-weight); font-stretch: var(--display-stretch); line-height: 1; font-variant-numeric: tabular-nums; white-space: nowrap; text-shadow: 0 2px 10px rgba(0, 0, 0, 0.45); }
    .score em { margin: 0 10px; font-family: var(--font-serif); font-size: 24px; font-style: italic; font-weight: 400; font-stretch: normal; color: rgba(255, 255, 255, 0.7); }
    .venue { max-width: 100%; overflow: hidden; font-size: 12px; color: rgba(255, 255, 255, 0.66); text-overflow: ellipsis; white-space: nowrap; }

    /* Situação logo abaixo do placar, em etiqueta legível */
    .status { display: inline-flex; align-items: center; gap: 6px; padding: 4px 12px; border-radius: var(--radius-pill); background: rgba(255, 255, 255, 0.14); box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.22); font-size: 12px; font-weight: 800; letter-spacing: 0.08em; text-transform: uppercase; color: #fff; }
    .status.done { background: #fff; box-shadow: none; color: #0b1220; }
    .status.live { background: #dc2626; box-shadow: none; }
    .status i { width: 8px; height: 8px; border-radius: 50%; background: #fff; animation: pulse 1.2s ease-in-out infinite alternate; }

    .cta { justify-self: end; display: inline-flex; align-items: center; gap: 4px; padding: 8px 12px 8px 14px; border-radius: var(--radius-pill); background: rgba(0, 0, 0, 0.35); box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.18); font-size: 13px; font-weight: 700; white-space: nowrap; transition: background-color var(--dur-hover) ease; }

    @keyframes pulse { to { opacity: 0.35; } }
    @media (hover: hover) and (pointer: fine) {
      .band:hover .ghost { opacity: 0.24; }
      .band:hover .cta { background: rgba(0, 0, 0, 0.55); }
      .band:hover .ghost.home { transform: translate(-50%, -50%) rotate(-6deg) scale(1.06); }
      .band:hover .ghost.away { transform: translate(-50%, -50%) rotate(6deg) scale(1.06); }
    }
    @media (max-width: 1240px) {
      .band { grid-template-columns: 104px minmax(0, 1fr) 140px; }
      .comp { display: none; }
    }
    @media (max-width: 1000px) {
      .band { grid-template-columns: 88px minmax(0, 1fr); }
      .cta { display: none; }
    }
    /* Celular: horário em cima, um time por linha com o gol ao lado, e a situação embaixo */
    @media (max-width: 640px) {
      .band { grid-template-columns: minmax(0, 1fr); gap: var(--space-3); padding: var(--space-4); }
      .when { grid-auto-flow: column; justify-content: start; align-items: baseline; gap: var(--space-3); }
      .when b { font-size: 22px; }
      .match { justify-items: start; }
      .teams { grid-template-columns: minmax(0, 1fr); gap: 8px; }
      .team, .team:first-child { justify-content: flex-start; }
      .team:last-child app-side-crest { order: -1; }
      .team app-side-crest { flex-shrink: 0; }
      .team strong { flex: 1; font-size: 16px; }
      .side-score { display: block; font-family: var(--font-display); font-size: 24px; font-weight: var(--display-weight); font-stretch: var(--display-stretch); line-height: 1; }
      .score, .vs { display: none; }
      .venue { text-align: left; }
    }
    @media (prefers-reduced-motion: reduce) {
      .status i { animation: none; }
      .ghost { transition: none; }
    }
  `,
})
export class FixtureBandComponent {
  readonly match = input.required<MatchSummary>();
  /** Mostra o dia embaixo do horário (em listas que misturam dias). */
  readonly showDate = input(false);

  protected name(side: MatchSide): string {
    return side.club?.shortName ?? side.name;
  }

  /** Cor do clube no fundo escuro: a principal; se for clara demais (branco), a segunda; senão, neutra. */
  protected color(side: MatchSide): string {
    const club = side.club;
    if (!club) return NEUTRAL;
    return [club.primaryColor, club.secondaryColor].find((c) => luminance(c) < 0.55) ?? NEUTRAL;
  }

  protected hasScore(m: MatchSummary): boolean {
    return m.home.score !== null && m.away.score !== null;
  }

  protected label(m: MatchSummary): string {
    const placar = m.home.score !== null && m.away.score !== null ? ` ${m.home.score} x ${m.away.score} ` : ' x ';
    return `${this.name(m.home)}${placar}${this.name(m.away)}: ver a ficha do jogo`;
  }
}
