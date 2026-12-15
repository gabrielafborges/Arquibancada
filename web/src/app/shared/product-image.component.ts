import { Component, DestroyRef, computed, inject, input, signal } from '@angular/core';
import type { Category, ClubArt } from '@core/store/store.models';
import { environment } from '@env/environment';
import { JerseyArtComponent } from './jersey-art.component';

/**
 * Foto do produto da loja oficial; sem foto (ou se ela falhar depois de algumas tentativas), a camisa
 * desenhada com as cores do clube.
 */
@Component({
  selector: 'app-product-image',
  imports: [JerseyArtComponent],
  template: `
    @if (src() && !failed()) {
      <img [src]="src()" [alt]="label()" loading="lazy" decoding="async" [class.ready]="ready()" (load)="ready.set(true)" (error)="retry()" />
    } @else {
      <app-jersey-art class="art" [club]="club()" [category]="category()" [slug]="slug()" [label]="label()" />
    }
  `,
  styles: `
    :host { display: grid; place-items: center; width: 100%; height: 100%; overflow: hidden; }
    /* A API entrega a foto quadrada, com a peça centralizada em fundo branco. */
    img { display: block; width: 100%; height: 100%; object-fit: cover; opacity: 0; transition: opacity var(--dur-calm-img) var(--ease-calm); }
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
  protected readonly ready = signal(false);
  protected readonly failed = signal(false);
  private readonly attempt = signal(0);
  private timer?: ReturnType<typeof setTimeout>;

  protected readonly src = computed(() => {
    const image = this.image();
    if (!image) return null;
    const n = this.attempt();
    return `${environment.apiUrl}${image}${n ? `${image.includes('?') ? '&' : '?'}tentativa=${n}` : ''}`;
  });

  constructor() {
    inject(DestroyRef).onDestroy(() => clearTimeout(this.timer));
  }

  /** Uma falha passageira (rede, API reiniciando) não troca a foto pelo desenho na primeira vez. */
  protected retry(): void {
    const n = this.attempt();
    if (n >= MAX_RETRIES) {
      this.failed.set(true);
      return;
    }
    this.timer = setTimeout(() => this.attempt.set(n + 1), 1500 * (n + 1));
  }
}

const MAX_RETRIES = 3;
