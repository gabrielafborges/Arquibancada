import { afterRenderEffect, Component, computed, effect, ElementRef, inject, input, signal, untracked } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { FootballApiService } from '@core/football/football-api.service';
import type { ClubBadge, MatchSummary } from '@core/football/football.models';
import { ClubCrestComponent } from '@shared/club-crest.component';
import { FixtureBandComponent } from '@shared/fixture-band.component';
import { RailComponent } from '@shared/rail.component';
import { firstValueFrom } from 'rxjs';

type Filter = 'todos' | 'ao_vivo' | 'encerrado' | 'agendado';

const TZ = 'America/Sao_Paulo';
/** Dia (AAAA-MM-DD) no horário de Brasília, para agrupar os jogos. */
const dayKey = (iso: string | number) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date(iso));
const shortMonth = new Intl.DateTimeFormat('pt-BR', { month: 'short', timeZone: 'UTC' });
const shortWeekday = new Intl.DateTimeFormat('pt-BR', { weekday: 'short', timeZone: 'UTC' });
const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/**
 * Jogos da temporada, dia a dia, em faixas com as cores dos clubes. Abre na próxima temporada; se a tabela dela ainda não saiu,
 * avisa e mostra a temporada anterior.
 */
@Component({
  selector: 'app-matches-page',
  imports: [RouterLink, FixtureBandComponent, ClubCrestComponent, RailComponent],
  template: `
    <section class="page">
      <div class="container">
        <header class="head">
          <p class="eyebrow">Brasileirão Série A {{ season() ?? '' }}</p>
          <h1 class="headline">Jogo a jogo, <em>a temporada inteira.</em></h1>
          <p class="sub">Escolha o dia, filtre pela situação e abra a ficha de cada partida. Horários de Brasília.</p>
        </header>

        @if (notice()) {
          <p class="notice" role="status">{{ notice() }}</p>
        }

        @switch (state()) {
          @case ('loading') {
            <div class="skeleton" style="height: 84px"></div>
            <div class="list" style="margin-top: 24px">
              @for (i of [1, 2, 3, 4]; track i) {
                <div class="skeleton" style="height: 104px"></div>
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
            <div class="days">
              <button class="arrow" type="button" (click)="step(-1)" [disabled]="dayIndex() <= 0" aria-label="Dia anterior com jogos">
                <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" /></svg>
              </button>
              <div class="cells" role="listbox" aria-label="Dias com jogos">
                @for (d of visibleDays(); track d) {
                  @let c = cell(d);
                  <button type="button" role="option" class="day" [attr.aria-selected]="d === selectedDay()" [attr.aria-label]="longDay(d)" (click)="pick(d)">
                    <small>{{ c.top }}</small>
                    <b>{{ c.day }}</b>
                    <small>{{ c.month }}</small>
                  </button>
                }
              </div>
              <button class="arrow" type="button" (click)="step(1)" [disabled]="dayIndex() >= days().length - 1" aria-label="Próximo dia com jogos">
                <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M9 5l7 7-7 7" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" /></svg>
              </button>
            </div>

            <div class="filters" role="group" aria-label="Filtrar por situação">
              @for (f of filters; track f.id) {
                <button type="button" class="pill" [attr.aria-pressed]="filter() === f.id" (click)="filter.set(f.id)">{{ f.label }}</button>
              }
              @if (todayIndex() !== null && selectedDay() !== today) {
                <button class="today" type="button" (click)="pick(today)">Voltar para hoje</button>
              }
            </div>

            <h2 class="day-title">{{ selectedDay() ? longDay(selectedDay()!) : '' }} <span>{{ dayMatches().length }} {{ dayMatches().length === 1 ? 'jogo' : 'jogos' }}</span></h2>
            @if (dayMatches().length) {
              <ol class="list">
                @for (m of dayMatches(); track m.id) {
                  <li><app-fixture-band [match]="m" /></li>
                }
              </ol>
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
    .head { max-width: 880px; margin-bottom: var(--space-6); }
    .sub { max-width: 52ch; margin: var(--space-4) 0 0; color: var(--text-2); font-size: 16px; line-height: 1.6; }
    .notice { margin: 0 0 var(--space-5); padding: var(--space-4) var(--space-5); border-left: 4px solid var(--accent); border-radius: var(--radius-sm); background: var(--surface); color: var(--text-2); line-height: 1.5; }

    /* Faixa de dias: dia da semana, número grande e mês; o escolhido vira um bloco escuro */
    .days { display: flex; align-items: center; gap: var(--space-2); }
    .cells { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); flex: 1; gap: var(--space-2); min-width: 0; }
    .arrow { display: grid; place-items: center; flex-shrink: 0; width: 40px; height: 40px; border: 1px solid var(--line-strong); border-radius: 50%; background: var(--bg); color: var(--text); cursor: pointer; transition: border-color var(--dur-hover) ease; }
    .arrow:disabled { opacity: 0.3; cursor: default; }
    .day { display: grid; justify-items: center; gap: 2px; min-height: 84px; padding: var(--space-3) var(--space-2); border: 0; border-radius: var(--radius-lg); background: transparent; color: var(--text); font: inherit; cursor: pointer; transition: background-color var(--dur-calm) var(--ease-calm), transform var(--dur-press) var(--ease-out); }
    .day small { font-size: 11px; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase; color: var(--text-3); }
    .day b { font-family: var(--font-display); font-size: 28px; font-weight: var(--display-weight); font-stretch: var(--display-stretch); line-height: 1; font-variant-numeric: tabular-nums; }
    .day:active { transform: scale(0.97); }
    .day[aria-selected='true'] { background: var(--text); color: var(--bg); box-shadow: 0 10px 24px -14px rgba(11, 15, 25, 0.6); }
    .day[aria-selected='true'] small { color: color-mix(in srgb, var(--bg) 72%, transparent); }

    .filters { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-2); margin-top: var(--space-4); padding-bottom: var(--space-5); border-bottom: 1px solid var(--line); }
    .pill { min-height: 34px; padding: 0 var(--space-4); border: 1px solid var(--line-strong); border-radius: var(--radius-pill); background: var(--bg); color: var(--text-2); font: inherit; font-size: 13px; font-weight: 700; cursor: pointer; transition: background-color var(--dur-calm) var(--ease-calm), color var(--dur-calm) var(--ease-calm), border-color var(--dur-calm) var(--ease-calm); }
    .pill[aria-pressed='true'] { border-color: var(--text); background: var(--text); color: var(--bg); }
    .today { margin-left: auto; padding: 0; border: 0; background: none; color: var(--text); font: inherit; font-size: 14px; font-weight: 700; text-decoration: underline; text-underline-offset: 3px; cursor: pointer; }

    .day-title { display: flex; flex-wrap: wrap; align-items: baseline; gap: 0 var(--space-3); margin: var(--space-6) 0 var(--space-4); font-size: 22px; font-weight: 800; }
    .day-title span { white-space: nowrap; font-size: 14px; font-weight: 600; color: var(--text-3); }
    .list { display: grid; gap: var(--space-3); margin: 0; padding: 0; list-style: none; }
    .empty { color: var(--text-2); }
    .clubs { margin-top: var(--space-7); padding-top: var(--space-6); border-top: 1px solid var(--line); }
    .club-chip { display: flex; align-items: center; gap: var(--space-3); min-height: 80px; padding: 0 var(--space-4); border-radius: var(--radius); background: var(--surface-2); color: inherit; text-decoration: none; scroll-snap-align: start; transition: background-color var(--dur-calm) var(--ease-calm); }
    .club-chip span { display: grid; font-size: 17px; font-weight: 700; }
    .club-chip small { font-size: 13px; font-weight: 500; color: var(--text-3); }
    .credit { margin-top: var(--space-6); font-size: 13px; color: var(--text-3); }
    @media (hover: hover) and (pointer: fine) {
      .day:not([aria-selected='true']):hover { background: var(--surface); }
      .arrow:not(:disabled):hover, .pill:not([aria-pressed='true']):hover { border-color: var(--text-3); color: var(--text); }
      .club-chip:hover { background: var(--surface-3); }
    }
    @media (max-width: 640px) {
      .arrow { display: none; }
      .cells { display: flex; overflow-x: auto; scroll-snap-type: x mandatory; scrollbar-width: none; }
      .day { flex: 0 0 64px; scroll-snap-align: start; min-height: 72px; }
      .day b { font-size: 22px; }
      .today { margin-left: 0; }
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
    const start = Math.max(0, Math.min(i - 3, this.days().length - 7));
    return this.days().slice(start, start + 7);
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
    // No celular a faixa de dias rola para o lado: mantém o dia escolhido à vista
    const host = inject(ElementRef<HTMLElement>);
    afterRenderEffect(() => {
      this.selectedDay();
      const cells = host.nativeElement.querySelector('.cells') as HTMLElement | null;
      const day = cells?.querySelector('.day[aria-selected="true"]') as HTMLElement | null;
      if (cells && day && cells.scrollWidth > cells.clientWidth) {
        cells.scrollTo({ left: day.offsetLeft - cells.offsetLeft - (cells.clientWidth - day.offsetWidth) / 2 });
      }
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

  /** Célula da faixa de dias: "Hoje"/"Ontem"/"Amanhã" ou o dia da semana, o número e o mês. */
  protected cell(d: string): { top: string; day: string; month: string } {
    const date = new Date(d + 'T12:00:00Z');
    const diff = Math.round((Date.parse(d) - Date.parse(this.today)) / 86_400_000);
    const top = diff === 0 ? 'Hoje' : diff === -1 ? 'Ontem' : diff === 1 ? 'Amanhã' : shortWeekday.format(date).replace('.', '');
    return { top, day: d.slice(8, 10), month: shortMonth.format(date).replace('.', '') };
  }

  protected longDay(d: string): string {
    return capitalize(new Intl.DateTimeFormat('pt-BR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(d + 'T12:00:00Z')));
  }
}
