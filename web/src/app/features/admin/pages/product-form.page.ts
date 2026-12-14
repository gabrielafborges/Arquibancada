import { Component, computed, inject, input, signal, type OnInit } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { apiMessage } from '@core/http/api-error';
import { StoreApiService } from '@core/store/store-api.service';
import { CATEGORY_LABEL, type Category, type Size } from '@core/store/store.models';
import { ProductImageComponent } from '@shared/product-image.component';
import { catchError, firstValueFrom, of } from 'rxjs';
import { AdminApiService, type ProductInput } from '../services/admin-api.service';

const CLOTHES: Size[] = ['P', 'M', 'G', 'GG', 'XG'];

/** "279,90" → 27990. Devolve null se não for um valor válido. */
function toCents(value: string): number | null {
  const clean = value.trim().replace(/\./g, '').replace(',', '.');
  if (!/^\d+(\.\d{1,2})?$/.test(clean)) return null;
  return Math.round(Number(clean) * 100);
}
const fromCents = (cents: number | null) => (cents === null ? '' : (cents / 100).toFixed(2).replace('.', ','));

@Component({
  selector: 'app-product-form-page',
  imports: [ReactiveFormsModule, RouterLink, ProductImageComponent],
  template: `
    <a class="link" routerLink="/admin/produtos">← Produtos</a>
    <header class="admin-head top"><h1>{{ id() ? 'Editar produto' : 'Novo produto' }}</h1></header>

    @if (loadError()) {
      <div class="state-box" role="alert">{{ loadError() }}</div>
    } @else {
      <form class="layout" [formGroup]="form" (ngSubmit)="save()" novalidate>
        <div class="form-card form">
          <div class="field">
            <label for="name">Nome</label>
            <input id="name" class="input" formControlName="name" maxlength="90" />
          </div>
          <div class="grid-2">
            <div class="field">
              <label for="category">Categoria</label>
              <select id="category" class="input" formControlName="category">
                @for (c of categoryKeys; track c) {
                  <option [value]="c">{{ categories[c] }}</option>
                }
              </select>
            </div>
            <div class="field">
              <label for="club">Clube</label>
              <select id="club" class="input" formControlName="clubId">
                <option value="">Nenhum (Arquibancada)</option>
                @for (c of clubs(); track c.id) {
                  <option [value]="c.id">{{ c.name }}</option>
                }
              </select>
            </div>
          </div>
          <div class="grid-2">
            <div class="field">
              <label for="price">Preço (R$)</label>
              <input id="price" class="input" formControlName="price" inputmode="decimal" placeholder="279,90" />
            </div>
            <div class="field">
              <label for="compare">Preço "de" (opcional)</label>
              <input id="compare" class="input" formControlName="compareAt" inputmode="decimal" placeholder="319,90" />
            </div>
          </div>
          <div class="field">
            <label for="description">Descrição</label>
            <textarea id="description" class="input" formControlName="description" maxlength="2000"></textarea>
          </div>

          <fieldset class="stock">
            <legend>Estoque por tamanho</legend>
            @for (s of sizeKeys(); track s) {
              <label>
                <span>{{ s === 'U' ? 'Único' : s }}</span>
                <input class="input" type="number" min="0" max="99999" step="1" [value]="stock()[s] ?? 0" (input)="setStock(s, $any($event.target).value)" />
              </label>
            }
          </fieldset>

          <div class="checks">
            <label><input type="checkbox" formControlName="active" /> À venda</label>
            <label><input type="checkbox" formControlName="featured" /> Destaque na loja</label>
          </div>

          @if (error()) {
            <p class="alert alert-error" role="alert">{{ error() }}</p>
          }
          <button class="btn btn-primary" type="submit" [disabled]="busy()">{{ busy() ? 'Salvando…' : 'Salvar' }}</button>
        </div>

        <aside class="preview glass" aria-label="Prévia da arte">
          <app-product-image [image]="official()?.image" [club]="previewClub()" [category]="category()" [slug]="previewSlug()" [label]="form.controls.name.value" />
          @if (official(); as o) {
            <p class="hint">Foto da loja oficial do clube. @if (o.sourceUrl) {<a class="link" [href]="o.sourceUrl" target="_blank" rel="noopener noreferrer">Ver na loja oficial</a>}</p>
          } @else {
            <p class="hint">A arte é gerada com as cores do clube.</p>
          }
        </aside>
      </form>
    }
  `,
  styles: `
    .top { margin-top: var(--space-4); }
    .layout { display: grid; grid-template-columns: 1fr 300px; gap: var(--space-5); align-items: start; }
    .form-card { width: auto; margin: 0; }
    .grid-2 { display: grid; grid-template-columns: 1fr 1fr; gap: var(--space-3); }
    .stock { display: grid; grid-template-columns: repeat(auto-fill, minmax(90px, 1fr)); gap: var(--space-2); margin: 0; padding: 0; border: 0; }
    .stock legend { margin-bottom: var(--space-2); font-size: 13px; font-weight: 600; color: var(--text-2); }
    .stock label { display: grid; gap: 4px; font-size: 13px; color: var(--text-3); }
    .checks { display: flex; gap: var(--space-5); color: var(--text-2); }
    .preview { position: sticky; top: calc(var(--header-h) + var(--space-4)); padding: var(--space-5); border-radius: var(--radius-lg); text-align: center; }
    .preview app-product-image { width: 100%; aspect-ratio: 1; --art-size: 100%; }
    @media (max-width: 960px) { .layout { grid-template-columns: 1fr; } .preview { position: static; max-width: 300px; } }
  `,
})
export class ProductFormPage implements OnInit {
  private readonly api = inject(AdminApiService);
  private readonly store = inject(StoreApiService);
  private readonly router = inject(Router);
  readonly id = input<string>();

  protected readonly categories = CATEGORY_LABEL;
  protected readonly categoryKeys = Object.keys(CATEGORY_LABEL) as Category[];
  protected readonly clubs = toSignal(this.store.clubs().pipe(catchError(() => of([]))), { initialValue: [] });
  protected readonly form = inject(NonNullableFormBuilder).group({
    name: ['', [Validators.required, Validators.minLength(3)]],
    slug: [''],
    category: ['camisa' as Category],
    clubId: [''],
    price: ['', Validators.required],
    compareAt: [''],
    description: [''],
    active: [true],
    featured: [false],
  });
  private readonly formValue = toSignal(this.form.valueChanges, { initialValue: this.form.getRawValue() });
  protected readonly category = computed(() => (this.formValue().category ?? 'camisa') as Category);
  protected readonly previewClub = computed(() => this.clubs().find((c) => c.id === this.formValue().clubId) ?? null);
  protected readonly previewSlug = computed(() => (this.formValue().name ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, ''));
  protected readonly sizeKeys = computed<Size[]>(() => (this.category() === 'acessorio' ? ['U'] : CLOTHES));
  protected readonly stock = signal<Partial<Record<Size, number>>>({});
  protected readonly official = signal<{ image: string | null; sourceUrl: string | null } | null>(null);
  protected readonly busy = signal(false);
  protected readonly error = signal('');
  protected readonly loadError = signal('');

  async ngOnInit(): Promise<void> {
    const id = this.id();
    if (!id) return;
    try {
      const all = await firstValueFrom(this.api.products());
      const p = all.find((x) => x.id === id);
      if (!p) {
        this.loadError.set('Produto não encontrado.');
        return;
      }
      this.form.setValue({
        name: p.name,
        slug: p.slug,
        category: p.category,
        clubId: p.clubId ?? '',
        price: fromCents(p.priceCents),
        compareAt: fromCents(p.compareAtCents),
        description: p.description,
        active: p.active,
        featured: p.featured,
      });
      this.stock.set(Object.fromEntries(p.sizes.map((s) => [s.size, s.stock])));
      if (p.origin === 'official') this.official.set({ image: p.image, sourceUrl: p.sourceUrl });
    } catch (e) {
      this.loadError.set(apiMessage(e));
    }
  }

  protected setStock(size: Size, value: string): void {
    const n = Math.trunc(Number(value));
    this.stock.update((s) => ({ ...s, [size]: Number.isFinite(n) && n >= 0 ? n : 0 }));
  }

  async save(): Promise<void> {
    const v = this.form.getRawValue();
    const priceCents = toCents(v.price);
    const compareAtCents = v.compareAt.trim() ? toCents(v.compareAt) : null;
    if (this.form.invalid || priceCents === null || (v.compareAt.trim() && compareAtCents === null)) {
      this.error.set('Confira nome e preços (use o formato 279,90).');
      return;
    }
    const body: ProductInput = {
      name: v.name.trim(),
      ...(this.id() ? { slug: v.slug } : {}),
      description: v.description.trim(),
      category: v.category,
      clubId: v.clubId || null,
      priceCents,
      compareAtCents,
      active: v.active,
      featured: v.featured,
      sizes: this.sizeKeys().map((size) => ({ size, stock: this.stock()[size] ?? 0 })),
    };
    this.busy.set(true);
    this.error.set('');
    try {
      const id = this.id();
      await firstValueFrom(id ? this.api.updateProduct(id, body) : this.api.createProduct(body));
      await this.router.navigateByUrl('/admin/produtos');
    } catch (e) {
      this.error.set(apiMessage(e));
    } finally {
      this.busy.set(false);
    }
  }
}
