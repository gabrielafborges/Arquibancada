import { Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FootballApiService } from '@core/football/football-api.service';
import type { ClubBadge, FeedItem } from '@core/football/football.models';
import { ClubCrestComponent } from '@shared/club-crest.component';
import { NewsCardComponent } from '@shared/news-card.component';
import { catchError, map, of } from 'rxjs';

/** Mercado da bola: contratações, renovações, propostas e saídas, com filtro por clube. */
@Component({
  selector: 'app-market-page',
  imports: [NewsCardComponent, ClubCrestComponent],
  template: `
    <section class="page">
      <div class="container">
        <h1 class="display">Novidades da bola</h1>
        <p class="lead">Contratações, renovações, propostas e saídas dos clubes do Brasileirão.</p>

        @switch (state()) {
          @case ('loading') {
            <ul class="grid">
              @for (i of [1, 2, 3]; track i) {
                <li class="skeleton" style="aspect-ratio: 4 / 3.6"></li>
              }
            </ul>
          }
          @case ('error') {
            <p class="state-box" role="alert">As novidades não carregaram agora. Tente de novo daqui a pouco.</p>
          }
          @default {
            @if (clubs().length > 1) {
              <div class="filters" role="group" aria-label="Filtrar por clube">
                <button type="button" class="chip" [class.active]="!club()" [attr.aria-pressed]="!club()" (click)="club.set(null)">Todos</button>
                @for (c of clubs(); track c.id) {
                  <button type="button" class="chip" [class.active]="club() === c.id" [attr.aria-pressed]="club() === c.id" (click)="club.set(c.id)">
                    <app-club-crest [club]="c" [size]="18" />
                    {{ c.shortName }}
                  </button>
                }
              </div>
            }
            @if (visible().length) {
              <ul class="grid">
                @for (n of visible(); track n.id; let i = $index) {
                  <li><app-news-card [item]="n" [eager]="i < 3" /></li>
                }
              </ul>
            } @else {
              <p class="empty">Nenhuma novidade de mercado agora.</p>
            }
            <p class="credit">Fonte: ESPN.</p>
          }
        }
      </div>
    </section>
  `,
  styles: `
    .lead { margin-bottom: var(--space-5); }
    .filters { display: flex; flex-wrap: wrap; gap: var(--space-2); margin-bottom: var(--space-6); }
    .chip { display: inline-flex; align-items: center; gap: 6px; }
    .grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: var(--space-6) var(--space-5); margin: 0; padding: 0; list-style: none; }
    .empty { color: var(--text-2); }
    .credit { margin-top: var(--space-7); font-size: 13px; color: var(--text-3); }
    @media (max-width: 1100px) { .grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
    @media (max-width: 640px) { .grid { grid-template-columns: 1fr; } }
  `,
})
export class MarketPage {
  private readonly api = inject(FootballApiService);
  private readonly result = toSignal(
    this.api.market().pipe(
      map((items) => ({ ok: true as const, items })),
      catchError(() => of({ ok: false as const, items: [] as FeedItem[] })),
    ),
  );
  private readonly allClubs = toSignal(this.api.clubs$.pipe(catchError(() => of([] as ClubBadge[]))), { initialValue: [] as ClubBadge[] });

  protected readonly state = computed(() => (!this.result() ? 'loading' : this.result()!.ok ? 'ok' : 'error'));
  protected readonly club = signal<string | null>(null);
  protected readonly clubs = computed(() => {
    const ids = new Set((this.result()?.items ?? []).flatMap((n) => n.clubIds));
    return this.allClubs().filter((c) => ids.has(c.id));
  });
  protected readonly visible = computed(() => {
    const items = this.result()?.items ?? [];
    const c = this.club();
    return c ? items.filter((n) => n.clubIds.includes(c)) : items;
  });
}
