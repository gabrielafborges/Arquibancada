import { computed, effect, Injectable, signal } from '@angular/core';
import type { CartItem, Size } from './store.models';

const KEY = 'arquibancada.carrinho.v1';
const MAX_QTY = 10;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SIZES = new Set(['P', 'M', 'G', 'GG', 'XG', 'U']);

/**
 * Carrinho no localStorage: só produto, tamanho e quantidade. Mesmo que alguém edite o
 * localStorage, o servidor recalcula tudo — aqui a validação só evita lixo na tela.
 */
@Injectable({ providedIn: 'root' })
export class CartService {
  private readonly state = signal<CartItem[]>(this.read());
  readonly items = this.state.asReadonly();
  readonly count = computed(() => this.state().reduce((n, i) => n + i.quantity, 0));
  readonly couponCode = signal<string>('');

  constructor() {
    effect(() => {
      try {
        localStorage.setItem(KEY, JSON.stringify(this.state()));
      } catch {
        /* modo privado ou armazenamento cheio: o carrinho fica só na memória */
      }
    });
    // Outra aba mexeu no carrinho: acompanha.
    if (typeof window !== 'undefined') window.addEventListener('storage', (e) => e.key === KEY && this.state.set(this.read()));
  }

  add(productId: string, size: Size, quantity = 1): void {
    this.state.update((items) => {
      const found = items.find((i) => i.productId === productId && i.size === size);
      if (found) return items.map((i) => (i === found ? { ...i, quantity: Math.min(MAX_QTY, i.quantity + quantity) } : i));
      return [...items, { productId, size, quantity: Math.min(MAX_QTY, Math.max(1, quantity)) }];
    });
  }

  setQuantity(productId: string, size: Size, quantity: number): void {
    const q = Math.trunc(quantity);
    if (!Number.isFinite(q) || q < 1) return this.remove(productId, size);
    this.state.update((items) => items.map((i) => (i.productId === productId && i.size === size ? { ...i, quantity: Math.min(MAX_QTY, q) } : i)));
  }

  remove(productId: string, size: Size): void {
    this.state.update((items) => items.filter((i) => !(i.productId === productId && i.size === size)));
  }

  clear(): void {
    this.state.set([]);
    this.couponCode.set('');
  }

  private read(): CartItem[] {
    try {
      const raw: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]');
      if (!Array.isArray(raw)) return [];
      return raw
        .filter((i): i is CartItem => !!i && UUID.test(i.productId) && SIZES.has(i.size) && Number.isInteger(i.quantity) && i.quantity >= 1)
        .map((i) => ({ productId: i.productId, size: i.size, quantity: Math.min(MAX_QTY, i.quantity) }))
        .slice(0, 20);
    } catch {
      return [];
    }
  }
}
