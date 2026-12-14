import { Component, computed, input, signal } from '@angular/core';
import type { ClubBadge, Season } from '@core/football/football.models';
import { ClubCrestComponent } from '@shared/club-crest.component';

interface Question {
  season: Season;
  answer: ClubBadge;
  options: ClubBadge[];
}

const QUESTIONS = 5;

function shuffle<T>(list: T[]): T[] {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

/** Quiz feito com as nossas tabelas: "quem foi campeão em tal ano?", com 4 escudos para escolher. */
@Component({
  selector: 'app-champion-quiz',
  imports: [ClubCrestComponent],
  template: `
    @if (finished()) {
      <div class="end">
        <p class="big">{{ score() }} de {{ questions().length }}</p>
        <p class="muted">{{ score() === questions().length ? 'Gabaritou. Respeito.' : score() >= 3 ? 'Mandou bem.' : 'Dá para melhorar: a tabela de cada ano está a um clique.' }}</p>
        <button class="btn btn-primary" type="button" (click)="restart()">Jogar de novo</button>
      </div>
    } @else if (current()) {
      @let q = current()!;
      <p class="step">Pergunta {{ index() + 1 }} de {{ questions().length }} · {{ score() }} {{ score() === 1 ? 'acerto' : 'acertos' }}</p>
      <h3>Quem foi campeão {{ q.season.year === 2000 ? 'da Copa João Havelange de 2000' : 'brasileiro em ' + q.season.year }}?</h3>
      <div class="options" role="group" [attr.aria-label]="'Opções para ' + q.season.year">
        @for (c of q.options; track c.id) {
          <button
            class="option"
            type="button"
            [disabled]="picked() !== null"
            [class.right]="picked() !== null && c.id === q.answer.id"
            [class.wrong]="picked() === c.id && c.id !== q.answer.id"
            (click)="pick(c.id)"
          >
            <app-club-crest [club]="c" [size]="28" [showStar]="false" />
            <span>{{ c.shortName }}</span>
          </button>
        }
      </div>
      <p class="feedback" aria-live="polite">
        @if (picked() !== null) {
          {{ picked() === q.answer.id ? 'Acertou!' : 'Errou: foi o ' + q.answer.shortName + '.' }}
        }
      </p>
      @if (picked() !== null) {
        <button class="btn btn-quiet btn-sm" type="button" (click)="next()">{{ index() + 1 < questions().length ? 'Próxima' : 'Ver resultado' }}</button>
      }
    }
  `,
  styles: `
    :host { display: block; }
    .step { margin: 0 0 var(--space-2); font-size: 13px; color: var(--text-3); }
    h3 { margin: 0 0 var(--space-4); font-size: 20px; font-weight: 700; text-wrap: balance; }
    .options { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 220px), 1fr)); gap: var(--space-2); }
    .option { display: flex; align-items: center; gap: var(--space-3); min-height: 52px; padding: 0 var(--space-3); border: 1px solid var(--line-strong); border-radius: var(--radius-sm); background: var(--surface-2); color: var(--text); font: inherit; font-weight: 600; text-align: left; cursor: pointer; transition: border-color var(--dur-hover) ease, background-color var(--dur-hover) ease, transform var(--dur-press) var(--ease-out); }
    .option:not(:disabled):active { transform: scale(0.97); }
    .option:disabled { cursor: default; }
    .option.right { border-color: var(--win); background: color-mix(in srgb, var(--win) 16%, var(--surface-2)); }
    .option.wrong { border-color: var(--loss); background: color-mix(in srgb, var(--loss) 16%, var(--surface-2)); }
    .feedback { min-height: 24px; margin: var(--space-3) 0 var(--space-2); font-weight: 600; }
    .end { display: grid; justify-items: start; gap: var(--space-2); }
    .big { margin: 0; font-size: 40px; font-weight: 800; font-stretch: 112%; }
    .muted { margin: 0 0 var(--space-3); color: var(--text-2); }
    .option { transition: border-color var(--dur-calm) var(--ease-calm), background-color var(--dur-calm) var(--ease-calm); }
    @media (hover: hover) and (pointer: fine) {
      .option:not(:disabled):hover { border-color: var(--text-3); }
    }
    @media (max-width: 420px) {
      .options { grid-template-columns: 1fr; }
    }
  `,
})
export class ChampionQuizComponent {
  readonly seasons = input.required<Season[]>();
  private readonly round = signal(0);
  protected readonly index = signal(0);
  protected readonly picked = signal<string | null>(null);
  protected readonly score = signal(0);
  protected readonly finished = signal(false);

  protected readonly questions = computed<Question[]>(() => {
    this.round();
    const withChampion = this.seasons().filter((s): s is Season & { champion: ClubBadge } => !!s.champion && s.finished);
    const champions = [...new Map(withChampion.map((s) => [s.champion.id, s.champion])).values()];
    return shuffle(withChampion)
      .slice(0, QUESTIONS)
      .map((season) => {
        const others = shuffle(champions.filter((c) => c.id !== season.champion.id)).slice(0, 3);
        return { season, answer: season.champion, options: shuffle([season.champion, ...others]) };
      });
  });
  protected readonly current = computed(() => this.questions()[this.index()] ?? null);

  protected pick(clubId: string): void {
    if (this.picked() !== null) return;
    this.picked.set(clubId);
    if (clubId === this.current()?.answer.id) this.score.update((n) => n + 1);
  }

  protected next(): void {
    if (this.index() + 1 >= this.questions().length) {
      this.finished.set(true);
      return;
    }
    this.index.update((i) => i + 1);
    this.picked.set(null);
  }

  protected restart(): void {
    this.round.update((n) => n + 1);
    this.index.set(0);
    this.picked.set(null);
    this.score.set(0);
    this.finished.set(false);
  }
}
