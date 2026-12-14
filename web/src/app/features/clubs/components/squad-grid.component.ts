import { Component, computed, inject, input, signal } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { FootballApiService } from '@core/football/football-api.service';
import type { ClubBadge, ClubPageData, Squad, SquadGroup } from '@core/football/football.models';
import { catchError, map, of, startWith, switchMap } from 'rxjs';

const GROUPS: SquadGroup[] = ['Goleiros', 'Defensores', 'Meio-campistas', 'Atacantes', 'Outros'];

type State = { status: 'loading' } | { status: 'ok'; squad: Squad } | { status: 'error' };

/**
 * Elenco em cards, como nas páginas de elenco dos sites dos clubes: foto do jogador sobre as cores
 * do clube, número grande ao fundo, nome e posição embaixo. As fotos e os dados vêm do site oficial;
 * se ele não responder, mostra a lista da ESPN (sem fotos).
 */
@Component({
  selector: 'app-squad-grid',
  template: `
    @switch (state().status) {
      @case ('loading') {
        <ul class="cards" aria-busy="true">
          @for (i of skeleton; track i) {
            <li class="card skeleton"></li>
          }
        </ul>
      }
      @case ('ok') {
        <div class="filters" role="group" aria-label="Filtrar por posição">
          <button type="button" [class.on]="!filter()" [attr.aria-pressed]="!filter()" (click)="filter.set(null)">Todos <span>{{ players().length }}</span></button>
          @for (g of groups(); track g.group) {
            <button type="button" [class.on]="filter() === g.group" [attr.aria-pressed]="filter() === g.group" (click)="filter.set(g.group)">
              {{ g.group }} <span>{{ g.players.length }}</span>
            </button>
          }
        </div>

        @for (g of visibleGroups(); track g.group) {
          <h2 class="group">{{ g.group }}</h2>
          <ul class="cards" [style.--c1]="club().primaryColor" [style.--c2]="club().secondaryColor">
            @for (p of g.players; track p.name) {
              <li class="card">
                @if (p.number) {
                  <span class="num" aria-hidden="true">{{ p.number }}</span>
                }
                @if (p.photo) {
                  <img [src]="p.photoUrl" [alt]="p.name" loading="lazy" decoding="async" referrerpolicy="no-referrer" (load)="$any($event.target).classList.add('ready')" />
                } @else {
                  <span class="initials" aria-hidden="true">{{ initials(p.name) }}</span>
                }
                <div class="info">
                  <small>{{ p.position ?? (g.group === 'Outros' ? 'Jogador' : g.group) }}@if (p.number) { · {{ p.number }}}</small>
                  <strong>{{ p.name }}</strong>
                </div>
              </li>
            }
          </ul>
        }
        <p class="credit">Fotos e elenco: <a [href]="page()" target="_blank" rel="noopener noreferrer">site oficial do {{ club().shortName }}</a>.</p>
      }
      @case ('error') {
        @if (fallback().length) {
          @for (g of fallback(); track g.group) {
            <h2 class="group">{{ g.group }}</h2>
            <ul class="cards" [style.--c1]="club().primaryColor" [style.--c2]="club().secondaryColor">
              @for (p of g.players; track p.name) {
                <li class="card">
                  @if (p.jersey) {
                    <span class="num" aria-hidden="true">{{ p.jersey }}</span>
                  }
                  <span class="initials" aria-hidden="true">{{ initials(p.name) }}</span>
                  <div class="info">
                    <small>{{ g.group }}{{ p.age ? ' · ' + p.age + ' anos' : '' }}</small>
                    <strong>{{ p.name }}</strong>
                  </div>
                </li>
              }
            </ul>
          }
          <p class="credit">Elenco: ESPN.</p>
        } @else {
          <p class="empty">Elenco indisponível agora.</p>
        }
      }
    }
  `,
  styles: `
    :host { display: block; }
    .filters { display: flex; flex-wrap: wrap; gap: var(--space-2); margin-bottom: var(--space-5); }
    .filters button { display: inline-flex; align-items: center; gap: 6px; min-height: 40px; padding: 0 var(--space-4); border: 1px solid var(--line-strong); border-radius: var(--radius-pill); background: var(--bg); color: var(--text-2); font: inherit; font-size: 14px; font-weight: 600; cursor: pointer; transition: background-color var(--dur-calm) var(--ease-calm), color var(--dur-calm) var(--ease-calm), border-color var(--dur-calm) var(--ease-calm); }
    .filters button span { font-size: 12px; color: var(--text-4); }
    .filters button.on { border-color: var(--text); background: var(--text); color: var(--bg); }
    .filters button.on span { color: color-mix(in srgb, var(--bg) 70%, transparent); }

    .group { margin: var(--space-6) 0 var(--space-4); font-family: var(--font-display); font-size: 22px; font-weight: var(--display-weight); font-stretch: var(--display-stretch); text-transform: uppercase; }
    .group:first-of-type { margin-top: 0; }

    .cards { display: grid; grid-template-columns: repeat(auto-fill, minmax(200px, 1fr)); gap: var(--space-4); margin: 0; padding: 0; list-style: none; }

    /* Card: cores do clube ao fundo, número enorme atrás da foto, nome sobre um degradê escuro */
    .card { position: relative; overflow: hidden; aspect-ratio: 3 / 4; border-radius: var(--radius-lg); color: #fff; isolation: isolate;
      background: radial-gradient(120% 80% at 50% 0%, color-mix(in srgb, var(--c1) 85%, #000) 0%, color-mix(in srgb, var(--c1) 35%, #05070d) 55%, #05070d 100%); }
    .card::after { content: ''; position: absolute; inset: 45% 0 0; z-index: 1; background: linear-gradient(180deg, transparent, rgba(5, 7, 13, 0.92)); pointer-events: none; }
    .num { position: absolute; top: 4%; left: 6%; z-index: -1; font-family: var(--font-display); font-size: clamp(5rem, 9vw, 7.5rem); font-weight: var(--display-weight); font-stretch: var(--display-stretch); line-height: 0.85; letter-spacing: -0.04em;
      color: transparent; -webkit-text-stroke: 2px color-mix(in srgb, #fff 35%, transparent); }
    .card img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; object-position: center top; opacity: 0; transition: transform var(--dur-calm-img) var(--ease-calm), opacity var(--dur-calm) var(--ease-calm); }
    .card img.ready { opacity: 1; }
    .initials { position: absolute; inset: 0 0 18%; display: grid; place-items: center; font-family: var(--font-display); font-size: 64px; font-weight: var(--display-weight); font-stretch: var(--display-stretch); color: color-mix(in srgb, #fff 70%, transparent); }
    .info { position: absolute; inset: auto 0 0; z-index: 2; display: grid; gap: 2px; padding: var(--space-4); }
    .info small { font-size: 12px; font-weight: 600; color: color-mix(in srgb, #fff 72%, transparent); text-transform: uppercase; letter-spacing: 0.04em; }
    .info strong { font-size: 17px; font-weight: 800; line-height: 1.15; text-wrap: balance; }

    .skeleton { background: var(--surface-2); animation: pulse 1.2s ease-in-out infinite alternate; }
    @keyframes pulse { to { opacity: 0.55; } }

    .credit { margin: var(--space-5) 0 0; font-size: 13px; color: var(--text-3); }
    .credit a { color: inherit; }
    .empty { color: var(--text-3); }

    @media (hover: hover) and (pointer: fine) {
      .card:hover img { transform: scale(1.04); }
      .filters button:not(.on):hover { border-color: var(--text-3); color: var(--text); }
    }
    @media (max-width: 600px) {
      .cards { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--space-3); }
      .info { padding: var(--space-3); }
      .info strong { font-size: 15px; }
      .num { font-size: 4.5rem; }
    }
    @media (prefers-reduced-motion: reduce) {
      .card img { transition: none; }
      .card img { opacity: 1; }
      .skeleton { animation: none; }
    }
  `,
})
export class SquadGridComponent {
  readonly club = input.required<ClubBadge>();
  /** Elenco da ESPN, usado se o site do clube não responder. */
  readonly fallback = input<ClubPageData['roster']>([]);

  private readonly api = inject(FootballApiService);
  protected readonly skeleton = Array.from({ length: 8 }, (_, i) => i);
  protected readonly filter = signal<SquadGroup | null>(null);

  protected readonly state = toSignal(
    toObservable(computed(() => this.club().slug)).pipe(
      switchMap((slug) =>
        this.api.squad(slug).pipe(
          map((squad): State => ({ status: 'ok', squad })),
          catchError(() => of<State>({ status: 'error' })),
          startWith<State>({ status: 'loading' }),
        ),
      ),
    ),
    { initialValue: { status: 'loading' } as State },
  );

  protected readonly page = computed(() => {
    const s = this.state();
    return s.status === 'ok' ? s.squad.page : null;
  });
  /** Jogadores com o endereço da foto reduzida (a posição na lista original identifica a foto na API). */
  protected readonly players = computed(() => {
    const s = this.state();
    if (s.status !== 'ok') return [];
    const slug = this.club().slug;
    return s.squad.players.map((p, i) => ({ ...p, photoUrl: p.photo ? this.api.squadPhotoUrl(slug, i, s.squad.updatedAt) : null }));
  });
  protected readonly groups = computed(() =>
    GROUPS.map((group) => ({ group, players: this.players().filter((p) => p.group === group) })).filter((g) => g.players.length),
  );
  protected readonly visibleGroups = computed(() => this.groups().filter((g) => !this.filter() || g.group === this.filter()));

  protected initials(name: string): string {
    const parts = name.split(' ').filter(Boolean);
    return ((parts[0]?.[0] ?? '') + (parts.length > 1 ? parts[parts.length - 1]![0] : '')).toUpperCase();
  }
}
