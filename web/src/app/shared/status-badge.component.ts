import { Component, input } from '@angular/core';
import { STATUS_LABEL, type OrderStatus } from '@core/store/store.models';

@Component({
  selector: 'app-status-badge',
  template: `<span class="badge" [attr.data-status]="status()">{{ label[status()] }}</span>`,
  styles: `
    .badge { display: inline-block; padding: 4px 10px; border-radius: var(--radius-pill); font-size: 12px; font-weight: 700; white-space: nowrap; background: var(--glass-strong); color: var(--text-2); }
    [data-status='pending_payment'] { background: var(--accent-soft); color: var(--accent-text); }
    [data-status='paid'], [data-status='delivered'] { background: rgba(22, 163, 74, 0.1); color: var(--ok-text); }
    [data-status='preparing'], [data-status='shipped'] { background: rgba(59, 130, 246, 0.16); color: #1d4ed8; }
    [data-status='cancelled'], [data-status='expired'] { background: rgba(220, 38, 38, 0.08); color: var(--danger-text); }
  `,
})
export class StatusBadgeComponent {
  readonly status = input.required<OrderStatus>();
  protected readonly label = STATUS_LABEL;
}
