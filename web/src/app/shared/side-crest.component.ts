import { Component, input } from '@angular/core';
import type { MatchSide } from '@core/football/football.models';
import { ClubCrestComponent } from './club-crest.component';

/** Escudo de um lado da partida: o do nosso banco (com estrela do clube do coração) ou o da ESPN. */
@Component({
  selector: 'app-side-crest',
  imports: [ClubCrestComponent],
  template: `
    @if (side().club; as club) {
      <app-club-crest [club]="club" [size]="size()" />
    } @else if (side().logoUrl) {
      <img [src]="side().logoUrl" alt="" [width]="size()" [height]="size()" loading="lazy" />
    } @else {
      <span class="abbr" [style.width.px]="size()" [style.height.px]="size()" [style.font-size.px]="size() * 0.32">{{ side().abbreviation }}</span>
    }
  `,
  styles: `
    :host { display: inline-flex; flex-shrink: 0; }
    img { object-fit: contain; }
    .abbr { display: grid; place-items: center; border-radius: 50%; background: var(--surface-3); font-weight: 800; }
  `,
})
export class SideCrestComponent {
  readonly side = input.required<MatchSide>();
  readonly size = input(28);
}
