import { DatePipe } from '@angular/common';
import { Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { MatchSide, MatchSummary } from '@core/football/football.models';
import { SideCrestComponent } from './side-crest.component';

/** Jogo em forma de cartão: times um embaixo do outro, placar ou horário à direita, estádio embaixo. */
@Component({
  selector: 'app-match-row',
  imports: [RouterLink, DatePipe, SideCrestComponent],
  template: `
    @let m = match();
    <a class="row" [routerLink]="['/jogos', m.id]" [attr.aria-label]="label(m)">
      <span class="teams">
        <span class="team" [class.lost]="m.state === 'encerrado' && m.away.winner">
          <app-side-crest [side]="m.home" [size]="28" />
          <span class="name">{{ name(m.home) }}</span>
          <b>{{ m.home.score ?? '' }}</b>
        </span>
        <span class="team" [class.lost]="m.state === 'encerrado' && m.home.winner">
          <app-side-crest [side]="m.away" [size]="28" />
          <span class="name">{{ name(m.away) }}</span>
          <b>{{ m.away.score ?? '' }}</b>
        </span>
      </span>
      <span class="side">
        @switch (m.state) {
          @case ('ao_vivo') {
            <span class="live">{{ m.clock || 'Ao vivo' }}</span>
          }
          @case ('encerrado') {
            <span class="status">Encerrado</span>
            <small>{{ m.date | date: 'dd/MM' }}</small>
          }
          @default {
            <span class="time">{{ m.date | date: 'HH:mm' }}</span>
            <small>{{ m.date | date: 'dd/MM' }}</small>
          }
        }
      </span>
      @if (showVenue() && m.venue) {
        <span class="venue">
          <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21z" fill="none" stroke="currentColor" stroke-width="1.8"/><circle cx="12" cy="9.5" r="2.5" fill="currentColor"/></svg>
          {{ m.venue.name }}{{ m.venue.city ? ', ' + m.venue.city : '' }}
        </span>
      }
    </a>
  `,
  styles: `
    :host { display: block; }
    .row { display: grid; grid-template-columns: 1fr auto; gap: var(--space-3) var(--space-4); height: 100%; padding: var(--space-4) var(--space-5); border-radius: var(--radius); background: var(--surface-2); color: inherit; text-decoration: none; transition: background-color var(--dur-hover) ease; }
    .teams { display: grid; gap: var(--space-3); min-width: 0; }
    .team { display: grid; grid-template-columns: auto 1fr auto; align-items: center; gap: var(--space-3); font-size: 17px; font-weight: 600; }
    .team b { font-size: 20px; font-weight: 800; min-width: 1.2ch; text-align: right; }
    .team.lost { color: var(--text-3); }
    .name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .side { display: grid; place-content: center; justify-items: center; gap: 2px; min-width: 76px; padding-left: var(--space-4); border-left: 1px solid var(--line); }
    .time { font-size: 18px; font-weight: 800; }
    .status { font-size: 14px; font-weight: 600; color: var(--text-2); }
    .live { font-size: 14px; font-weight: 800; color: var(--loss); }
    small { font-size: 13px; color: var(--text-3); }
    .venue { grid-column: 1 / -1; display: flex; align-items: center; gap: 6px; padding-top: var(--space-3); border-top: 1px solid var(--line); font-size: 14px; color: var(--text-3); }
    .row { transition: background-color var(--dur-calm) var(--ease-calm); }
    @media (hover: hover) and (pointer: fine) {
      .row:hover { background: var(--surface-3); }
    }
  `,
})
export class MatchRowComponent {
  readonly match = input.required<MatchSummary>();
  readonly showVenue = input(true);

  protected name(side: MatchSide): string {
    return side.club?.shortName ?? side.name;
  }

  protected label(m: MatchSummary): string {
    const placar = m.home.score !== null && m.away.score !== null ? ` ${m.home.score} x ${m.away.score} ` : ' x ';
    return `${this.name(m.home)}${placar}${this.name(m.away)}: ver detalhes do jogo`;
  }
}
