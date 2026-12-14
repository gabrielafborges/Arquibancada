import { DatePipe, NgTemplateOutlet } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { FavoriteClubService } from '@core/football/favorite-club.service';
import { FootballApiService } from '@core/football/football-api.service';
import type { ClubBadge, FeedItem, HomeFeed, MatchSide, Season, StandingsResponse } from '@core/football/football.models';
import { ClubCrestComponent } from '@shared/club-crest.component';
import { NewsCardComponent } from '@shared/news-card.component';
import { RailComponent } from '@shared/rail.component';
import { TimeAgoPipe } from '@shared/time-ago.pipe';
import { catchError, of, switchMap } from 'rxjs';
import { ChampionQuizComponent } from './components/champion-quiz.component';

const DAY = 86_400_000;

/**
 * Capa no formato dos grandes sites de liga: blocos empilhados, cada um num painel.
 * Notícias, vídeos e placares vêm da ESPN (pela nossa API); tabela e quiz, do nosso banco.
 */
@Component({
  selector: 'app-home-page',
  imports: [RouterLink, DatePipe, NgTemplateOutlet, ClubCrestComponent, NewsCardComponent, RailComponent, TimeAgoPipe, ChampionQuizComponent],
  template: `
    <div class="container home">
      <header class="intro">
        <div class="intro-title-box">
          <h1 class="display display-fade intro-title">O Brasileirão<br />inteiro,<br />num lugar só.</h1>
        </div>
        <div class="intro-side">
          <p>Notícias, resultados, estatísticas e a tabela de todas as edições desde 2000.</p>
          <div class="intro-actions">
            <a class="btn btn-primary" routerLink="/jogos">Ver os jogos</a>
            <a class="btn btn-quiet" routerLink="/tabela">Tabela {{ nextSeason() ?? '' }}</a>
          </div>
        </div>
      </header>

      <!-- Últimas notícias -->
      <section class="panel" aria-labelledby="t-news">
        <h2 id="t-news" class="panel-title">Últimas notícias</h2>
        @if (feed(); as f) {
          @if (f.news.length) {
            <ul class="news-grid">
              @for (n of visibleNews(); track n.id; let i = $index) {
                <li><app-news-card [item]="n" [eager]="i < 3" /></li>
              }
            </ul>
            @if (f.news.length > 6) {
              <div class="more">
                <button class="btn btn-quiet btn-sm" type="button" (click)="allNews.set(!allNews())" [attr.aria-expanded]="allNews()">
                  {{ allNews() ? 'Ver menos' : 'Ver mais notícias' }}
                </button>
              </div>
            }
          } @else {
            <p class="empty">As notícias não carregaram agora. Tente de novo daqui a pouco.</p>
          }
        } @else {
          <div class="news-grid">
            @for (i of [1, 2, 3]; track i) {
              <div class="skeleton" style="aspect-ratio: 4 / 3.6"></div>
            }
          </div>
        }
      </section>

      <!-- Vídeos -->
      @if (feed()?.videos?.length) {
        <section class="bare">
          <app-rail heading="Vídeos" style="--rail-item: 600px">
            @for (v of feed()!.videos; track v.id) {
              <a class="video" [href]="v.url" target="_blank" rel="noopener noreferrer">
                <span class="thumb">
                  @if (v.image) {
                    <img [src]="v.image" [alt]="v.imageAlt" width="600" height="338" loading="lazy" decoding="async" referrerpolicy="no-referrer" />
                  }
                  <span class="play" aria-hidden="true">
                    <svg viewBox="0 0 24 24" width="14" height="14"><path d="M8 5v14l11-7z" fill="currentColor" /></svg>
                  </span>
                </span>
                <span class="video-title">
                  @if (isNew(v)) {
                    <span class="new">Novo</span>
                  }
                  {{ v.title }}
                </span>
              </a>
            }
          </app-rail>
        </section>
      }

      <!-- Resultados -->
      @if (feed()?.round; as round) {
        <section class="panel stage results">
          <app-rail [heading]="roundTitle()" style="--rail-item: 380px">
            <a railExtra class="btn btn-quiet btn-sm only-wide" routerLink="/jogos">Todos os jogos</a>
            @for (m of round.matches; track m.id) {
              <a class="match" [routerLink]="['/jogos', m.id]" [style.--home]="m.home.club?.primaryColor ?? '#3b4a6b'" [style.--away]="m.away.club?.primaryColor ?? '#3b4a6b'">
                <span class="score-board">
                  <ng-container [ngTemplateOutlet]="crest" [ngTemplateOutletContext]="{ side: m.home }" />
                  <span class="score">
                    <b [class.lost]="m.state === 'encerrado' && m.away.winner">{{ m.home.score ?? '' }}</b>
                    <i>{{ m.state === 'agendado' ? 'x' : '–' }}</i>
                    <b [class.lost]="m.state === 'encerrado' && m.home.winner">{{ m.away.score ?? '' }}</b>
                  </span>
                  <ng-container [ngTemplateOutlet]="crest" [ngTemplateOutletContext]="{ side: m.away }" />
                </span>
                <strong>{{ sideName(m.home) }} {{ m.home.score ?? '' }}{{ m.state === 'agendado' ? ' x ' : '–' }}{{ m.away.score ?? '' }} {{ sideName(m.away) }}</strong>
                <span class="meta">
                  @switch (m.state) {
                    @case ('ao_vivo') { <span class="live">Ao vivo</span> }
                    @case ('encerrado') { Encerrado }
                    @default { Agendado }
                  }
                  · {{ m.date | date: 'dd/MM, HH:mm' }}
                </span>
              </a>
            }
          </app-rail>
        </section>
      }

      <!-- Novidades da bola -->
      @if (market().length) {
        <section class="panel">
          <app-rail heading="Novidades da bola" style="--rail-item: 380px">
            <a railExtra class="btn btn-quiet btn-sm" routerLink="/novidades-da-bola">Ver tudo</a>
            @for (n of market(); track n.id) {
              <app-news-card class="snap" [item]="n" />
            }
          </app-rail>
        </section>
      }

      <ng-template #crest let-side="side">
        @if (side.club) {
          <app-club-crest [club]="side.club" [size]="72" />
        } @else if (side.logoUrl) {
          <img class="logo" [src]="side.logoUrl" alt="" width="72" height="72" loading="lazy" />
        } @else {
          <span class="abbr">{{ side.abbreviation }}</span>
        }
      </ng-template>

      <!-- Estatísticas -->
      <section class="panel" aria-labelledby="t-stats">
        <h2 id="t-stats" class="panel-title">Estatísticas {{ feed()?.leaders?.season ?? finalTable()?.season?.year ?? '' }}</h2>
        <div class="stats">
          @if (feed()?.leaders; as l) {
            <div class="stat-card">
              <h3>Artilharia</h3>
              <ol class="leaders">
                @for (p of l.goals; track p.rank) {
                  <li [class.first]="p.rank === 1">
                    <span class="rank">{{ p.rank }}</span>
                    @if (p.club) {
                      <app-club-crest [club]="p.club" [size]="22" />
                    }
                    <span class="who">{{ p.name }}<small>{{ p.club?.shortName }}</small></span>
                    <span class="value">{{ p.value }}<small>gols</small></span>
                  </li>
                }
              </ol>
            </div>
            <div class="stat-card">
              <h3>Assistências</h3>
              <ol class="leaders">
                @for (p of l.assists; track p.rank) {
                  <li [class.first]="p.rank === 1">
                    <span class="rank">{{ p.rank }}</span>
                    @if (p.club) {
                      <app-club-crest [club]="p.club" [size]="22" />
                    }
                    <span class="who">{{ p.name }}<small>{{ p.club?.shortName }}</small></span>
                    <span class="value">{{ p.value }}<small>assist.</small></span>
                  </li>
                }
              </ol>
            </div>
          }
          @if (finalTable(); as t) {
            <div class="stat-card">
              <div class="card-head">
                <div>
                  <h3>Classificação final</h3>
                  <p class="showing" aria-live="polite">Mostrando a edição de {{ t.season.year }}</p>
                </div>
                <select class="input season" aria-label="Ver outra edição do Brasileirão" (change)="chosenYear.set(+$any($event.target).value)">
                  @for (y of tableYears(); track y) {
                    <option [value]="y" [selected]="y === t.season.year">{{ y }}</option>
                  }
                </select>
              </div>
              <ol class="mini">
                @for (r of miniRows(); track r.club.id) {
                  <li [class.fav]="favorites.isFavorite(r.club.id)" [class.gap]="r.position > 6 && $index === 6">
                    <span class="rank">{{ r.position }}</span>
                    <app-club-crest [club]="r.club" [size]="20" />
                    <span class="who">{{ r.club.shortName }}</span>
                    <span class="value">{{ r.points }}</span>
                  </li>
                }
              </ol>
              <div class="facts">
                @if (bestAttack(); as b) {
                  <p><span>Melhor ataque</span><strong>{{ b.club.shortName }} · {{ b.goalsFor }} gols</strong></p>
                }
                @if (bestDefense(); as b) {
                  <p><span>Melhor defesa</span><strong>{{ b.club.shortName }} · {{ b.goalsAgainst }} sofridos</strong></p>
                }
              </div>
              <a class="full-table" [routerLink]="['/tabela', t.season.year]">Ver a tabela completa de {{ t.season.year }}</a>
            </div>
          } @else {
            <div class="skeleton" style="height: 320px"></div>
          }
        </div>
      </section>

      <!-- Quiz + Do seu clube -->
      <div class="split">
        <section class="panel" aria-labelledby="t-quiz">
          <h2 id="t-quiz" class="panel-title">Quiz: campeões desde 2000</h2>
          @if (seasons().length) {
            <app-champion-quiz [seasons]="seasons()" />
          } @else {
            <div class="skeleton" style="height: 240px"></div>
          }
        </section>

        <section class="panel" aria-labelledby="t-club">
          <h2 id="t-club" class="panel-title">
            @if (favoriteClub(); as c) {
              <app-club-crest [club]="c" [size]="28" /> Do seu clube
            } @else {
              Do seu clube
            }
          </h2>
          @if (!favoriteClub()) {
            <p class="empty">Você ainda não escolheu um clube do coração.</p>
            <a class="btn btn-primary btn-sm" routerLink="/tabela">Escolher clube</a>
          } @else if (clubItems().length) {
            <ul class="club-news">
              @for (n of clubItems(); track n.id) {
                <li>
                  <a [href]="n.url" target="_blank" rel="noopener noreferrer">
                    @if (n.image) {
                      <img [src]="n.image" [alt]="n.imageAlt" width="112" height="63" loading="lazy" referrerpolicy="no-referrer" />
                    }
                    <span>
                      <strong>{{ n.title }}</strong>
                      <small>{{ n.kind === 'video' ? 'Vídeo' : 'Notícia' }} · {{ n.published | timeAgo }}</small>
                    </span>
                  </a>
                </li>
              }
            </ul>
          } @else {
            <p class="empty">Nada novo do {{ favoriteClub()!.shortName }} entre as notícias de agora.</p>
          }
        </section>
      </div>

      <p class="credit">Notícias, vídeos, placares e estatísticas de jogadores: ESPN. Tabelas: ESPN e Wikipédia. Projeto pessoal, sem vínculo com a CBF.</p>
    </div>
  `,
  styles: `
    .home { display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--space-6); padding-block: calc(var(--header-h) + var(--space-6)) var(--space-8); }
    /* Abertura: título enorme em caixa alta, com as linhas apagando */
    .intro { display: grid; grid-template-columns: minmax(0, 1fr) 320px; align-items: end; gap: var(--space-6); padding-block: var(--space-6) var(--space-4); }
    /* O tamanho segue a largura da coluna (cqi), não da tela: a linha mais longa ("O BRASILEIRÃO") ocupa ~10,5 em,
       então 9cqi deixa folga até com zoom do navegador. O padding evita cortar o til e a vírgula no degradê. */
    .intro-title-box { container-type: inline-size; min-width: 0; }
    .intro-title { font-size: min(5.4rem, 9cqi); padding-block: 0.06em 0.1em; }
    .intro-side p { margin: 0 0 var(--space-5); max-width: 40ch; font-size: 18px; line-height: 1.6; color: var(--text-2); }
    .intro-actions { display: flex; flex-wrap: wrap; gap: var(--space-2); }

    /* Seções: sem caixa, separadas por uma linha fina; só os resultados viram palco escuro */
    .panel { padding-top: var(--space-6); border-top: 1px solid var(--line); }
    .panel.stage { padding: var(--space-6); border: 0; border-radius: var(--radius-lg); }
    .bare { padding-inline: 0; }
    .panel-title { display: flex; align-items: center; gap: var(--space-3); margin: 0 0 var(--space-5); font-size: clamp(1.4rem, 2.6vw, 2rem); font-weight: var(--display-weight); font-stretch: var(--display-stretch); letter-spacing: -0.01em; line-height: 1; text-transform: uppercase; }
    .panel-head { display: flex; align-items: baseline; justify-content: space-between; gap: var(--space-3); flex-wrap: wrap; margin-bottom: var(--space-4); }
    .panel-head .panel-title { margin: 0; }
    .panel-head a { font-size: 14px; }
    .empty { margin: 0 0 var(--space-4); color: var(--text-2); }
    .meta { display: flex; align-items: center; gap: 6px; font-size: 13px; color: var(--text-3); }
    img { display: block; }

    /* Notícias */
    .news-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: var(--space-6) var(--space-5); margin: 0; padding: 0; list-style: none; }
    .snap { scroll-snap-align: start; }
    .more { display: flex; justify-content: center; margin-top: var(--space-5); }

    /* Vídeos */
    /* Vídeos: miniatura inteira em 16:9 (o banner da ESPN tem texto) e título embaixo, sem tapar a imagem */
    .video { position: relative; display: grid; gap: var(--space-3); color: inherit; text-decoration: none; scroll-snap-align: start; }
    .thumb { position: relative; display: block; aspect-ratio: 16 / 9; overflow: hidden; border-radius: var(--radius); background: var(--surface-2); }
    .thumb img { width: 100%; height: 100%; object-fit: cover; transition: transform var(--dur-panel) var(--ease-out); }
    .new { display: inline-block; margin-right: 6px; padding: 1px 8px; vertical-align: 2px; line-height: 1.5; border-radius: var(--radius-sm); background: var(--accent); color: var(--on-accent); font-size: 12px; font-weight: 800; }
    /* Play no canto de baixo: o texto dos banners fica no alto */
    .play { position: absolute; left: 12px; bottom: 12px; z-index: 1; display: grid; place-items: center; width: 34px; height: 34px; border-radius: 50%; background: rgba(5, 8, 16, 0.75); color: #fff; }
    .video-title { font-size: 18px; font-weight: 700; line-height: 1.35; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }

    /* Placares */
    .match { display: grid; align-content: start; gap: var(--space-2); color: inherit; text-decoration: none; scroll-snap-align: start; }
    .score-board { display: grid; grid-template-columns: 1fr auto 1fr; align-items: center; justify-items: center; aspect-ratio: 16 / 9; padding: var(--space-4); border-radius: var(--radius); transition: background-color var(--dur-hover) ease;
      background:
        radial-gradient(circle at 20% 50%, color-mix(in srgb, var(--home) 55%, transparent) 0, transparent 38%),
        radial-gradient(circle at 80% 50%, color-mix(in srgb, var(--away) 55%, transparent) 0, transparent 38%),
        var(--surface); }
    .score { display: flex; align-items: center; gap: var(--space-2); font-size: 52px; font-weight: var(--display-weight); font-stretch: var(--display-stretch); line-height: 1; }
    .score i { font-style: normal; font-size: 24px; color: var(--text-3); }
    .score .lost { color: var(--text-3); }
    .logo { width: 72px; height: 72px; object-fit: contain; }
    .abbr { display: grid; place-items: center; width: 72px; height: 72px; border-radius: 50%; background: var(--surface-3); font-weight: 800; }
    .match strong { font-size: 18px; font-weight: 700; }
    .live { color: var(--loss); font-weight: 700; }

    /* Estatísticas */
    .stats { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: var(--space-4); }
    .stat-card { padding: var(--space-4); border-radius: var(--radius); background: var(--surface-2); }
    .stat-card h3 { margin: 0 0 var(--space-3); font-size: 15px; font-weight: 700; color: var(--text-2); }
    .card-head { display: flex; align-items: flex-start; justify-content: space-between; gap: var(--space-3); margin-bottom: var(--space-3); }
    .card-head h3 { margin: 0; }
    .showing { margin: 2px 0 0; font-size: 13px; color: var(--text-3); }
    .season { width: auto; height: 40px; padding-left: var(--space-3); font-size: 15px; font-weight: 700; }
    .full-table { display: inline-block; margin-top: var(--space-3); font-size: 14px; font-weight: 600; color: var(--text); text-underline-offset: 3px; }
    .leaders, .mini { display: grid; margin: 0; padding: 0; list-style: none; }
    .leaders li, .mini li { display: grid; grid-template-columns: 22px auto 1fr auto; align-items: center; gap: var(--space-3); min-height: 48px; border-top: 1px solid var(--line); }
    .leaders li:first-child, .mini li:first-child { border-top: 0; }
    .mini li { min-height: 38px; }
    .mini li.gap { border-top: 1px dashed var(--line-strong); }
    .mini li.fav { background: var(--accent-soft); margin-inline: calc(-1 * var(--space-2)); padding-inline: var(--space-2); border-radius: var(--radius-sm); }
    .rank { font-size: 14px; font-weight: 600; color: var(--text-3); }
    .who { display: grid; font-weight: 600; line-height: 1.2; min-width: 0; }
    .who small { font-size: 12px; font-weight: 500; color: var(--text-3); }
    .value { display: grid; justify-items: end; font-size: 18px; font-weight: 800; line-height: 1.1; }
    .value small { font-size: 11px; font-weight: 500; color: var(--text-3); }
    .leaders li.first .value { font-size: 24px; color: var(--accent-text); }
    .facts { display: grid; gap: var(--space-2); margin-top: var(--space-3); padding-top: var(--space-3); border-top: 1px solid var(--line); }
    .facts p { display: flex; justify-content: space-between; gap: var(--space-2); margin: 0; font-size: 14px; }
    .facts span { color: var(--text-3); }

    /* Quiz e clube */
    /* Quiz e "Do seu clube" um embaixo do outro */
    .split { display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--space-6); }
    .club-news { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 340px), 1fr)); gap: var(--space-4) var(--space-5); margin: 0; padding: 0; list-style: none; }
    .club-news a { display: grid; grid-template-columns: 112px 1fr; gap: var(--space-3); color: inherit; text-decoration: none; }
    .club-news img { width: 112px; height: 63px; object-fit: cover; border-radius: var(--radius-sm); }
    .club-news strong { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; font-size: 15px; line-height: 1.3; }
    .club-news small { display: block; margin-top: 4px; font-size: 12px; color: var(--text-3); }

    .credit { margin: 0; font-size: 13px; color: var(--text-3); }

    .thumb img { transition: transform var(--dur-calm-img) var(--ease-calm); }
    .score-board { transition: background-color var(--dur-calm) var(--ease-calm); }
    .club-news strong { text-decoration: underline; text-decoration-color: transparent; text-underline-offset: 3px; transition: text-decoration-color var(--dur-calm) var(--ease-calm); }
    @media (hover: hover) and (pointer: fine) {
      .video:hover .thumb img { transform: scale(1.03); }
      .club-news a:hover strong { text-decoration-color: currentColor; }
      .match:hover .score-board { background: var(--surface-3); }
    }
    @media (max-width: 1100px) {
      .news-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
      .stats { grid-template-columns: 1fr 1fr; }
    }
    @media (max-width: 1000px) {
      .intro { grid-template-columns: minmax(0, 1fr); }
    }
    @media (max-width: 860px) {
      .only-wide { display: none; }
    }
    @media (max-width: 640px) {
      .home { gap: var(--space-4); padding-top: calc(var(--header-h) + var(--space-4)); }
      .intro { grid-template-columns: minmax(0, 1fr); gap: var(--space-4); padding-top: var(--space-4); }
      .panel.stage { padding: var(--space-4); }
      .panel { padding: var(--space-5) 0 0; }
      .news-grid { grid-template-columns: minmax(0, 1fr); }
      .stats { grid-template-columns: 1fr; }
    }
    @media (prefers-reduced-motion: reduce) {
      .thumb img { transition: none; }
    }
  `,
})
export class HomePage {
  private readonly football = inject(FootballApiService);
  protected readonly favorites = inject(FavoriteClubService);

  protected readonly feed = toSignal(this.football.home().pipe(catchError(() => of<HomeFeed>({ news: [], videos: [], round: null, leaders: null }))), {
    initialValue: null,
  });
  protected readonly seasons = toSignal(this.football.seasons$.pipe(catchError(() => of([] as Season[]))), { initialValue: [] as Season[] });
  protected readonly nextSeason = computed(() => this.seasons().reduce<number | null>((max, x) => (max === null || x.year > max ? x.year : max), null));
  private readonly clubs = toSignal(this.football.clubs$.pipe(catchError(() => of([] as ClubBadge[]))), { initialValue: [] as ClubBadge[] });
  private readonly clubById = computed(() => new Map(this.clubs().map((c) => [c.id, c])));

  /** Edições encerradas, da mais nova para a mais antiga (a próxima temporada ainda não tem jogos). */
  protected readonly tableYears = computed(() => this.seasons().filter((x) => x.finished).map((x) => x.year));
  /** Edição escolhida no seletor; sem escolha, a última encerrada em pontos corridos. */
  protected readonly chosenYear = signal<number | null>(null);
  private readonly tableYear = computed(
    () => this.chosenYear() ?? this.seasons().find((x) => x.finished && x.format === 'pontos_corridos')?.year ?? null,
  );
  protected readonly finalTable = toSignal(
    toObservable(this.tableYear).pipe(
      switchMap((y) => (y ? this.football.standings(y).pipe(catchError(() => of(null as StandingsResponse | null))) : of(null))),
    ),
    { initialValue: null },
  );

  protected readonly allNews = signal(false);
  protected readonly visibleNews = computed(() => (this.feed()?.news ?? []).slice(0, this.allNews() ? 9 : 6));
  protected readonly market = toSignal(this.football.market().pipe(catchError(() => of([] as FeedItem[]))), { initialValue: [] as FeedItem[] });

  protected readonly roundTitle = computed(() => {
    const r = this.feed()?.round;
    if (!r) return '';
    return r.matches.every((m) => m.state === 'encerrado') ? `Resultados da última rodada${r.season ? ' de ' + r.season : ''}` : 'Jogos da rodada';
  });

  protected readonly miniRows = computed(() => {
    const all = this.finalTable()?.rows ?? [];
    const top = all.slice(0, 6);
    const fav = all.find((r) => this.favorites.isFavorite(r.club.id));
    return fav && fav.position > 6 ? [...top, fav] : top;
  });
  protected readonly bestAttack = computed(() => [...(this.finalTable()?.rows ?? [])].sort((a, b) => b.goalsFor - a.goalsFor)[0] ?? null);
  protected readonly bestDefense = computed(() => [...(this.finalTable()?.rows ?? [])].sort((a, b) => a.goalsAgainst - b.goalsAgainst)[0] ?? null);

  protected readonly favoriteClub = computed(() => this.clubById().get(this.favorites.clubId() ?? '') ?? null);
  protected readonly clubItems = computed(() => {
    const id = this.favorites.clubId();
    const f = this.feed();
    if (!id || !f) return [];
    return [...f.news, ...f.videos]
      .filter((i) => i.clubIds.includes(id))
      .sort((a, b) => b.published.localeCompare(a.published))
      .slice(0, 5);
  });

  protected sideName(side: MatchSide): string {
    return side.club?.shortName ?? side.name;
  }

  protected isNew(item: FeedItem): boolean {
    return Date.now() - Date.parse(item.published) < DAY;
  }
}
