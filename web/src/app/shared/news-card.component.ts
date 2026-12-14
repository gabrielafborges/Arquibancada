import { Component, computed, inject, input } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FootballApiService } from '@core/football/football-api.service';
import type { ClubBadge, FeedItem } from '@core/football/football.models';
import { catchError, of } from 'rxjs';
import { ClubCrestComponent } from './club-crest.component';
import { TimeAgoPipe } from './time-ago.pipe';

/** Cartão de notícia ou vídeo. Abre a matéria original (ESPN) em outra aba, com o crédito no cartão. */
@Component({
  selector: 'app-news-card',
  imports: [ClubCrestComponent, TimeAgoPipe],
  template: `
    @let n = item();
    <a class="news" [href]="n.url" target="_blank" rel="noopener noreferrer">
      <span class="thumb">
        @if (n.image) {
          <img [src]="n.image" [alt]="n.imageAlt" width="640" height="360" [attr.loading]="eager() ? 'eager' : 'lazy'" decoding="async" referrerpolicy="no-referrer" />
        }
        @if (n.kind === 'video') {
          <span class="play" aria-label="Vídeo">
            <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><path d="M8 5v14l11-7z" fill="currentColor" /></svg>
          </span>
        }
      </span>
      <strong>{{ n.title }}</strong>
      <span class="meta">
        @if (club(); as c) {
          <app-club-crest [club]="c" [size]="18" />
          {{ c.shortName }} ·
        }
        {{ n.published | timeAgo }} · ESPN
      </span>
    </a>
  `,
  styles: `
    :host { display: block; }
    .news { display: grid; align-content: start; gap: var(--space-3); height: 100%; color: inherit; text-decoration: none; }
    .thumb { position: relative; aspect-ratio: 16 / 9; overflow: hidden; border-radius: var(--radius); background: var(--surface-2); }
    img { display: block; width: 100%; height: 100%; object-fit: cover; transition: transform var(--dur-panel) var(--ease-out); }
    .play { position: absolute; left: 12px; bottom: 12px; display: grid; place-items: center; width: 34px; height: 34px; border-radius: 50%; background: rgba(5, 8, 16, 0.75); color: #fff; }
    strong { font-size: 18px; font-weight: 700; line-height: 1.3; display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; text-wrap: pretty; }
    .meta { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; font-size: 14px; color: var(--text-3); }
    img { transition: transform var(--dur-calm-img) var(--ease-calm); }
    .news strong { text-decoration: underline; text-decoration-color: transparent; text-underline-offset: 3px; transition: text-decoration-color var(--dur-calm) var(--ease-calm); }
    @media (hover: hover) and (pointer: fine) {
      .news:hover img { transform: scale(1.03); }
      .news:hover strong { text-decoration-color: currentColor; }
    }
    @media (prefers-reduced-motion: reduce) {
      img { transition: none; }
    }
  `,
})
export class NewsCardComponent {
  readonly item = input.required<FeedItem>();
  readonly eager = input(false);
  private readonly clubs = toSignal(inject(FootballApiService).clubs$.pipe(catchError(() => of([] as ClubBadge[]))), { initialValue: [] as ClubBadge[] });
  protected readonly club = computed(() => {
    const ids = this.item().clubIds;
    return this.clubs().find((c) => ids.includes(c.id)) ?? null;
  });
}
