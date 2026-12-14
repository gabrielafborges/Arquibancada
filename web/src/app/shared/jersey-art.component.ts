import { Component, computed, input } from '@angular/core';
import type { Category, ClubArt } from '@core/store/store.models';

let seq = 0;

const BRAND: ClubArt = { primaryColor: '#1D4ED8', secondaryColor: '#FFFFFF', kitPattern: 'solid', abbreviation: 'ARQ' };

/**
 * Arte própria dos produtos, desenhada em SVG com as cores de cada clube.
 * Nenhuma foto de uniforme oficial é usada.
 */
@Component({
  selector: 'app-jersey-art',
  template: `
    <svg viewBox="0 0 200 200" role="img" [attr.aria-label]="label()" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <clipPath [attr.id]="clip">
          @switch (shape()) {
            @case ('hoodie') { <path [attr.d]="HOODIE" /> }
            @default { <path [attr.d]="SHIRT" /> }
          }
        </clipPath>
        <linearGradient [attr.id]="shade" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stop-color="#fff" stop-opacity="0.18" />
          <stop offset="0.55" stop-color="#fff" stop-opacity="0" />
          <stop offset="1" stop-color="#000" stop-opacity="0.28" />
        </linearGradient>
      </defs>

      @switch (shape()) {
        @case ('ball') {
          <circle cx="100" cy="100" r="62" fill="#f4f6fb" />
          <path d="M100 72l22 16-8 26H86l-8-26z" fill="#0b1530" />
          <path d="M100 38v34M122 88l34-10M114 114l20 30M86 114l-20 30M78 88l-34-10" stroke="#0b1530" stroke-width="5" />
          <circle cx="100" cy="100" r="62" [attr.fill]="'url(#' + shade + ')'" />
        }
        @case ('cap') {
          <path d="M42 120c0-40 26-66 58-66s58 26 58 66z" [attr.fill]="art().primaryColor" />
          <path d="M100 54v66M70 62c8 18 10 38 10 58M130 62c-8 18-10 38-10 58" stroke="#000" stroke-opacity="0.2" stroke-width="3" fill="none" />
          <path d="M34 120h132c8 0 10 14 0 16-40 8-92 8-132 0-10-2-8-16 0-16z" [attr.fill]="art().secondaryColor" />
          <circle cx="100" cy="54" r="5" [attr.fill]="art().secondaryColor" />
        }
        @case ('scarf') {
          <g transform="rotate(-18 100 100)">
            <rect x="28" y="78" width="144" height="44" rx="6" [attr.fill]="art().primaryColor" />
            @for (x of [46, 82, 118, 154]; track x) {
              <rect [attr.x]="x" y="78" width="14" height="44" [attr.fill]="art().secondaryColor" />
            }
            @for (x of [30, 40, 50, 150, 160, 170]; track x) {
              <rect [attr.x]="x - 2" y="122" width="4" height="16" [attr.fill]="art().primaryColor" />
            }
          </g>
        }
        @default {
          <g [attr.clip-path]="'url(#' + clip + ')'">
            <rect width="200" height="200" [attr.fill]="base()" />
            @switch (pattern()) {
              @case ('stripes') {
                @for (x of [46, 70, 94, 118, 142]; track x) {
                  <rect [attr.x]="x" y="0" width="12" height="200" [attr.fill]="accent()" />
                }
              }
              @case ('hoops') {
                @for (y of [44, 76, 108, 140, 172]; track y) {
                  <rect x="0" [attr.y]="y" width="200" height="16" [attr.fill]="accent()" />
                }
              }
              @case ('sash') {
                <polygon points="40,40 70,30 170,170 140,182" [attr.fill]="accent()" />
              }
              @case ('band') {
                <rect x="0" y="78" width="200" height="22" [attr.fill]="accent()" />
              }
            }
            <rect width="200" height="200" [attr.fill]="'url(#' + shade + ')'" />
          </g>
          @if (shape() === 'shirt') {
            <path d="M80 22q20 18 40 0" fill="none" [attr.stroke]="trim()" stroke-width="5" stroke-linecap="round" />
            <path d="M28 58l14 22M172 58l-14 22" [attr.stroke]="trim()" stroke-width="5" stroke-linecap="round" />
          }
          @if (shape() === 'hoodie') {
            <path d="M92 66v26M108 66v26" stroke="#fff" stroke-opacity="0.7" stroke-width="3" stroke-linecap="round" />
          }
          <text x="100" [attr.y]="shape() === 'hoodie' ? 128 : 118" text-anchor="middle" font-family="Archivo, Arial, sans-serif"
            font-weight="900" [attr.font-size]="shape() === 'tee' ? 26 : 15" [attr.fill]="textColor()" opacity="0.92">
            {{ shape() === 'tee' ? '38' : art().abbreviation }}
          </text>
        }
      }
    </svg>
  `,
  styles: `
    :host { display: block; }
    svg { width: 100%; height: 100%; display: block; filter: drop-shadow(0 18px 24px rgba(0, 0, 0, 0.45)); }
  `,
})
export class JerseyArtComponent {
  readonly club = input<ClubArt | null | undefined>(null);
  readonly category = input<Category | null | undefined>('camisa');
  /** Usado para escolher o desenho de acessórios e peças casuais (boné, bola, cachecol, moletom). */
  readonly slug = input<string | null | undefined>('');
  readonly label = input('');

  protected readonly SHIRT = 'M60 30l20-8q20 12 40 0l20 8 35 25-15 27-15-8v101q-45 7-90 0V74l-15 8-15-27z';
  protected readonly HOODIE = 'M62 46l22-14q16-26 32 0l22 14 32 26-14 30-16-10v96q-40 8-80 0v-96l-16 10-14-30z';
  protected readonly clip = `jersey-clip-${++seq}`;
  protected readonly shade = `jersey-shade-${seq}`;

  protected readonly art = computed<ClubArt>(() => this.club() ?? BRAND);
  protected readonly shape = computed(() => {
    const slug = this.slug() ?? '';
    if (this.category() === 'acessorio') return slug.includes('bola') ? 'ball' : slug.includes('bone') ? 'cap' : 'scarf';
    if (this.category() === 'casual') return slug.includes('moletom') ? 'hoodie' : 'tee';
    return 'shirt';
  });
  /** Camisa de treino inverte as cores e não tem listras. */
  private readonly training = computed(() => this.category() === 'treino');
  protected readonly pattern = computed(() => (this.training() || !this.club() ? 'solid' : this.art().kitPattern));
  protected readonly base = computed(() => (this.training() ? this.art().secondaryColor : this.art().primaryColor));
  protected readonly accent = computed(() => (this.training() ? this.art().primaryColor : this.art().secondaryColor));
  protected readonly trim = computed(() => (this.base().toUpperCase() === this.accent().toUpperCase() ? '#888' : this.accent()));
  protected readonly textColor = computed(() => (luminance(this.base()) > 0.6 ? '#0b1530' : '#ffffff'));
}

function luminance(hex: string): number {
  const n = parseInt(hex.slice(1), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
}
