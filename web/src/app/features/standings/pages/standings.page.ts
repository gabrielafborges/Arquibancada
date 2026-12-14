import { Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import { FavoriteClubService } from '@core/football/favorite-club.service';
import { FootballApiService } from '@core/football/football-api.service';
import { ZONE_LABEL, type Season, type StandingRow, type StandingsResponse, type Zone } from '@core/football/football.models';
import { apiMessage } from '@core/http/api-error';
import { ClubCrestComponent } from '@shared/club-crest.component';
import { catchError, firstValueFrom, map, of } from 'rxjs';

const ZONE_ORDER: Zone[] = ['libertadores', 'pre_libertadores', 'sulamericana', 'rebaixamento'];

@Component({
  selector: 'app-standings-page',
  imports: [ClubCrestComponent],
  template: `
    <section class="page">
      <div class="container">
        <header class="head">
          <div>
            <h1 class="display">Tabela</h1>
            <p class="sub">{{ data()?.season?.name ?? 'Brasileirão Série A' }}</p>
          </div>
          <div class="filters">
            <label class="sr-only" for="temporada">Temporada</label>
            <select id="temporada" class="input season" (change)="goTo($any($event.target).value)" [disabled]="!seasons().length">
              @for (s of seasons(); track s.year) {
                <option [value]="s.year" [selected]="s.year === selectedYear()">{{ s.year === 2000 ? '2000 · Copa João Havelange' : s.year }}</option>
              }
            </select>
          </div>
        </header>

        @switch (state()) {
          @case ('loading') {
            <div class="skeleton" style="height: 640px"></div>
          }
          @case ('error') {
            <div class="state-box" role="alert">
              {{ error() }}
              <button class="btn btn-quiet btn-sm" type="button" (click)="reload()">Tentar de novo</button>
            </div>
          }
          @case ('empty') {
            <div class="state-box">Ainda não há tabela importada. Rode <code>npm run import:tabelas</code> na pasta da API.</div>
          }
          @default {
            @let d = data()!;
            @if (d.season.champion && d.season.finished) {
              <p class="champion">
                <app-club-crest [club]="d.season.champion" [size]="28" />
                <span><strong>{{ d.season.champion.name }}</strong> campeão {{ d.season.year === 2000 ? 'da Copa João Havelange' : 'brasileiro de ' + d.season.year }}</span>
              </p>
            } @else if (notStarted()) {
              <p class="champion live">A temporada {{ d.season.year }} ainda não começou: os clubes estão em ordem alfabética.</p>
            } @else if (!d.season.finished) {
              <p class="champion live">Campeonato em andamento</p>
            }
            @if (favoriteRow(); as f) {
              @if (notStarted()) {
                <p class="mine">Seu clube, <strong>{{ f.club.shortName }}</strong>, está na Série A {{ d.season.year }}.</p>
              } @else {
                <p class="mine">Seu clube, <strong>{{ f.club.shortName }}</strong>, {{ d.season.finished ? 'terminou' : 'está' }} em <strong>{{ f.position }}º</strong> com {{ f.points }} pontos.</p>
              }
            }

            <div class="table-wrap standings">
              <table class="table">
                <caption class="sr-only">Classificação {{ d.season.name }}</caption>
                <thead>
                  <tr>
                    <th scope="col" class="pos">Pos</th>
                    <th scope="col">Clube</th>
                    <th scope="col" class="num"><abbr title="Jogos">J</abbr></th>
                    <th scope="col" class="num opt"><abbr title="Vitórias">V</abbr></th>
                    <th scope="col" class="num opt"><abbr title="Empates">E</abbr></th>
                    <th scope="col" class="num opt"><abbr title="Derrotas">D</abbr></th>
                    <th scope="col" class="num opt2"><abbr title="Gols pró">GP</abbr></th>
                    <th scope="col" class="num opt2"><abbr title="Gols contra">GC</abbr></th>
                    <th scope="col" class="num"><abbr title="Saldo de gols">SG</abbr></th>
                    <th scope="col" class="num pts"><abbr title="Pontos">Pts</abbr></th>
                    <th scope="col" class="fav-col"><span class="sr-only">Clube do coração</span></th>
                  </tr>
                </thead>
                <tbody>
                  @for (r of d.rows; track r.club.id) {
                    <tr [class.is-fav]="favorites.isFavorite(r.club.id)" [class.is-target]="r.club.slug === clube()" [attr.id]="'clube-' + r.club.slug">
                      <td class="pos">
                        <span class="zone" [attr.data-zone]="r.zone" [attr.title]="r.zone ? zoneLabel[r.zone] : null"></span>
                        {{ r.position }}
                      </td>
                      <td>
                        <div class="club">
                          <app-club-crest [club]="r.club" [size]="24" />
                          <span class="club-name full">{{ r.club.name }}</span>
                          <span class="club-name short" aria-hidden="true">{{ r.club.shortName }}</span>
                        </div>
                      </td>
                      <td class="num">{{ r.played }}</td>
                      <td class="num opt">{{ r.wins }}</td>
                      <td class="num opt">{{ r.draws }}</td>
                      <td class="num opt">{{ r.losses }}</td>
                      <td class="num opt2">{{ r.goalsFor }}</td>
                      <td class="num opt2">{{ r.goalsAgainst }}</td>
                      <td class="num">{{ r.goalDifference > 0 ? '+' + r.goalDifference : r.goalDifference }}</td>
                      <td class="num pts">
                        {{ r.points }}
                        @if (r.pointsAdjustment) {
                          <sup [title]="'Ajuste de ' + r.pointsAdjustment + ' pontos (punição ou decisão da Justiça Desportiva)'">{{ r.pointsAdjustment > 0 ? '+' : '' }}{{ r.pointsAdjustment }}</sup>
                        }
                      </td>
                      <td class="fav-col">
                        <button
                          class="fav-btn"
                          type="button"
                          [attr.aria-pressed]="favorites.isFavorite(r.club.id)"
                          [attr.aria-label]="(favorites.isFavorite(r.club.id) ? 'Remover ' : 'Escolher ') + r.club.name + ' como clube do coração'"
                          (click)="toggleFavorite(r)"
                        >
                          <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true">
                            <path d="M10 1.8l2.47 5.01 5.53.8-4 3.9.94 5.5L10 14.42 5.06 17l.94-5.5-4-3.9 5.53-.8z" />
                          </svg>
                        </button>
                      </td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>

            @if (favError()) {
              <p class="alert alert-error" role="alert">{{ favError() }}</p>
            }

            <footer class="legend">
              @if (zones().length) {
                <ul>
                  @for (z of zones(); track z) {
                    <li><span class="zone" [attr.data-zone]="z"></span>{{ zoneLabel[z] }}</li>
                  }
                </ul>
              }
              @if (d.season.note) {
                <p>{{ d.season.note }}</p>
              }
              <p class="source">Dados: {{ d.season.source === 'espn' ? 'ESPN' : 'Wikipédia' }}{{ zones().length ? '; zonas: Wikipédia' : '' }}. Projeto sem vínculo com a CBF.</p>
            </footer>
          }
        }
      </div>
    </section>
  `,
  styles: `
    .head { display: flex; flex-wrap: wrap; align-items: flex-end; justify-content: space-between; gap: var(--space-4); margin-bottom: var(--space-5); }
    .sub { margin: var(--space-2) 0 0; color: var(--text-2); font-size: 17px; }
    .season { width: auto; min-width: 220px; font-weight: 600; }

    .champion { display: flex; align-items: center; gap: var(--space-3); margin: 0 0 var(--space-3); color: var(--text-2); }
    .champion strong { color: var(--text); }
    .champion.live { font-weight: 600; color: var(--accent-text); }
    .mine { margin: 0 0 var(--space-4); color: var(--text-2); }
    .mine strong { color: var(--text); }

    .standings .table th, .standings .table td { padding: 0 12px; height: 52px; }
    .standings .table th { height: 44px; }
    .pos { width: 64px; font-weight: 700; }
    .standings .table td.pos { position: relative; padding-left: 26px; }
    .zone { position: absolute; left: 12px; top: 50%; width: 4px; height: 24px; border-radius: 2px; transform: translateY(-50%); background: transparent; }
    .zone[data-zone='libertadores'] { background: var(--zone-libertadores); }
    .zone[data-zone='pre_libertadores'] { background: var(--zone-pre-libertadores); }
    .zone[data-zone='sulamericana'] { background: var(--zone-sulamericana); }
    .zone[data-zone='rebaixamento'] { background: var(--zone-rebaixamento); }

    .club { display: flex; align-items: center; gap: var(--space-3); font-weight: 700; }
    .club-name { overflow: hidden; text-overflow: ellipsis; }
    .short { display: none; }
    .pts { font-weight: 800; font-size: 16px; color: var(--text); }
    sup { margin-left: 2px; font-size: 11px; font-weight: 700; color: var(--zone-rebaixamento); }
    abbr { text-decoration: none; }

    tr.is-fav { background: var(--accent-soft); }
    tr.is-target { box-shadow: inset 0 0 0 1px var(--line-strong); }

    .fav-col { width: 52px; text-align: center; }
    .fav-btn { display: inline-grid; place-items: center; width: 36px; height: 36px; border: 0; border-radius: 50%; background: transparent; color: var(--text-4); cursor: pointer; transition: color var(--dur-hover) ease, transform var(--dur-press) var(--ease-out); }
    .fav-btn path { fill: none; stroke: currentColor; stroke-width: 1.5; stroke-linejoin: round; }
    .fav-btn[aria-pressed='true'] { color: var(--star); }
    .fav-btn[aria-pressed='true'] path { fill: currentColor; }
    .fav-btn:active { transform: scale(0.9); }

    .legend { display: grid; gap: var(--space-2); margin-top: var(--space-4); font-size: 14px; color: var(--text-3); }
    .legend ul { display: flex; flex-wrap: wrap; gap: var(--space-2) var(--space-5); margin: 0 0 var(--space-2); padding: 0; list-style: none; color: var(--text-2); }
    .legend li { position: relative; padding-left: 14px; }
    .legend .zone { left: 0; height: 14px; }
    .legend p { margin: 0; max-width: 72ch; }
    .source { font-size: 13px; }

    @media (hover: hover) and (pointer: fine) {
      .fav-btn:hover { color: var(--star); }
    }
    @media (max-width: 760px) {
      .opt2 { display: none; }
    }
    @media (max-width: 560px) {
      .opt { display: none; }
      .standings .table th, .standings .table td { padding: 0 6px; }
      .standings .table td.pos { padding-left: 18px; }
      .zone { left: 6px; }
      .pos { width: 44px; }
      .club { gap: var(--space-2); }
      /* No celular, o nome curto (o completo fica para leitores de tela). */
      .full { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
      .short { display: block; max-width: 30vw; }
      .fav-col { width: 40px; }
    }
    @media (prefers-reduced-motion: reduce) {
      .fav-btn:active { transform: none; }
    }
  `,
})
export class StandingsPage {
  private readonly api = inject(FootballApiService);
  private readonly router = inject(Router);
  protected readonly favorites = inject(FavoriteClubService);
  protected readonly zoneLabel = ZONE_LABEL;

  /** /tabela/:ano e ?clube=slug (vem dos escudos do cabeçalho). */
  readonly ano = input<string>();
  readonly clube = input<string>();

  protected readonly seasons = toSignal(this.api.seasons$.pipe(catchError(() => of([] as Season[]))), { initialValue: [] as Season[] });
  private readonly seasonsLoaded = toSignal(this.api.seasons$.pipe(map(() => true), catchError(() => of(true))), { initialValue: false });
  protected readonly selectedYear = computed(() => {
    const asked = Number(this.ano());
    if (this.seasons().some((s) => s.year === asked)) return asked;
    return this.seasons().length ? this.seasons()[0]!.year : null;
  });

  protected readonly data = signal<StandingsResponse | null>(null);
  protected readonly state = signal<'loading' | 'ok' | 'error' | 'empty'>('loading');
  protected readonly error = signal('');
  protected readonly favError = signal('');
  private readonly reloads = signal(0);

  protected readonly zones = computed(() => {
    const present = new Set(this.data()?.rows.map((r) => r.zone).filter((z): z is Zone => !!z));
    return ZONE_ORDER.filter((z) => present.has(z));
  });
  protected readonly notStarted = computed(() => {
    const rows = this.data()?.rows ?? [];
    return rows.length > 0 && rows.every((r) => r.played === 0);
  });
  protected readonly favoriteRow = computed(() => this.data()?.rows.find((r) => this.favorites.isFavorite(r.club.id)) ?? null);

  constructor() {
    effect(() => {
      const year = this.selectedYear();
      const loaded = this.seasonsLoaded();
      this.reloads();
      if (!loaded) return;
      untracked(() => {
        if (year === null) this.state.set('empty');
        else void this.load(year);
      });
    });
  }

  private async load(year: number): Promise<void> {
    this.state.set('loading');
    try {
      const res = await firstValueFrom(this.api.standings(year));
      if (this.selectedYear() !== year) return;
      this.data.set(res);
      this.state.set(res.rows.length ? 'ok' : 'empty');
      const target = this.clube();
      if (target) requestAnimationFrame(() => document.getElementById(`clube-${target}`)?.scrollIntoView({ block: 'center' }));
    } catch (e) {
      this.error.set(apiMessage(e, 'Não deu para carregar a tabela.'));
      this.state.set('error');
    }
  }

  protected reload(): void {
    this.reloads.update((n) => n + 1);
  }

  protected goTo(year: string): void {
    void this.router.navigate(['/tabela', year]);
  }

  protected async toggleFavorite(row: StandingRow): Promise<void> {
    this.favError.set('');
    try {
      await this.favorites.toggle(row.club.id);
    } catch (e) {
      this.favError.set(apiMessage(e, 'Não deu para salvar seu clube agora.'));
    }
  }
}
