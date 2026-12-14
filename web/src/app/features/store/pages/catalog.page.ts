import { Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import { FavoriteClubService } from '@core/football/favorite-club.service';
import { StoreApiService } from '@core/store/store-api.service';
import { CATEGORY_LABEL, type Category, type ProductPage } from '@core/store/store.models';
import { firstValueFrom } from 'rxjs';
import { catchError, of } from 'rxjs';
import { ProductCardComponent } from '../components/product-card.component';

type State = { kind: 'loading' } | { kind: 'error' } | { kind: 'ok'; page: ProductPage };

@Component({
  selector: 'app-catalog-page',
  imports: [ProductCardComponent],
  template: `
    <section class="page">
      <div class="container">
        <p class="eyebrow">Loja</p>
        <h1 class="display">Vista a <span class="accent">camisa</span></h1>
        <p class="lead">Camisas dos 20 clubes da Série A, linha de treino e acessórios. Pagamento de teste: nada é cobrado.</p>

        <form class="filters glass" (submit)="$event.preventDefault(); search(q.value)" role="search">
          <input #q class="input" type="search" placeholder="Buscar produto ou clube" [value]="busca() ?? ''" maxlength="60" aria-label="Buscar" />
          <select class="input" (change)="go({ clube: $any($event.target).value || null })" aria-label="Clube">
            <option value="" [selected]="!clube()">Todos os clubes</option>
            @for (c of clubs(); track c.id) {
              <option [value]="c.slug" [selected]="c.slug === clube()">{{ c.name }}{{ favorites.isFavorite(c.id) ? ' (seu clube)' : '' }}</option>
            }
          </select>
          <select class="input" [value]="ordem() ?? 'destaque'" (change)="go({ ordem: $any($event.target).value })" aria-label="Ordenar">
            <option value="destaque">Destaques</option>
            <option value="menor_preco">Menor preço</option>
            <option value="maior_preco">Maior preço</option>
            <option value="nome">Nome</option>
          </select>
        </form>

        <div class="chips" role="group" aria-label="Categoria">
          <button type="button" class="chip" [attr.aria-pressed]="!categoria()" (click)="go({ categoria: null })">Tudo</button>
          @for (c of categories; track c.key) {
            <button type="button" class="chip" [attr.aria-pressed]="categoria() === c.key" (click)="go({ categoria: c.key })">{{ c.label }}</button>
          }
        </div>

        @switch (state().kind) {
          @case ('loading') {
            <div class="grid" aria-busy="true" aria-label="Carregando produtos">
              @for (i of skeletons; track i) {
                <div class="skeleton card-skeleton"></div>
              }
            </div>
          }
          @case ('error') {
            <div class="empty glass" role="alert">
              <strong>Não deu para carregar a loja.</strong>
              <p>Confira a conexão e tente de novo.</p>
              <button class="btn btn-quiet" type="button" (click)="reload()">Tentar de novo</button>
            </div>
          }
          @case ('ok') {
            @let page = okPage()!;
            <p class="count">{{ page.total }} {{ page.total === 1 ? 'produto' : 'produtos' }}</p>
            @if (page.items.length) {
              <div class="grid">
                @for (p of page.items; track p.id) {
                  <app-product-card [product]="p" />
                }
              </div>
              @if (page.total > page.pageSize) {
                <nav class="pager" aria-label="Páginas">
                  <button class="btn btn-quiet" type="button" [disabled]="page.page <= 1" (click)="go({ pagina: page.page - 1 })">Anterior</button>
                  <span>Página {{ page.page }} de {{ pages() }}</span>
                  <button class="btn btn-quiet" type="button" [disabled]="page.page >= pages()" (click)="go({ pagina: page.page + 1 })">Próxima</button>
                </nav>
              }
            } @else {
              <div class="empty glass">
                <strong>Nenhum produto encontrado.</strong>
                <p>Tente outro clube, categoria ou busca.</p>
                <button class="btn btn-quiet" type="button" (click)="clearFilters()">Limpar filtros</button>
              </div>
            }
          }
        }
      </div>
    </section>
  `,
  styles: `
    .filters {
      display: grid;
      grid-template-columns: 1fr 220px 180px;
      gap: var(--space-3);
      margin-top: var(--space-6);
      padding: var(--space-3);
      border-radius: var(--radius);
    }
    .chips { display: flex; flex-wrap: wrap; gap: var(--space-2); margin: var(--space-4) 0 var(--space-5); }
    .count { color: var(--text-3); font-size: 13px; margin: 0 0 var(--space-3); }
    .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(230px, 1fr)); gap: var(--space-4); }
    .card-skeleton { aspect-ratio: 0.78; border-radius: var(--radius-lg); }
    .empty { display: grid; justify-items: start; gap: var(--space-2); padding: var(--space-6); border-radius: var(--radius-lg); }
    .empty p { margin: 0; color: var(--text-2); }
    .pager { display: flex; align-items: center; justify-content: center; gap: var(--space-4); margin-top: var(--space-6); color: var(--text-2); }
    @media (max-width: 760px) { .filters { grid-template-columns: 1fr 1fr; } .filters input { grid-column: 1 / -1; } }
  `,
})
export class CatalogPage {
  private readonly api = inject(StoreApiService);
  private readonly router = inject(Router);
  protected readonly favorites = inject(FavoriteClubService);

  // Filtros vêm da URL (?clube=&categoria=&busca=&ordem=&pagina=), então o link pode ser compartilhado.
  readonly clube = input<string>();
  readonly categoria = input<Category>();
  readonly busca = input<string>();
  readonly ordem = input<string>();
  readonly pagina = input<string>();

  protected readonly categories = (Object.keys(CATEGORY_LABEL) as Category[]).map((key) => ({ key, label: CATEGORY_LABEL[key] }));
  protected readonly skeletons = Array.from({ length: 8 }, (_, i) => i);
  protected readonly clubs = toSignal(this.api.clubs().pipe(catchError(() => of([]))), { initialValue: [] });
  protected readonly state = signal<State>({ kind: 'loading' });
  protected readonly okPage = computed(() => {
    const s = this.state();
    return s.kind === 'ok' ? s.page : null;
  });
  protected readonly pages = computed(() => {
    const p = this.okPage();
    return p ? Math.ceil(p.total / p.pageSize) : 1;
  });
  private readonly reloads = signal(0);
  private request = 0;

  constructor() {
    effect(() => {
      const filters = { clube: this.clube(), categoria: this.categoria(), busca: this.busca(), ordem: this.ordem(), pagina: Number(this.pagina()) || undefined };
      this.reloads();
      untracked(() => void this.load(filters));
    });
  }

  private async load(filters: Parameters<StoreApiService['products']>[0]): Promise<void> {
    const id = ++this.request;
    this.state.set({ kind: 'loading' });
    try {
      const page = await firstValueFrom(this.api.products(filters));
      if (id === this.request) this.state.set({ kind: 'ok', page });
    } catch {
      if (id === this.request) this.state.set({ kind: 'error' });
    }
  }

  protected reload(): void {
    this.reloads.update((n) => n + 1);
  }

  protected search(value: string): void {
    this.go({ busca: value.trim() || null });
  }

  protected go(change: Record<string, string | number | null>): void {
    void this.router.navigate([], { queryParams: { pagina: null, ...change }, queryParamsHandling: 'merge' });
  }

  protected clearFilters(): void {
    void this.router.navigate([], { queryParams: {} });
  }
}
