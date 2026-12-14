import { Component, computed, inject, input, signal } from '@angular/core';
import type { ClubBadge } from '@core/football/football.models';
import { FavoriteClubService } from '@core/football/favorite-club.service';

/**
 * Escudo do clube. Sem escudo (ou se a imagem falhar), mostra a sigla nas cores do clube.
 * Se for o clube do coração, mostra uma estrela ao lado — em todo lugar onde o escudo aparece.
 */
@Component({
  selector: 'app-club-crest',
  template: `
    <span class="crest" [style.width.px]="size()" [style.height.px]="size()">
      @if (club().logoUrl && !broken()) {
        <img [src]="club().logoUrl" alt="" [width]="size()" [height]="size()" loading="lazy" decoding="async" (error)="broken.set(true)" />
      } @else {
        <span class="badge" [style.background]="club().primaryColor" [style.color]="club().secondaryColor" [style.font-size.px]="size() * 0.34">
          {{ club().abbreviation }}
        </span>
      }
    </span>
    @if (showStar() && favorite()) {
      <svg class="star" viewBox="0 0 20 20" [attr.width]="starSize()" [attr.height]="starSize()" role="img" aria-label="Seu clube do coração">
        <title>Seu clube do coração</title>
        <path d="M10 1.8l2.47 5.01 5.53.8-4 3.9.94 5.5L10 14.42 5.06 17l.94-5.5-4-3.9 5.53-.8z" fill="currentColor" />
      </svg>
    }
  `,
  styles: `
    :host { display: inline-flex; align-items: center; gap: 4px; flex-shrink: 0; vertical-align: middle; }
    .crest { display: grid; place-items: center; flex-shrink: 0; }
    img { width: 100%; height: 100%; object-fit: contain; }
    .badge { display: grid; place-items: center; width: 100%; height: 100%; border-radius: 50%; font-weight: 800; letter-spacing: -0.02em; line-height: 1; }
    .star { color: var(--star); flex-shrink: 0; }
  `,
})
export class ClubCrestComponent {
  private readonly fav = inject(FavoriteClubService);
  readonly club = input.required<ClubBadge>();
  readonly size = input(24);
  readonly showStar = input(true);
  protected readonly broken = signal(false);
  protected readonly favorite = computed(() => this.fav.isFavorite(this.club().id));
  protected readonly starSize = computed(() => Math.max(12, Math.round(this.size() * 0.55)));
}
