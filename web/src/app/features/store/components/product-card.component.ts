import { Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { Product } from '@core/store/store.models';
import { BrlPipe } from '@shared/brl.pipe';
import { ClubCrestComponent } from '@shared/club-crest.component';
import { ProductImageComponent } from '@shared/product-image.component';

@Component({
  selector: 'app-product-card',
  imports: [RouterLink, BrlPipe, ProductImageComponent, ClubCrestComponent],
  template: `
    @let p = product();
    <a class="card" [routerLink]="['/loja', p.slug]">
      <div class="art" [class.photo]="p.image">
        <app-product-image [image]="p.image" [club]="p.club" [category]="p.category" [slug]="p.slug" [label]="p.name" />
        @if (soldOut()) {
          <span class="tag out">Esgotado</span>
        } @else if (p.compareAtCents) {
          <span class="tag sale">-{{ off() }}%</span>
        }
      </div>
      <div class="info">
        <span class="club">
          @if (p.club) {
            <app-club-crest [club]="p.club" [size]="18" />
          }
          {{ p.club?.shortName ?? 'Arquibancada' }}
        </span>
        <strong>{{ p.name }}</strong>
        <span class="price">
          @if (p.compareAtCents) {
            <s>{{ p.compareAtCents | brl }}</s>
          }
          {{ p.priceCents | brl }}
        </span>
      </div>
    </a>
  `,
  styles: `
    .card { display: grid; grid-template-rows: auto 1fr; height: 100%; border: 1px solid var(--line); border-radius: var(--radius-lg); background: var(--surface); color: inherit; text-decoration: none; overflow: hidden; transition: border-color var(--dur-hover) ease; }
    .art { position: relative; aspect-ratio: 1; background: var(--surface-2); overflow: hidden; --art-size: 100%; }
    .art app-product-image { position: absolute; inset: 0; padding: 14%; }
    .art.photo app-product-image { padding: 0; }
    .tag { z-index: 1; }
    app-product-image { transition: transform var(--dur-panel) var(--ease-out); }
    .tag { position: absolute; top: 12px; left: 12px; padding: 4px 8px; border-radius: var(--radius-sm); font-size: 13px; font-weight: 700; }
    .sale { background: var(--accent); color: var(--on-accent); }
    .out { background: var(--surface-3); color: var(--text-2); }
    .info { display: grid; align-content: start; gap: 6px; padding: var(--space-4); }
    .club { display: flex; align-items: center; gap: 6px; font-size: 13px; font-weight: 600; color: var(--text-3); }
    strong { font-size: 16px; font-weight: 600; line-height: 1.35; }
    .price { margin-top: 4px; font-size: 18px; font-weight: 800; }
    s { margin-right: 6px; font-size: 14px; font-weight: 400; color: var(--text-3); }
    .card { transition: border-color var(--dur-calm) var(--ease-calm); }
    app-product-image { transition: transform var(--dur-calm-img) var(--ease-calm); }
    @media (hover: hover) and (pointer: fine) {
      .card:hover { border-color: var(--line-strong); }
      .card:hover app-product-image { transform: scale(1.03); }
    }
  `,
})
export class ProductCardComponent {
  readonly product = input.required<Product>();
  protected readonly soldOut = computed(() => this.product().sizes.every((s) => !s.available));
  protected readonly off = computed(() => {
    const p = this.product();
    return p.compareAtCents ? Math.round((1 - p.priceCents / p.compareAtCents) * 100) : 0;
  });
}
