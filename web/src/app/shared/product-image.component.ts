import { Component, computed, input, signal } from '@angular/core';
import type { Category, ClubArt } from '@core/store/store.models';
import { environment } from '@env/environment';
import { JerseyArtComponent } from './jersey-art.component';

/** Foto do produto da loja oficial; sem foto (ou se ela falhar), a camisa desenhada com as cores do clube. */
@Component({
  selector: 'app-product-image',
  imports: [JerseyArtComponent],
  template: `
    @if (src() && !failed()) {
      <img [src]="src()" [alt]="label()" loading="lazy" decoding="async" [class.ready]="ready()" (load)="ready.set(true)" (error)="failed.set(true)" />
    } @else {
      <app-jersey-art class="art" [club]="club()" [category]="category()" [slug]="slug()" [label]="label()" />
    }
  `,
  styles: `
    :host { display: grid; place-items: center; width: 100%; height: 100%; }
    /* Fundo branco da foto some no fundo do cartão. */
    img { width: 100%; height: 100%; object-fit: contain; mix-blend-mode: multiply; opacity: 0; transition: opacity var(--dur-calm-img) var(--ease-calm); }
    img.ready { opacity: 1; }
    .art { width: var(--art-size, 72%); }
  `,
})
export class ProductImageComponent {
  readonly image = input<string | null | undefined>(null);
  readonly club = input<ClubArt | null | undefined>(null);
  readonly category = input<Category | null | undefined>('camisa');
  readonly slug = input<string | null | undefined>('');
  readonly label = input('');
  protected readonly src = computed(() => (this.image() ? `${environment.apiUrl}${this.image()}` : null));
  protected readonly ready = signal(false);
  protected readonly failed = signal(false);
}
