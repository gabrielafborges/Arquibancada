import { Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { FootballApiService } from '@core/football/football-api.service';
import type { ClubBadge, MatchSummary } from '@core/football/football.models';
import { ClubCrestComponent } from '@shared/club-crest.component';
import { MatchRowComponent } from '@shared/match-row.component';
import { RailComponent } from '@shared/rail.component';
import { firstValueFrom } from 'rxjs';

type Filter = 'todos' | 'ao_vivo' | 'encerrado' | 'agendado';

const TZ = 'America/Sao_Paulo';
/** Dia (AAAA-MM-DD) no horário de Brasília, para agrupar os jogos. */
const dayKey = (iso: string | number) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date(iso));
const monthName = new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const weekday = new Intl.DateTimeFormat('pt-BR', { weekday: 'short', day: '2-digit', month: '2-digit', timeZone: 'UTC' });

/**
 * Jogos da temporada, dia a dia. Abre na próxima temporada; se a tabela dela ainda não saiu,
 * avisa e mostra a temporada anterior.
 */
@Component({
  selector: 'app-matches-page',
  imports: [RouterLink, MatchRowComponent, ClubCrestComponent, RailComponent],
  template: `
    <section class="page">
      <div class="container">
        <header class="head">
          <h1 class="display">Jogos</h1>
          <p class="sub">Brasileirão Série A {{ season() ?? '' }}</p>
        </header>

        @if (notice()) {
          <p class="notice" role="status">{{ notice() }}</p>
        }

        @switch (state()) {
          @case ('loading') {
            <div class="skeleton" style="height: 72px"></div>
            <div class="grid" style="margin-top: 24px">
              @for (i of [1, 2, 3]; track i) {
                <div class="skeleton" style="height: 150px"></div>
              }
            </div>
          }
          @case ('error') {
            <div class="state-box" role="alert">
              Não deu para carregar os jogos.
              <button class="btn btn-quiet btn-sm" type="button" (click)="reload()">Tentar de novo</button>
            </div>
          }
          @default {
            <div class="bar">
              <div class="days-wrap">
                <p class="month">
                  <span>Mês: <strong>{{ month() }}</strong></span>
                  @if (todayIndex() !== null && selectedDay() !== today) {
                    · <button class="link-btn" type="button" (click)="pick(today)">Voltar para hoje</button>
                  }
                </p>
                <div class="days">
                  <button class="arrow" type="button" (click)="step(-1)" [disabled]="dayIndex() <= 0" aria-label="Dia anterior com jogos">‹</button>
                  <div class="chips" role="listbox" aria-label="Dias com jogos">
                    @for (d of visibleDays(); track d) {
                      <button type="button" role="option" class="day" [attr.aria-selected]="d === selectedDay()" (click)="pick(d)">{{ dayLabel(d) }}</button>
                    }
                  </div>
                  <button class="arrow" type="button" (click)="step(1)" [disabled]="dayIndex() >= days().length - 1" aria-label="Próximo dia com jogos">›</button>
                </div>
              </div>
              <div class="filters">
                <p class="month">Filtrar por situação</p>
                <div class="filter-row">
                  @for (f of filters; track f.id) {
                    <button type="button" class="day" [attr.aria-pressed]="filter() === f.id" (click)="filter.set(f.id)">{{ f.label }}</button>
                  }
                </div>
              </div>
            </div>

            <h2 class="day-title">{{ selectedDay() ? longDay(selectedDay()!) : '' }}</h2>
            @if (dayMatches().length) {
              <div class="grid">
                @for (m of dayMatches(); track m.id) {
                  <app-match-row [match]="m" />
                }
              </div>
            } @else {
              <p class="empty">Nenhum jogo {{ filter() === 'ao_vivo' ? 'ao vivo' : filter() === 'encerrado' ? 'encerrado' : filter() === 'agendado' ? 'agendado' : '' }} neste dia.</p>
            }

            @if (dayClubs().length) {
              <section class="clubs">
                <app-rail heading="Times destes jogos" style="--rail-item: 240px">
                  @for (c of dayClubs(); track c.id) {
                    <a class="club-chip" [routerLink]="['/clubes', c.slug]">
                      <app-club-crest [club]="c" [size]="36" />
                      <span><small>Time</small>{{ c.shortName }}</span>
                    </a>
                  }
                </app-rail>
              </section>
            }
            <p class="credit">Horários de Brasília. Dados: ESPN.</p>
          }
        }
      </div>
    </section>
  `,
  styles: `
    .head { margin-bottom: var(--space-4); }
    .sub { margin: var(--space-2) 0 0; color: var(--text-2); font-size: 17px; }
    .notice { margin: 0 0 var(--space-5); padding: var(--space-4) var(--space-5); border-left: 4px solid var(--accent); border-radius: var(--radius-sm); background: var(--surface); color: var(--text-2); line-height: 1.5; }
    .bar { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: var(--space-6); padding-bottom: var(--space-5); border-bottom: 1px solid var(--line); }
    .month { margin: 0 0 var(--space-3); font-size: 15px; color: var(--text-2); }
    .month strong { color: var(--text); }
    .days-wrap { min-width: 0; }
    .link-btn { padding: 0; border: 0; background: none; color: var(--text); text-decoration: underline; text-underline-offset: 3px; font: inherit; font-weight: 600; cursor: pointer; }
    .days { display: flex; align-items: center; gap: var(--space-2); }
    .chips { display: flex; flex: 1; gap: var(--space-2); min-width: 0; overflow: hidden; }
    .arrow { flex-shrink: 0; width: 40px; height: 52px; border: 0; background: none; color: var(--text); font-size: 28px; cursor: pointer; }
    .arrow:disabled { opacity: 0.3; cursor: default; }
    .day { flex-shrink: 0; min-width: 84px; min-height: 52px; padding: 0 var(--space-4); border: 1px solid var(--line-strong); border-radius: var(--radius); background: var(--surface); color: var(--text); font: inherit; font-size: 15px; font-weight: 700; cursor: pointer; transition: border-color var(--dur-hover) ease, transform var(--dur-press) var(--ease-out); }
    .day:active { transform: scale(0.97); }
    .day[aria-selected='true'], .day[aria-pressed='true'] { border-color: var(--text); background: var(--text); color: var(--bg); }
    .filters { min-width: 0; }
    .filter-row { display: flex; gap: var(--space-2); }
    .day-title { margin: var(--space-6) 0 var(--space-4); font-size: 22px; font-weight: 800; }
    .grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: var(--space-4); }
    .empty { color: var(--text-2); }
    .clubs { margin-top: var(--space-7); padding-top: var(--space-6); border-top: 1px solid var(--line); }
    .club-chip { display: flex; align-items: center; gap: var(--space-3); min-height: 80px; padding: 0 var(--space-4); border-radius: var(--radius); background: var(--surface-2); color: inherit; text-decoration: none; scroll-snap-align: start; }
    .club-chip span { display: grid; font-size: 17px; font-weight: 700; }
    .club-chip small { font-size: 13px; font-weight: 500; color: var(--text-3); }
    .credit { margin-top: var(--space-6); font-size: 13px; color: var(--text-3); }
    .club-chip { transition: background-color var(--dur-calm) var(--ease-calm); }
    @media (hover: hover) and (pointer: fine) {
      .day:hover { border-color: var(--text-3); }
      .club-chip:hover { background: var(--surface-3); }
    }
    @media (max-width: 1100px) {
      .bar { grid-template-columns: minmax(0, 1fr); gap: var(--space-4); }
      .grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    }
    @media (max-width: 640px) {
      .grid { grid-template-columns: 1fr; }
      .chips { overflow-x: auto; scrollbar-width: none; }
      .arrow { display: none; }
      .filter-row { overflow-x: auto; scrollbar-width: none; }
      .day { min-width: 0; }
    }
  `,
})
export class MatchesPage {
  private readonly api = inject(FootballApiService);
  private readonly router = inject(Router);

  /** ?dia=AAAA-MM-DD e ?temporada=AAAA deixam o link compartilhável. */
  readonly dia = input<string>();
  readonly temporada = input<string>();

  protected readonly today = dayKey(Date.now());
  protected readonly filters: { id: Filter; label: string }[] = [
    { id: 'todos', label: 'Todos' },
    { id: 'ao_vivo', label: 'Ao vivo' },
    { id: 'encerrado', label: 'Encerrados' },
    { id: 'agendado', label: 'Agendados' },
  ];
  protected readonly filter = signal<Filter>('todos');
  protected readonly state = signal<'loading' | 'ok' | 'error'>('loading');
  protected readonly season = signal<number | null>(null);
  protected readonly notice = signal('');
  private readonly matches = signal<MatchSummary[]>([]);
  private readonly reloads = signal(0);

  protected readonly days = computed(() => [...new Set(this.matches().map((m) => dayKey(m.date)))].sort());
  protected readonly todayIndex = computed(() => (this.days().includes(this.today) ? this.days().indexOf(this.today) : null));
  /** Dia escolhido: o da URL; senão hoje; senão o próximo com jogos; senão o último. */
  protected readonly selectedDay = computed(() => {
    const days = this.days();
    if (!days.length) return null;
    const asked = this.dia();
    if (asked && days.includes(asked)) return asked;
    return days.find((d) => d >= this.today) ?? days[days.length - 1]!;
  });
  protected readonly dayIndex = computed(() => this.days().indexOf(this.selectedDay() ?? ''));
  protected readonly visibleDays = computed(() => {
    const i = Math.max(0, this.dayIndex());
    const start = Math.max(0, Math.min(i - 2, this.days().length - 5));
    return this.days().slice(start, start + 5);
  });
  protected readonly month = computed(() => {
    const d = this.selectedDay();
    return d ? capitalize(monthName.format(new Date(d + 'T12:00:00Z'))) : '';
  });
  protected readonly dayMatches = computed(() =>
    this.matches().filter((m) => dayKey(m.date) === this.selectedDay() && (this.filter() === 'todos' || m.state === this.filter())),
  );
  protected readonly dayClubs = computed(() => {
    const clubs = new Map<string, ClubBadge>();
    for (const m of this.matches().filter((x) => dayKey(x.date) === this.selectedDay())) {
      for (const c of [m.home.club, m.away.club]) if (c) clubs.set(c.id, c);
    }
    return [...clubs.values()];
  });

  constructor() {
    effect(() => {
      const asked = Number(this.temporada()) || null;
      this.reloads();
      untracked(() => void this.load(asked));
    });
  }

  private async load(asked: number | null): Promise<void> {
    this.state.set('loading');
    this.notice.set('');
    try {
      const next = asked ?? new Date().getFullYear() + (new Date().getMonth() >= 11 ? 1 : 0);
      let res = await firstValueFrom(this.api.seasonMatches(next));
      if (!res.matches.length && !asked) {
        this.notice.set(
          `A CBF ainda não divulgou a tabela de jogos do Brasileirão ${next}. Enquanto isso, veja os jogos de ${next - 1}.`,
        );
        res = await firstValueFrom(this.api.seasonMatches(next - 1));
      }
      this.season.set(res.season);
      this.matches.set(res.matches);
      this.state.set('ok');
    } catch {
      this.state.set('error');
    }
  }

  protected reload(): void {
    this.reloads.update((n) => n + 1);
  }

  protected pick(day: string): void {
    void this.router.navigate([], { queryParams: { dia: day }, queryParamsHandling: 'merge', replaceUrl: true });
  }

  protected step(direction: 1 | -1): void {
    const d = this.days()[this.dayIndex() + direction];
    if (d) this.pick(d);
  }

  protected dayLabel(d: string): string {
    const diff = Math.round((Date.parse(d) - Date.parse(this.today)) / 86_400_000);
    if (diff === 0) return 'Hoje';
    if (diff === -1) return 'Ontem';
    if (diff === 1) return 'Amanhã';
    return weekday.format(new Date(d + 'T12:00:00Z')).replace(',', '');
  }

  protected longDay(d: string): string {
    return capitalize(new Intl.DateTimeFormat('pt-BR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(d + 'T12:00:00Z')));
  }
}
