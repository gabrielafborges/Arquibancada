import { Component, input } from '@angular/core';
import type { Totals } from '@core/store/store.models';
import { BrlPipe } from '@shared/brl.pipe';

@Component({
  selector: 'app-order-summary',
  imports: [BrlPipe],
  template: `
    <dl class="summary glass" [attr.aria-busy]="loading()">
      @if (totals(); as t) {
        <div><dt>Subtotal</dt><dd>{{ t.subtotalCents | brl }}</dd></div>
        @if (t.discountCents) {
          <div class="discount"><dt>Desconto</dt><dd>− {{ t.discountCents | brl }}</dd></div>
        }
        <div><dt>Frete</dt><dd>{{ t.shippingCents ? (t.shippingCents | brl) : 'Grátis' }}</dd></div>
        <div class="total"><dt>Total</dt><dd>{{ t.totalCents | brl }}</dd></div>
      } @else {
        <div class="skeleton" style="height: 120px"></div>
      }
    </dl>
  `,
  styles: `
    .summary { display: grid; gap: var(--space-2); margin: 0; padding: var(--space-4) var(--space-5); border-radius: var(--radius); }
    .summary[aria-busy='true'] { opacity: 0.6; }
    div { display: flex; justify-content: space-between; color: var(--text-2); }
    dt, dd { margin: 0; }
    .discount { color: var(--win); }
    .total { margin-top: var(--space-2); padding-top: var(--space-3); border-top: 1px solid var(--line); color: var(--text); font-family: var(--font-display); font-size: 22px; font-weight: 800; }
  `,
})
export class OrderSummaryComponent {
  readonly totals = input<Totals | null>(null);
  readonly loading = input(false);
}
