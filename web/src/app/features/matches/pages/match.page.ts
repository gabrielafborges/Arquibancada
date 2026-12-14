import { DatePipe } from '@angular/common';
import { Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { Title } from '@angular/platform-browser';
import { RouterLink } from '@angular/router';
import { FootballApiService } from '@core/football/football-api.service';
import type { Lineup, MatchDetail, MatchEvent, MatchSide } from '@core/football/football.models';
import { apiMessage } from '@core/http/api-error';
import { SideCrestComponent } from '@shared/side-crest.component';
import { firstValueFrom } from 'rxjs';

type Tab = 'lances' | 'escalacoes' | 'estatisticas';

const EVENT_LABEL: Record<MatchEvent['kind'], string> = {
  gol: 'Gol',
  gol_contra: 'Gol contra',
  penalti: 'Gol de pênalti',
  amarelo: 'Cartão amarelo',
  vermelho: 'Cartão vermelho',
  substituicao: 'Substituição',
};

/** Página da partida: placar, gols, estatísticas, escalações e lance a lance, sem sair do site. */
@Component({
  selector: 'app-match-page',
  imports: [RouterLink, DatePipe, SideCrestComponent],
  template: `
    <section class="page">
      <div class="container narrow">
        <a class="back" routerLink="/jogos">← Todos os jogos</a>

        @switch (state()) {
          @case ('loading') {
            <div class="skeleton" style="height: 320px"></div>
            <div class="skeleton" style="height: 480px; margin-top: 16px"></div>
          }
          @case ('error') {
            <div class="state-box" role="alert">
              {{ error() }}
              <button class="btn btn-quiet btn-sm" type="button" (click)="reload()">Tentar de novo</button>
            </div>
          }
          @default {
            @let m = match()!;
            <article class="board stage" aria-labelledby="placar" [style.--home]="m.home.club?.primaryColor ?? '#3b4a6b'" [style.--away]="m.away.club?.primaryColor ?? '#3b4a6b'">
              <header class="board-top">
                <span>Brasileirão Série A · {{ m.date | date: "EEE, dd/MM 'às' HH:mm" }}</span>
                <strong [class.live]="m.state === 'ao_vivo'">{{ m.state === 'ao_vivo' ? (m.clock || 'Ao vivo') : m.state === 'encerrado' ? 'Encerrado' : 'Agendado' }}</strong>
              </header>

              <h1 id="placar" class="sr-only">{{ name(m.home) }} {{ m.home.score ?? '' }} x {{ m.away.score ?? '' }} {{ name(m.away) }}</h1>
              <div class="scoreline" aria-hidden="true">
                <a class="team" [routerLink]="m.home.club ? ['/clubes', m.home.club.slug] : null">
                  <app-side-crest [side]="m.home" [size]="88" />
                  <span class="team-name"><span class="full">{{ name(m.home) }}</span><span class="short">{{ m.home.club?.abbreviation ?? m.home.abbreviation }}</span></span>
                  @if (m.positions.home) {
                    <span class="pos">{{ m.positions.home }}º</span>
                  }
                </a>
                <div class="score">
                  <b [class.dim]="m.state === 'encerrado' && m.away.winner">{{ m.home.score ?? '' }}</b>
                  <i>×</i>
                  <b [class.dim]="m.state === 'encerrado' && m.home.winner">{{ m.away.score ?? '' }}</b>
                </div>
                <a class="team" [routerLink]="m.away.club ? ['/clubes', m.away.club.slug] : null">
                  <app-side-crest [side]="m.away" [size]="88" />
                  <span class="team-name"><span class="full">{{ name(m.away) }}</span><span class="short">{{ m.away.club?.abbreviation ?? m.away.abbreviation }}</span></span>
                  @if (m.positions.away) {
                    <span class="pos">{{ m.positions.away }}º</span>
                  }
                </a>
              </div>

              @if (goals().home.length || goals().away.length) {
                <div class="scorers">
                  <ul [attr.aria-label]="'Gols do ' + name(m.home)">
                    @for (g of goals().home; track $index) {
                      <li>{{ g.player }} {{ g.minute }}{{ g.kind === 'penalti' ? ' (pên.)' : g.kind === 'gol_contra' ? ' (contra)' : '' }}</li>
                    }
                  </ul>
                  <svg class="ball" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M12 7l4 3-1.5 4.5h-5L8 10z" fill="currentColor"/></svg>
                  <ul class="right" [attr.aria-label]="'Gols do ' + name(m.away)">
                    @for (g of goals().away; track $index) {
                      <li>{{ g.player }} {{ g.minute }}{{ g.kind === 'penalti' ? ' (pên.)' : g.kind === 'gol_contra' ? ' (contra)' : '' }}</li>
                    }
                  </ul>
                </div>
              }
            </article>

            <div class="tabs" role="tablist" aria-label="Detalhes do jogo">
              @for (t of tabs; track t.id) {
                <button
                  type="button"
                  role="tab"
                  [id]="'aba-' + t.id"
                  [attr.aria-selected]="tab() === t.id"
                  [attr.aria-controls]="'painel-' + t.id"
                  [attr.tabindex]="tab() === t.id ? 0 : -1"
                  (click)="tab.set(t.id)"
                  (keydown.arrowRight)="move(1)"
                  (keydown.arrowLeft)="move(-1)"
                >
                  {{ t.label }}
                </button>
              }
            </div>

            <div class="panel" role="tabpanel" [id]="'painel-' + tab()" [attr.aria-labelledby]="'aba-' + tab()">
              @switch (tab()) {
                @case ('estatisticas') {
                  @if (m.stats.length) {
                    <div class="stats-head">
                      <app-side-crest [side]="m.home" [size]="28" />
                      <span>Estatísticas dos times</span>
                      <app-side-crest [side]="m.away" [size]="28" />
                    </div>
                    <dl class="stats">
                      @for (s of m.stats; track s.key) {
                        <div class="stat">
                          <dd class="v" [class.best]="s.better === 'home'">{{ s.home }}</dd>
                          <dt>{{ s.label }}</dt>
                          <dd class="v" [class.best]="s.better === 'away'">{{ s.away }}</dd>
                        </div>
                      }
                    </dl>
                  } @else {
                    <p class="empty">As estatísticas aparecem quando o jogo começar.</p>
                  }
                }
                @case ('escalacoes') {
                  @if (m.lineups.home || m.lineups.away) {
                    <div class="lineups">
                      @for (side of sides; track side) {
                        @let l = m.lineups[side];
                        <section [attr.aria-label]="'Escalação do ' + name(m[side])">
                          <h2><app-side-crest [side]="m[side]" [size]="24" /> {{ name(m[side]) }} @if (l?.formation) {<span>{{ l!.formation }}</span>}</h2>
                          @if (l) {
                            <ol class="players">
                              @for (p of l.starters; track $index) {
                                <li><b>{{ p.jersey }}</b> {{ p.name }} <small>{{ p.position }}</small>@if (p.subbedOut) {<span class="out" title="Substituído">▼</span>}</li>
                              }
                            </ol>
                            @if (usedBench(l).length) {
                              <h3>Entraram</h3>
                              <ol class="players">
                                @for (p of usedBench(l); track $index) {
                                  <li><b>{{ p.jersey }}</b> {{ p.name }}<span class="in" title="Entrou">▲</span></li>
                                }
                              </ol>
                            }
                          } @else {
                            <p class="empty">Escalação não divulgada.</p>
                          }
                        </section>
                      }
                    </div>
                  } @else {
                    <p class="empty">As escalações saem perto do início do jogo.</p>
                  }
                }
                @default {
                  @if (m.events.length) {
                    <h2 class="sub">Principais lances</h2>
                    <ol class="events">
                      @for (e of m.events; track $index) {
                        <li [class.away]="e.side === 'away'">
                          <span class="min">{{ e.minute }}</span>
                          <span class="icon" [attr.data-kind]="e.kind" aria-hidden="true"></span>
                          <span>
                            <strong>{{ e.player }}</strong>
                            <small>{{ eventLabel[e.kind] }}{{ e.detail ? (e.kind === 'substituicao' ? ' · saiu ' : ' · assistência de ') + e.detail : '' }} · {{ name(m[e.side]) }}</small>
                          </span>
                        </li>
                      }
                    </ol>
                  }
                  @if (m.commentary.length) {
                    <h2 class="sub">Minuto a minuto</h2>
                    <ol class="commentary">
                      @for (c of m.commentary; track $index) {
                        <li [class.goal]="c.text.startsWith('Gol')"><span class="min">{{ c.minute }}</span><p>{{ c.text }}</p></li>
                      }
                    </ol>
                  } @else if (!m.events.length) {
                    <p class="empty">O lance a lance aparece quando a bola rolar.</p>
                  }
                }
              }
            </div>

            <footer class="info">
              @if (m.venue) {
                <p><span>Local</span> {{ m.venue.name }}{{ m.venue.city ? ', ' + m.venue.city : '' }}</p>
              }
              @if (m.referee) {
                <p><span>Árbitro</span> {{ m.referee }}</p>
              }
              @if (m.attendance) {
                <p><span>Público</span> {{ m.attendance.toLocaleString('pt-BR') }}</p>
              }
              <p class="note">Horário de Brasília. Dados: ESPN.</p>
            </footer>
          }
        }
      </div>
    </section>
  `,
  styles: `
    .narrow { max-width: 880px; }
    .back { display: inline-block; margin-bottom: var(--space-4); font-size: 15px; }
    /* Placar como palco: fundo escuro com o brilho da cor de cada clube atrás do escudo */
    .board { position: relative; overflow: hidden; padding: var(--space-5) var(--space-6) var(--space-6); border-radius: var(--radius-lg);
      background:
        radial-gradient(circle at 18% 58%, color-mix(in srgb, var(--home) 60%, transparent) 0, transparent 34%),
        radial-gradient(circle at 82% 58%, color-mix(in srgb, var(--away) 60%, transparent) 0, transparent 34%),
        var(--bg); }
    .board > * { position: relative; }
    .board-top { display: flex; justify-content: space-between; gap: var(--space-3); font-size: 14px; color: var(--text-3); }
    .board-top strong { color: var(--text); }
    .board-top .live { color: var(--loss); }
    .scoreline { display: grid; grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr); align-items: center; gap: var(--space-4); margin-top: var(--space-5); }
    .team { display: grid; justify-items: center; gap: var(--space-2); color: inherit; text-decoration: none; }
    .team-name { max-width: 100%; font-size: 20px; font-weight: var(--display-weight); font-stretch: var(--display-stretch); text-transform: uppercase; text-align: center; }
    .team-name .short { display: none; }
    .pos { padding: 2px 10px; border-radius: var(--radius-pill); background: var(--surface-3); font-size: 13px; font-weight: 700; color: var(--text-2); }
    .score { display: flex; align-items: center; gap: var(--space-4); font-size: clamp(3rem, 8vw, 5rem); font-weight: var(--display-weight); font-stretch: var(--display-stretch); line-height: 1; }
    .score i { font-style: normal; font-size: 0.45em; color: var(--text-3); }
    .score .dim { color: var(--text-3); }
    .scorers { display: grid; grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr); gap: var(--space-4); margin-top: var(--space-5); padding-top: var(--space-4); border-top: 1px solid var(--line); font-size: 14px; color: var(--text-2); }
    .scorers ul { display: grid; gap: 4px; margin: 0; padding: 0; list-style: none; }
    .scorers .right { text-align: right; }
    .ball { margin-top: 2px; color: var(--text-3); }

    .tabs { display: grid; grid-template-columns: repeat(3, 1fr); margin-top: var(--space-5); border-bottom: 1px solid var(--line); }
    .tabs button { position: relative; min-height: 52px; border: 0; background: none; color: var(--text-3); font: inherit; font-size: 15px; font-weight: 700; cursor: pointer; }
    .tabs button[aria-selected='true'] { color: var(--text); }
    .tabs button[aria-selected='true']::after { content: ''; position: absolute; left: 20%; right: 20%; bottom: -1px; height: 3px; border-radius: 3px 3px 0 0; background: var(--indicator); }

    .panel { padding: var(--space-5) 0; }
    .empty { color: var(--text-2); }
    .stats-head { display: grid; grid-template-columns: auto 1fr auto; align-items: center; gap: var(--space-3); margin-bottom: var(--space-3); text-align: center; font-weight: 700; color: var(--text-2); }
    .stats { display: grid; margin: 0; }
    .stat { display: grid; grid-template-columns: 72px 1fr 72px; align-items: center; min-height: 48px; border-top: 1px solid var(--line); }
    .stat dt { text-align: center; font-size: 15px; color: var(--text-2); }
    .v { justify-self: start; margin: 0; padding: 3px 12px; border-radius: var(--radius-pill); font-size: 16px; font-weight: 700; }
    .stat .v:last-child { justify-self: end; }
    .v.best { background: var(--accent); color: var(--on-accent); }

    .lineups { display: grid; grid-template-columns: 1fr 1fr; gap: var(--space-6); }
    .lineups h2 { display: flex; align-items: center; gap: var(--space-2); margin: 0 0 var(--space-3); font-size: 17px; }
    .lineups h2 span { margin-left: auto; font-size: 14px; color: var(--text-3); }
    .lineups h3 { margin: var(--space-4) 0 var(--space-2); font-size: 14px; color: var(--text-3); }
    .players { display: grid; margin: 0; padding: 0; list-style: none; }
    .players li { display: flex; align-items: center; gap: var(--space-2); min-height: 40px; border-top: 1px solid var(--line); }
    .players b { width: 2.2ch; color: var(--text-3); text-align: right; }
    .players small { margin-left: auto; color: var(--text-3); font-size: 12px; }
    .out { color: var(--loss); font-size: 11px; }
    .in { margin-left: auto; color: var(--win); font-size: 11px; }

    .sub { margin: 0 0 var(--space-3); font-size: 17px; }
    .events, .commentary { display: grid; margin: 0 0 var(--space-6); padding: 0; list-style: none; }
    .events li { display: grid; grid-template-columns: 56px 20px 1fr; align-items: center; gap: var(--space-3); min-height: 52px; border-top: 1px solid var(--line); }
    .events strong { display: block; }
    .events small { color: var(--text-3); }
    .min { font-weight: 700; color: var(--text-3); }
    .icon { width: 14px; height: 18px; border-radius: 2px; }
    .icon[data-kind='amarelo'] { background: #facc15; }
    .icon[data-kind='vermelho'] { background: var(--loss); }
    .icon[data-kind^='gol'], .icon[data-kind='penalti'] { width: 16px; height: 16px; border-radius: 50%; background: var(--text); box-shadow: inset 0 0 0 3px var(--bg); }
    .icon[data-kind='substituicao'] { width: 16px; height: 16px; background: none; border: 2px solid var(--win); border-radius: 50%; }
    .commentary li { display: grid; grid-template-columns: 56px 1fr; gap: var(--space-3); padding: var(--space-3) 0; border-top: 1px solid var(--line); }
    .commentary p { margin: 0; line-height: 1.5; color: var(--text-2); }
    .commentary li.goal p { color: var(--text); font-weight: 700; }

    .info { display: grid; gap: var(--space-2); padding: var(--space-4) var(--space-5); border-radius: var(--radius); background: var(--surface); font-size: 15px; }
    .info p { margin: 0; }
    .info span { margin-right: var(--space-2); font-weight: 700; color: var(--text); }
    .info .note { font-size: 13px; color: var(--text-3); }

    @media (max-width: 640px) {
      .board { padding: var(--space-4); }
      .team-name { font-size: 20px; }
      .team-name .full { display: none; }
      .team-name .short { display: inline; }
      .scoreline { gap: var(--space-2); }
      .score { gap: var(--space-2); }
      .tabs button { font-size: 14px; }
      .lineups { grid-template-columns: 1fr; }
      .events li { grid-template-columns: 48px 20px 1fr; }
    }
  `,
})
export class MatchPage {
  private readonly api = inject(FootballApiService);
  private readonly title = inject(Title);
  readonly id = input.required<string>();

  protected readonly tabs: { id: Tab; label: string }[] = [
    { id: 'lances', label: 'Minuto a minuto' },
    { id: 'escalacoes', label: 'Escalações' },
    { id: 'estatisticas', label: 'Estatísticas' },
  ];
  protected readonly sides = ['home', 'away'] as const;
  protected readonly eventLabel = EVENT_LABEL;
  protected readonly tab = signal<Tab>('estatisticas');
  protected readonly match = signal<MatchDetail | null>(null);
  protected readonly state = signal<'loading' | 'ok' | 'error'>('loading');
  protected readonly error = signal('');
  private readonly reloads = signal(0);

  protected readonly goals = computed(() => {
    const ev = (this.match()?.events ?? []).filter((e) => e.kind === 'gol' || e.kind === 'penalti' || e.kind === 'gol_contra');
    // Gol contra conta para o outro time.
    const forSide = (side: 'home' | 'away') => ev.filter((e) => (e.kind === 'gol_contra' ? e.side !== side : e.side === side));
    return { home: forSide('home'), away: forSide('away') };
  });

  constructor() {
    effect(() => {
      const id = this.id();
      this.reloads();
      untracked(() => void this.load(id));
    });
  }

  private async load(id: string): Promise<void> {
    this.state.set('loading');
    try {
      const m = await firstValueFrom(this.api.match(id));
      this.match.set(m);
      this.state.set('ok');
      this.tab.set(m.state === 'agendado' ? 'escalacoes' : 'estatisticas');
      this.title.setTitle(`${this.name(m.home)} x ${this.name(m.away)} · Arquibancada`);
    } catch (e) {
      this.error.set(apiMessage(e, 'Não deu para carregar o jogo.'));
      this.state.set('error');
    }
  }

  protected reload(): void {
    this.reloads.update((n) => n + 1);
  }

  protected move(step: 1 | -1): void {
    const i = this.tabs.findIndex((t) => t.id === this.tab());
    const next = this.tabs[(i + step + this.tabs.length) % this.tabs.length]!;
    this.tab.set(next.id);
    document.getElementById('aba-' + next.id)?.focus();
  }

  protected name(side: MatchSide): string {
    return side.club?.shortName ?? side.name;
  }

  protected usedBench(l: Lineup) {
    return l.bench.filter((p) => p.subbedIn);
  }
}
