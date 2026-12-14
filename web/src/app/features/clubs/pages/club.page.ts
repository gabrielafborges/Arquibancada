import { Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { Title } from '@angular/platform-browser';
import { RouterLink } from '@angular/router';
import { FavoriteClubService } from '@core/football/favorite-club.service';
import { FootballApiService } from '@core/football/football-api.service';
import { ZONE_LABEL, type ClubPageData } from '@core/football/football.models';
import { apiMessage } from '@core/http/api-error';
import { ClubIntroComponent, type IntroCounter } from '../components/club-intro.component';
import { SquadGridComponent } from '../components/squad-grid.component';
import { MatchRowComponent } from '@shared/match-row.component';
import { NewsCardComponent } from '@shared/news-card.component';
import { firstValueFrom } from 'rxjs';

type Tab = 'noticias' | 'calendario' | 'resultados' | 'elenco' | 'estatisticas' | 'mercado';
const TABS: { id: Tab; label: string }[] = [
  { id: 'noticias', label: 'Notícias' },
  { id: 'calendario', label: 'Calendário' },
  { id: 'resultados', label: 'Resultados' },
  { id: 'elenco', label: 'Elenco' },
  { id: 'estatisticas', label: 'Estatísticas' },
  { id: 'mercado', label: 'Mercado da Bola' },
];

/** Página do clube: notícias, jogos, elenco, números e histórico desde 2000. */
@Component({
  selector: 'app-club-page',
  imports: [RouterLink, ClubIntroComponent, MatchRowComponent, NewsCardComponent, SquadGridComponent],
  template: `
    @switch (state()) {
      @case ('loading') {
        <section class="page"><div class="container"><div class="skeleton" style="height: 120px"></div><div class="skeleton" style="height: 520px; margin-top: 24px"></div></div></section>
      }
      @case ('error') {
        <section class="page">
          <div class="container">
            <div class="state-box" role="alert">
              {{ error() }}
              <a class="btn btn-quiet btn-sm" routerLink="/tabela">Ver a tabela</a>
            </div>
          </div>
        </section>
      }
      @default {
        @let d = data()!;
        <header class="club-head stage" [style.--club]="d.club.primaryColor">
          @for (c of [d.club]; track c.id) {
            <app-club-intro [club]="c" [counters]="introCounters()" />
          }
          <div class="container head-inner">
            <div class="titles">
              <h1 class="sr-only">{{ d.club.name }}</h1>
              @if (d.club.name !== d.club.shortName) {
                <p class="full-name" aria-hidden="true">{{ d.club.name }}</p>
              }
              <p class="summary">
                @if (d.current; as c) {
                  {{ c.position }}º no Brasileirão {{ c.year }} · {{ c.wins }}V {{ c.draws }}E {{ c.losses }}D · {{ c.points }} pontos
                } @else if (d.history.length) {
                  Última Série A no nosso arquivo: {{ d.history[0]!.year }}
                }
              </p>
              @if (d.titles.length) {
                <p class="titles-line">
                  <svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true"><path d="M10 1.8l2.47 5.01 5.53.8-4 3.9.94 5.5L10 14.42 5.06 17l.94-5.5-4-3.9 5.53-.8z" fill="currentColor"/></svg>
                  Campeão brasileiro em {{ d.titles.join(', ') }}
                </p>
              }
            </div>
            <button class="btn follow" type="button" [class.on]="isFavorite()" [attr.aria-pressed]="isFavorite()" (click)="toggleFavorite()">
              <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true"><path d="M10 1.8l2.47 5.01 5.53.8-4 3.9.94 5.5L10 14.42 5.06 17l.94-5.5-4-3.9 5.53-.8z" /></svg>
              {{ isFavorite() ? 'Meu clube do coração' : 'Escolher como clube do coração' }}
            </button>
          </div>
          <nav class="container tabs" aria-label="Seções do clube">
            @for (t of tabs; track t.id) {
              <a [routerLink]="[]" [queryParams]="{ aba: t.id === 'noticias' ? null : t.id }" [attr.aria-current]="tab() === t.id ? 'page' : null">{{ t.label }}</a>
            }
          </nav>
        </header>

        <section class="page body">
          <div class="container">
            @if (favError()) {
              <p class="alert alert-error" role="alert">{{ favError() }}</p>
            }
            @switch (tab()) {
              @case ('noticias') {
                <div class="two-col">
                  <aside class="side-card" aria-labelledby="t-cal">
                    <h2 id="t-cal">Últimos jogos</h2>
                    @if (d.matches.length) {
                      <ol class="mini-matches">
                        @for (m of d.matches.slice(0, 8); track m.id) {
                          <li><app-match-row [match]="m" [showVenue]="false" /></li>
                        }
                      </ol>
                      <a class="more" [routerLink]="[]" [queryParams]="{ aba: 'resultados' }">Todos os resultados</a>
                    } @else {
                      <p class="empty">Sem jogos para mostrar.</p>
                    }
                  </aside>
                  <div>
                    @if (d.news.length) {
                      <ul class="news-grid">
                        @for (n of d.news; track n.id; let i = $index) {
                          <li><app-news-card [item]="n" [eager]="i < 2" /></li>
                        }
                      </ul>
                    } @else {
                      <p class="empty">Nenhuma notícia do {{ d.club.shortName }} agora.</p>
                    }
                  </div>
                </div>
              }
              @case ('calendario') {
                @if (upcoming().length) {
                  <div class="grid">
                    @for (m of upcoming(); track m.id) {
                      <app-match-row [match]="m" />
                    }
                  </div>
                } @else {
                  <p class="empty">Nenhum jogo marcado agora. A tabela do próximo Brasileirão aparece aqui assim que a CBF divulgar. <a routerLink="/jogos">Ver todos os jogos</a></p>
                }
              }
              @case ('resultados') {
                @if (played().length) {
                  <div class="grid">
                    @for (m of played(); track m.id) {
                      <app-match-row [match]="m" />
                    }
                  </div>
                } @else {
                  <p class="empty">Sem resultados para mostrar.</p>
                }
              }
              @case ('elenco') {
                <app-squad-grid [club]="d.club" [fallback]="d.roster" />
              }
              @case ('estatisticas') {
                @if (d.current; as c) {
                  <h2 class="group">Brasileirão {{ c.year }}</h2>
                  <dl class="numbers">
                    <div><dt>Posição</dt><dd>{{ c.position }}º</dd></div>
                    <div><dt>Pontos</dt><dd>{{ c.points }}</dd></div>
                    <div><dt>Jogos</dt><dd>{{ c.played }}</dd></div>
                    <div><dt>Vitórias</dt><dd>{{ c.wins }}</dd></div>
                    <div><dt>Empates</dt><dd>{{ c.draws }}</dd></div>
                    <div><dt>Derrotas</dt><dd>{{ c.losses }}</dd></div>
                    <div><dt>Aproveitamento</dt><dd>{{ c.played ? ((c.points / (c.played * 3)) * 100).toFixed(0) : 0 }}%</dd></div>
                  </dl>
                }
                @if (d.history.length) {
                  <h2 class="group">Série A desde 2000 <span>{{ d.history.length }} {{ d.history.length === 1 ? 'temporada' : 'temporadas' }}</span></h2>
                  <div class="table-wrap">
                    <table class="table">
                      <caption class="sr-only">Campanhas do {{ d.club.name }} na Série A</caption>
                      <thead><tr><th scope="col">Ano</th><th scope="col">Posição</th><th scope="col" class="num">Pontos</th><th scope="col">Situação</th></tr></thead>
                      <tbody>
                        @for (h of d.history; track h.year) {
                          <tr>
                            <td><a [routerLink]="['/tabela', h.year]">{{ h.year }}</a></td>
                            <td>{{ h.position }}º de {{ h.clubs }}</td>
                            <td class="num">{{ h.points }}</td>
                            <td>{{ d.titles.includes(h.year) ? 'Campeão' : h.zone ? zoneLabel[h.zone] : '' }}</td>
                          </tr>
                        }
                      </tbody>
                    </table>
                  </div>
                }
              }
              @case ('mercado') {
                @if (d.market.length) {
                  <ul class="news-grid three">
                    @for (n of d.market; track n.id) {
                      <li><app-news-card [item]="n" /></li>
                    }
                  </ul>
                } @else {
                  <p class="empty">Nenhuma novidade de mercado do {{ d.club.shortName }} agora. <a routerLink="/novidades-da-bola">Ver o mercado de todos os clubes</a></p>
                }
              }
            }
          </div>
        </section>
      }
    }
  `,
  styles: `
    /* Cabeçalho como palco escuro: abertura animada no topo, nome e campanha logo abaixo */
    .club-head { padding-top: var(--header-h); background: var(--bg); }
    .head-inner { padding-top: var(--space-5); border-top: 1px solid var(--line); }
    .head-inner { display: grid; grid-template-columns: 1fr auto; align-items: center; gap: var(--space-5); }
    .full-name { margin: 0; font-size: 20px; font-weight: 800; }
    .summary { margin: var(--space-2) 0 0; color: var(--text-2); font-size: 16px; }
    .titles-line { display: flex; align-items: center; gap: 6px; margin: var(--space-2) 0 0; color: var(--accent-text); font-weight: 600; }
    .follow { gap: var(--space-2); border: 1px solid var(--line-strong); background: var(--surface); }
    .follow path { fill: none; stroke: currentColor; stroke-width: 1.6; }
    .follow.on { border-color: var(--accent); color: var(--accent-text); }
    .follow.on path { fill: var(--accent); stroke: var(--accent); }
    .tabs { display: flex; gap: var(--space-1); margin-top: var(--space-6); overflow-x: auto; scrollbar-width: none; }
    .tabs a { position: relative; flex-shrink: 0; padding: var(--space-3) var(--space-4); color: var(--text-2); font-weight: 700; text-decoration: none; }
    .tabs a[aria-current='page'] { color: var(--text); }
    .tabs a[aria-current='page']::after { content: ''; position: absolute; left: var(--space-4); right: var(--space-4); bottom: 0; height: 3px; border-radius: 3px 3px 0 0; background: var(--indicator); }
    .body { padding-top: var(--space-6); }
    .two-col { display: grid; grid-template-columns: 360px minmax(0, 1fr); gap: var(--space-6); align-items: start; }
    .side-card { padding: var(--space-4); border-radius: var(--radius-lg); background: var(--surface); }
    .side-card h2 { margin: 0 0 var(--space-3); font-size: 17px; }
    .mini-matches { display: grid; gap: var(--space-2); margin: 0; padding: 0; list-style: none; }
    .more { display: inline-block; margin-top: var(--space-3); font-size: 14px; }
    .news-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--space-6) var(--space-5); margin: 0; padding: 0; list-style: none; }
    .news-grid.three { grid-template-columns: repeat(3, minmax(0, 1fr)); }
    .grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: var(--space-4); }
    .empty { color: var(--text-2); }
    .group { display: flex; align-items: baseline; gap: var(--space-2); margin: var(--space-6) 0 var(--space-3); font-size: 20px; }
    .group:first-child { margin-top: 0; }
    .group span { font-size: 14px; font-weight: 600; color: var(--text-3); }
    .numbers { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: var(--space-3); margin: 0 0 var(--space-4); }
    .numbers div { padding: var(--space-4); border-radius: var(--radius); background: var(--surface); }
    .numbers dt { font-size: 13px; color: var(--text-3); }
    .numbers dd { margin: var(--space-1) 0 0; font-size: 32px; font-weight: var(--display-weight); font-stretch: var(--display-stretch); }
    .credit { margin-top: var(--space-5); font-size: 13px; color: var(--text-3); }
    @media (max-width: 1100px) {
      .two-col { grid-template-columns: 1fr; }
      .grid, .news-grid.three { grid-template-columns: repeat(2, minmax(0, 1fr)); }
      .numbers { grid-template-columns: repeat(4, minmax(0, 1fr)); }
    }
    @media (max-width: 700px) {
      .head-inner { grid-template-columns: minmax(0, 1fr); gap: var(--space-3); }
      .follow { grid-column: 1 / -1; justify-self: start; }
      .grid, .news-grid, .news-grid.three { grid-template-columns: 1fr; }
      .numbers { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    }
  `,
})
export class ClubPage {
  private readonly api = inject(FootballApiService);
  private readonly favorites = inject(FavoriteClubService);
  private readonly title = inject(Title);
  readonly slug = input.required<string>();
  readonly aba = input<string>();

  protected readonly tabs = TABS;
  protected readonly zoneLabel = ZONE_LABEL;
  protected readonly tab = computed<Tab>(() => TABS.find((t) => t.id === this.aba())?.id ?? 'noticias');
  protected readonly data = signal<ClubPageData | null>(null);
  protected readonly state = signal<'loading' | 'ok' | 'error'>('loading');
  protected readonly error = signal('');
  protected readonly favError = signal('');

  protected readonly upcoming = computed(() => (this.data()?.matches ?? []).filter((m) => m.state !== 'encerrado').reverse());
  protected readonly played = computed(() => (this.data()?.matches ?? []).filter((m) => m.state === 'encerrado'));
  /** Números da abertura: posição na última Série A, títulos e temporadas desde 2000. */
  protected readonly introCounters = computed<IntroCounter[]>(() => {
    const d = this.data();
    if (!d) return [];
    const out: IntroCounter[] = [];
    if (d.current) out.push({ value: d.current.position, suffix: 'º', label: `no Brasileirão ${d.current.year}` });
    out.push({ value: d.titles.length, label: d.titles.length === 1 ? 'título brasileiro' : 'títulos brasileiros' });
    out.push({ value: d.history.length, label: 'Séries A desde 2000' });
    return out;
  });
  protected readonly isFavorite = computed(() => this.favorites.isFavorite(this.data()?.club.id));

  constructor() {
    effect(() => {
      const slug = this.slug();
      untracked(() => void this.load(slug));
    });
  }

  private async load(slug: string): Promise<void> {
    this.state.set('loading');
    try {
      const d = await firstValueFrom(this.api.club(slug));
      this.data.set(d);
      this.state.set('ok');
      this.title.setTitle(`${d.club.name} · Arquibancada`);
    } catch (e) {
      this.error.set(apiMessage(e, 'Não deu para carregar o clube.'));
      this.state.set('error');
    }
  }

  protected async toggleFavorite(): Promise<void> {
    const id = this.data()?.club.id;
    if (!id) return;
    this.favError.set('');
    try {
      await this.favorites.toggle(id);
    } catch (e) {
      this.favError.set(apiMessage(e, 'Não deu para salvar seu clube agora.'));
    }
  }
}
