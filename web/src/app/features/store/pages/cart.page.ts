import { Component, effect, inject, signal, untracked } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { apiMessage } from '@core/http/api-error';
import { CartService } from '@core/store/cart.service';
import { StoreApiService } from '@core/store/store-api.service';
import type { Quote, QuoteLine } from '@core/store/store.models';
import { BrlPipe } from '@shared/brl.pipe';
import { ProductImageComponent } from '@shared/product-image.component';
import { firstValueFrom } from 'rxjs';
import { OrderSummaryComponent } from '../components/order-summary.component';

@Component({
  selector: 'app-cart-page',
  imports: [RouterLink, BrlPipe, ProductImageComponent, OrderSummaryComponent],
  template: `
    <section class="page">
      <div class="container">
        <p class="eyebrow">Carrinho</p>
        <h1 class="display">Seu <span class="accent">carrinho</span></h1>

        @if (!cart.items().length) {
          <div class="empty glass">
            <strong>O carrinho está vazio.</strong>
            <p>Escolha a camisa do seu time na loja.</p>
            <a class="btn btn-primary" routerLink="/loja">Ir para a loja</a>
          </div>
        } @else {
          <div class="layout">
            <div class="lines">
              @if (error()) {
                <p class="alert alert-error" role="alert">{{ error() }} <button class="plain link" type="button" (click)="refresh()">Tentar de novo</button></p>
              }
              @for (issue of quote()?.issues ?? []; track issue) {
                <p class="alert alert-error" role="alert">{{ issue }}</p>
              }
              @for (line of lines(); track line.productId + line.size) {
                <article class="line glass" [class.dim]="line.unavailable">
                  <div class="thumb"><app-product-image [image]="line.image" [club]="line.club" [category]="line.category" [slug]="line.slug" [label]="line.name ?? ''" /></div>
                  <div class="meta">
                    @if (line.unavailable) {
                      <strong>Produto indisponível</strong>
                    } @else {
                      <a class="name" [routerLink]="['/loja', line.slug]">{{ line.name }}</a>
                      <span class="hint">Tamanho {{ line.size === 'U' ? 'único' : line.size }} · {{ line.unitPriceCents | brl }} cada</span>
                    }
                  </div>
                  @if (!line.unavailable) {
                    <div class="qty" role="group" [attr.aria-label]="'Quantidade de ' + line.name">
                      <button type="button" (click)="setQty(line, line.quantity - 1)" aria-label="Diminuir">−</button>
                      <span>{{ line.quantity }}</span>
                      <button type="button" (click)="setQty(line, line.quantity + 1)" [disabled]="line.quantity >= (line.maxQuantity ?? 10)" aria-label="Aumentar">+</button>
                    </div>
                    <strong class="total">{{ line.lineTotalCents | brl }}</strong>
                  }
                  <button class="remove" type="button" (click)="remove(line)" aria-label="Remover">✕</button>
                </article>
              } @empty {
                <div class="skeleton" style="height: 120px; border-radius: 18px"></div>
              }
            </div>

            <aside class="side">
              <form class="coupon glass" (submit)="$event.preventDefault(); applyCoupon(code.value)">
                <label for="coupon">Cupom de desconto</label>
                <div class="row">
                  <input #code id="coupon" class="input" maxlength="20" [value]="cart.couponCode()" placeholder="Ex.: BEMVINDO10" autocomplete="off" />
                  <button class="btn btn-quiet" type="submit">Aplicar</button>
                </div>
                @if (quote()?.coupon; as c) {
                  <p class="alert" [class.alert-ok]="c.applied" [class.alert-error]="!c.applied">{{ c.code }}: {{ c.message }}</p>
                }
              </form>
              <app-order-summary [totals]="quote()?.totals ?? null" [loading]="loading()" />
              <button class="btn btn-primary btn-block" type="button" [disabled]="!canCheckout()" (click)="checkout()">Finalizar compra</button>
            </aside>
          </div>
        }
      </div>
    </section>
  `,
  styles: `
    .layout { display: grid; grid-template-columns: 1fr 360px; gap: var(--space-6); margin-top: var(--space-6); align-items: start; }
    .lines { display: grid; gap: var(--space-3); }
    .line { display: grid; grid-template-columns: 80px 1fr auto auto auto; align-items: center; gap: var(--space-4); padding: var(--space-3) var(--space-4); border-radius: var(--radius); }
    .line.dim { opacity: 0.55; }
    .thumb { width: 80px; height: 80px; padding: 6px; }
    .meta { display: grid; gap: 4px; }
    .name { color: var(--text); font-weight: 600; text-decoration: none; }
    .total { font-family: var(--font-display); font-size: 17px; min-width: 96px; text-align: right; }
    .qty { display: flex; align-items: center; border: 1px solid var(--line-strong); border-radius: var(--radius-pill); }
    .qty button { width: 34px; height: 36px; border: 0; background: none; color: var(--text); font-size: 18px; cursor: pointer; }
    .qty button:disabled { opacity: 0.3; }
    .qty span { min-width: 20px; text-align: center; font-weight: 700; }
    .remove { width: 34px; height: 34px; border: 0; border-radius: 50%; background: var(--surface); color: var(--text-3); cursor: pointer; }
    .remove:hover { color: var(--loss); }
    .side { display: grid; gap: var(--space-4); position: sticky; top: calc(var(--header-h) + var(--space-4)); }
    .coupon { display: grid; gap: var(--space-2); padding: var(--space-4); border-radius: var(--radius); }
    .coupon label { font-size: 13px; font-weight: 600; color: var(--text-2); }
    .row { display: flex; gap: var(--space-2); }
    .row .input { text-transform: uppercase; }
    .coupon .alert { margin: 0; }
    .center { text-align: center; margin: 0; }
    .empty { display: grid; justify-items: start; gap: var(--space-2); margin-top: var(--space-6); padding: var(--space-6); border-radius: var(--radius-lg); }
    .empty p { margin: 0; color: var(--text-2); }
    .plain { border: 0; background: none; font: inherit; cursor: pointer; padding: 0; }
    @media (max-width: 900px) {
      .layout { grid-template-columns: 1fr; }
      .side { position: static; }
      .line { grid-template-columns: 64px 1fr auto; }
      .thumb { width: 64px; height: 64px; }
      .total { grid-column: 2; text-align: left; }
    }
  `,
})
export class CartPage {
  protected readonly cart = inject(CartService);
  private readonly api = inject(StoreApiService);
  private readonly router = inject(Router);

  protected readonly quote = signal<Quote | null>(null);
  protected readonly lines = signal<QuoteLine[]>([]);
  protected readonly loading = signal(false);
  protected readonly error = signal('');
  private request = 0;

  constructor() {
    effect(() => {
      const items = this.cart.items();
      const coupon = this.cart.couponCode();
      untracked(() => void this.load(items, coupon));
    });
  }

  protected canCheckout(): boolean {
    const q = this.quote();
    return !!q && !this.loading() && q.issues.length === 0 && q.lines.every((l) => !l.unavailable);
  }

  private async load(items = this.cart.items(), coupon = this.cart.couponCode()): Promise<void> {
    if (!items.length) {
      this.quote.set(null);
      this.lines.set([]);
      return;
    }
    const id = ++this.request;
    this.loading.set(true);
    this.error.set('');
    try {
      const q = await firstValueFrom(this.api.quote(items, coupon || undefined));
      if (id !== this.request) return;
      this.quote.set(q);
      this.lines.set(q.lines);
    } catch (e) {
      if (id === this.request) this.error.set(apiMessage(e, 'Não deu para calcular o carrinho.'));
    } finally {
      if (id === this.request) this.loading.set(false);
    }
  }

  protected refresh(): void {
    void this.load();
  }

  protected setQty(line: QuoteLine, quantity: number): void {
    this.cart.setQuantity(line.productId, line.size, quantity);
  }

  protected remove(line: QuoteLine): void {
    this.cart.remove(line.productId, line.size);
  }

  protected applyCoupon(code: string): void {
    this.cart.couponCode.set(code.trim().toUpperCase());
  }

  protected checkout(): void {
    void this.router.navigateByUrl('/checkout');
  }
}
