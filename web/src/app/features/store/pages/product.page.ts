import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { Title } from '@angular/platform-browser';
import { RouterLink } from '@angular/router';
import { CartService } from '@core/store/cart.service';
import { StoreApiService } from '@core/store/store-api.service';
import type { Product, Size } from '@core/store/store.models';
import { BrlPipe } from '@shared/brl.pipe';
import { ClubCrestComponent } from '@shared/club-crest.component';
import { ProductImageComponent } from '@shared/product-image.component';
import { firstValueFrom } from 'rxjs';

@Component({
  selector: 'app-product-page',
  imports: [RouterLink, BrlPipe, ProductImageComponent, ClubCrestComponent],
  template: `
    <section class="page">
      <div class="container">
        @switch (state()) {
          @case ('loading') {
            <div class="layout"><div class="skeleton showcase"></div><div class="skeleton" style="height: 360px"></div></div>
          }
          @case ('missing') {
            <div class="form-card"><h1>Produto não encontrado</h1><p>Ele pode ter saído da loja.</p><a class="btn btn-primary" routerLink="/loja">Ver a loja</a></div>
          }
          @case ('error') {
            <div class="alert alert-error" role="alert">Não deu para carregar o produto. <button class="link plain" type="button" (click)="reload()">Tentar de novo</button></div>
          }
          @default {
            @let p = product()!;
            <div class="layout">
              <div class="showcase" [class.stage]="!p.image" [class.photo]="p.image">
                <app-product-image [image]="p.image" [club]="p.club" [category]="p.category" [slug]="p.slug" [label]="p.name" />
              </div>

              <div class="details">
                <p class="club">
                  @if (p.club) {
                    <app-club-crest [club]="p.club" [size]="24" />
                  }
                  {{ p.club?.name ?? 'Arquibancada' }}
                </p>
                <h1>{{ p.name }}</h1>
                <p class="price">
                  @if (p.compareAtCents) {
                    <s>{{ p.compareAtCents | brl }}</s>
                  }
                  {{ p.priceCents | brl }}
                </p>
                <p class="hint">ou 3× de {{ p.priceCents / 3 | brl }} sem juros · frete grátis acima de R$ 299</p>
                <p class="desc">{{ p.description }}</p>

                <fieldset class="sizes">
                  <legend>Tamanho</legend>
                  @for (s of p.sizes; track s.size) {
                    <button type="button" class="size" [attr.aria-pressed]="size() === s.size" [disabled]="!s.available"
                      (click)="size.set(s.size)" [attr.aria-label]="s.size + (s.available ? '' : ', esgotado')">
                      {{ s.size === 'U' ? 'Único' : s.size }}
                    </button>
                  }
                </fieldset>
                @if (selected()?.few) {
                  <p class="few">Últimas unidades neste tamanho!</p>
                }

                <div class="buy">
                  <div class="qty" role="group" aria-label="Quantidade">
                    <button type="button" (click)="qty.set(qty() - 1)" [disabled]="qty() <= 1" aria-label="Diminuir">−</button>
                    <span aria-live="polite">{{ qty() }}</span>
                    <button type="button" (click)="qty.set(qty() + 1)" [disabled]="qty() >= 10" aria-label="Aumentar">+</button>
                  </div>
                  <button class="btn btn-primary grow" type="button" [disabled]="!size()" (click)="add()">
                    {{ size() ? 'Adicionar ao carrinho' : 'Escolha um tamanho' }}
                  </button>
                </div>
                @if (added()) {
                  <p class="alert alert-ok" role="status">Adicionado! <a class="link" routerLink="/carrinho">Ver carrinho</a></p>
                }
                @if (p.sourceUrl) {
                  @if (retailer(); as r) {
                    <p class="hint">Foto e informações da {{ r }}, loja autorizada. <a class="link" [href]="p.sourceUrl" target="_blank" rel="noopener noreferrer">Ver na {{ r }}</a></p>
                  } @else {
                    <p class="hint">Foto e informações da loja oficial{{ p.club ? ' do ' + p.club.shortName : '' }}. <a class="link" [href]="p.sourceUrl" target="_blank" rel="noopener noreferrer">Ver na loja oficial</a></p>
                  }
                } @else {
                  <p class="hint">Arte exclusiva da Arquibancada. Produto de demonstração, sem vínculo com o clube.</p>
                }
              </div>
            </div>
          }
        }
      </div>
    </section>
  `,
  styles: `
    .layout { display: grid; grid-template-columns: 1.1fr 1fr; gap: var(--space-7); align-items: start; }
    .showcase {
      position: relative;
      display: grid;
      place-items: center;
      aspect-ratio: 1;
      border-radius: var(--radius-lg);
      background: var(--surface-2);
      border: 1px solid var(--line);
      overflow: hidden;
    }
    app-product-image { position: relative; --art-size: 66%; }
    .showcase.photo app-product-image { position: absolute; inset: 0; }
    .club { display: flex; align-items: center; gap: var(--space-2); margin: 0 0 var(--space-2); font-weight: 600; color: var(--text-2); }
    .details h1 { margin: 0; font-family: var(--font-display); font-size: clamp(1.8rem, 3vw, 2.6rem); font-weight: 800; font-stretch: 112%; line-height: 1.05; letter-spacing: -0.01em; text-wrap: balance; }
    .price { margin: var(--space-4) 0 4px; font-size: 32px; font-weight: 800; }
    s { margin-right: 10px; font-size: 17px; font-weight: 400; color: var(--text-3); }
    .desc { color: var(--text-2); line-height: 1.6; white-space: pre-line; display: -webkit-box; -webkit-line-clamp: 8; -webkit-box-orient: vertical; overflow: hidden; }
    .sizes { display: flex; flex-wrap: wrap; gap: var(--space-2); margin: var(--space-5) 0 var(--space-2); padding: 0; border: 0; }
    legend { margin-bottom: var(--space-2); font-size: 13px; font-weight: 600; color: var(--text-2); }
    .size { min-width: 54px; height: 46px; padding: 0 14px; border: 1px solid var(--line-strong); border-radius: var(--radius-sm); background: transparent; color: var(--text); font: inherit; font-weight: 600; cursor: pointer; transition: background-color var(--dur-hover) ease, border-color var(--dur-hover) ease, color var(--dur-hover) ease; }
    .size[aria-pressed='true'] { border-color: var(--text); background: var(--text); color: var(--bg); }
    .size:disabled { opacity: 0.35; text-decoration: line-through; cursor: not-allowed; }
    .few { margin: 0; color: var(--draw); font-size: 13px; }
    .buy { display: flex; gap: var(--space-3); margin: var(--space-5) 0 var(--space-3); }
    .grow { flex: 1; justify-content: center; }
    .qty { display: flex; align-items: center; border: 1px solid var(--line-strong); border-radius: var(--radius-sm); }
    .qty button { width: 42px; height: 46px; border: 0; background: none; color: var(--text); font-size: 20px; cursor: pointer; }
    .qty button:disabled { opacity: 0.3; }
    .qty span { min-width: 24px; text-align: center; font-weight: 700; }
    .plain { border: 0; background: none; font: inherit; cursor: pointer; padding: 0; }
    @media (max-width: 860px) { .layout { grid-template-columns: 1fr; gap: var(--space-5); } }
  `,
})
export class ProductPage {
  private readonly api = inject(StoreApiService);
  private readonly cart = inject(CartService);
  private readonly title = inject(Title);
  readonly slug = input.required<string>();

  protected readonly product = signal<Product | null>(null);
  protected readonly state = signal<'loading' | 'ok' | 'missing' | 'error'>('loading');
  protected readonly size = signal<Size | null>(null);
  protected readonly qty = signal(1);
  protected readonly added = signal(false);
  protected readonly selected = computed(() => this.product()?.sizes.find((s) => s.size === this.size()));
  /** Loja autorizada (não a oficial do clube) de onde vieram foto e informações. */
  protected readonly retailer = computed(() => {
    const url = this.product()?.sourceUrl;
    return url && /(^|\.)futfanatics\.com\.br$/.test(new URL(url).hostname) ? 'FutFanatics' : null;
  });
  private readonly reloads = signal(0);

  constructor() {
    effect(() => {
      const slug = this.slug();
      this.reloads();
      untracked(() => void this.load(slug));
    });
  }

  private async load(slug: string): Promise<void> {
    this.state.set('loading');
    try {
      const p = await firstValueFrom(this.api.product(slug));
      this.product.set(p);
      this.title.setTitle(`${p.name} · Arquibancada`);
      const only = p.sizes.filter((s) => s.available);
      this.size.set(only.length === 1 ? only[0]!.size : null);
      this.state.set('ok');
    } catch (e) {
      this.state.set(e instanceof HttpErrorResponse && e.status === 404 ? 'missing' : 'error');
    }
  }

  protected reload(): void {
    this.reloads.update((n) => n + 1);
  }

  protected add(): void {
    const p = this.product();
    const size = this.size();
    if (!p || !size) return;
    this.cart.add(p.id, size, this.qty());
    this.added.set(true);
  }
}
