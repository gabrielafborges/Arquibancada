import { DatePipe } from '@angular/common';
import { Component, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { apiMessage } from '@core/http/api-error';
import { BrlPipe } from '@shared/brl.pipe';
import { firstValueFrom } from 'rxjs';
import { AdminApiService, type AdminCoupon, type CouponInput } from '../services/admin-api.service';
import { loader } from '../services/loader';

const KIND_LABEL = { percent: 'Porcentagem', fixed: 'Valor fixo', free_shipping: 'Frete grátis' } as const;

/** "50,00" → 5000; vazio → 0. */
const toCents = (v: string) => Math.round(Number(v.replace(/\./g, '').replace(',', '.') || 0) * 100);
const fromCents = (c: number) => (c / 100).toFixed(2).replace('.', ',');
/** Data do <input type="date"> (yyyy-mm-dd) para ISO no fuso de Brasília; vazio → null. */
const toIso = (d: string, endOfDay: boolean) => (d ? `${d}T${endOfDay ? '23:59:59' : '00:00:00'}-03:00` : null);
const toDateInput = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' }) : '');

@Component({
  selector: 'app-coupons-admin-page',
  imports: [ReactiveFormsModule, DatePipe, BrlPipe],
  template: `
    <header class="admin-head">
      <h1>Cupons</h1>
      @if (!editing()) {
        <button class="btn btn-primary btn-sm" type="button" (click)="open(null)">Novo cupom</button>
      }
    </header>

    @if (editing()) {
      <form class="form-card form editor" [formGroup]="form" (ngSubmit)="save()" novalidate>
        <h2>{{ editing() === 'new' ? 'Novo cupom' : 'Editar ' + form.controls.code.value }}</h2>
        <div class="grid">
          <div class="field"><label for="code">Código</label><input id="code" class="input" formControlName="code" maxlength="20" style="text-transform: uppercase" /></div>
          <div class="field">
            <label for="kind">Tipo</label>
            <select id="kind" class="input" formControlName="kind">
              <option value="percent">Porcentagem</option>
              <option value="fixed">Valor fixo</option>
              <option value="free_shipping">Frete grátis</option>
            </select>
          </div>
          @if (form.controls.kind.value !== 'free_shipping') {
            <div class="field">
              <label for="value">{{ form.controls.kind.value === 'percent' ? 'Desconto (%)' : 'Desconto (R$)' }}</label>
              <input id="value" class="input" formControlName="value" inputmode="decimal" />
            </div>
          }
          <div class="field"><label for="min">Pedido mínimo (R$)</label><input id="min" class="input" formControlName="min" inputmode="decimal" placeholder="0,00" /></div>
          <div class="field"><label for="max">Limite de usos (vazio = sem limite)</label><input id="max" class="input" type="number" min="1" formControlName="maxUses" /></div>
          <div class="field"><label for="starts">Começa em</label><input id="starts" class="input" type="date" formControlName="startsAt" /></div>
          <div class="field"><label for="expires">Vence em</label><input id="expires" class="input" type="date" formControlName="expiresAt" /></div>
        </div>
        <div class="field"><label for="desc">Descrição (aparece para o cliente)</label><input id="desc" class="input" formControlName="description" maxlength="200" /></div>
        <label class="check"><input type="checkbox" formControlName="active" /> Ativo</label>
        <p class="hint">Cada pessoa usa cada cupom uma vez só, e isso é conferido no servidor.</p>
        @if (error()) {
          <p class="alert alert-error" role="alert">{{ error() }}</p>
        }
        <div class="row">
          <button class="btn btn-primary" type="submit" [disabled]="busy()">Salvar</button>
          <button class="btn btn-quiet" type="button" (click)="editing.set(null)">Cancelar</button>
        </div>
      </form>
    }

    @if (message(); as m) {
      <p class="alert alert-ok" role="status">{{ m }}</p>
    }

    @switch (list.state()) {
      @case ('loading') { <div class="skeleton" style="height: 220px; border-radius: 18px"></div> }
      @case ('error') { <div class="state-box" role="alert">{{ list.error() }} <button class="btn btn-quiet btn-sm" type="button" (click)="list.load()">Tentar de novo</button></div> }
      @default {
        @if (list.data()?.length) {
          <div class="table-wrap">
            <table class="table">
              <thead><tr><th>Código</th><th>Tipo</th><th>Valor</th><th>Mínimo</th><th class="num">Usos</th><th>Validade</th><th>Situação</th><th></th></tr></thead>
              <tbody>
                @for (c of list.data(); track c.id) {
                  <tr>
                    <td><strong>{{ c.code }}</strong></td>
                    <td>{{ kinds[c.kind] }}</td>
                    <td>{{ c.kind === 'percent' ? c.value + '%' : c.kind === 'fixed' ? (c.value | brl) : '—' }}</td>
                    <td>{{ c.minOrderCents ? (c.minOrderCents | brl) : '—' }}</td>
                    <td class="num">{{ c.uses }}{{ c.maxUses ? ' / ' + c.maxUses : '' }}</td>
                    <td>{{ c.expiresAt ? 'até ' + (c.expiresAt | date: 'dd/MM/yyyy') : 'sem prazo' }}</td>
                    <td>{{ status(c) }}</td>
                    <td class="num">
                      <button class="btn btn-quiet btn-sm" type="button" (click)="open(c)">Editar</button>
                      <button class="btn btn-danger btn-sm" type="button" (click)="remove(c)">Excluir</button>
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        } @else {
          <div class="state-box">Nenhum cupom cadastrado.</div>
        }
      }
    }
  `,
  styles: `
    .editor { width: auto; max-width: 820px; margin: 0 0 var(--space-5); }
    .editor h2 { margin: 0; font-size: 18px; }
    .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(200px, 1fr)); gap: var(--space-3); }
    .check { color: var(--text-2); }
    .row { display: flex; gap: var(--space-2); }
    td .btn { margin-left: 4px; }
  `,
})
export class CouponsAdminPage {
  private readonly api = inject(AdminApiService);
  protected readonly kinds = KIND_LABEL;
  protected readonly list = loader(() => this.api.coupons());
  protected readonly editing = signal<string | 'new' | null>(null);
  protected readonly busy = signal(false);
  protected readonly error = signal('');
  protected readonly message = signal('');
  protected readonly form = inject(NonNullableFormBuilder).group({
    code: ['', [Validators.required, Validators.pattern(/^[A-Za-z0-9]{3,20}$/)]],
    kind: ['percent' as AdminCoupon['kind']],
    value: ['10'],
    min: [''],
    maxUses: [null as number | null],
    startsAt: [''],
    expiresAt: [''],
    description: [''],
    active: [true],
  });

  constructor() {
    void this.list.load();
  }

  protected status(c: AdminCoupon): string {
    if (!c.active) return 'Desativado';
    if (c.expiresAt && new Date(c.expiresAt) < new Date()) return 'Vencido';
    if (c.maxUses !== null && c.uses >= c.maxUses) return 'Esgotado';
    return 'Ativo';
  }

  protected open(c: AdminCoupon | null): void {
    this.error.set('');
    this.message.set('');
    this.editing.set(c?.id ?? 'new');
    this.form.reset();
    if (c) {
      this.form.setValue({
        code: c.code,
        kind: c.kind,
        value: c.kind === 'fixed' ? fromCents(c.value) : String(c.value),
        min: c.minOrderCents ? fromCents(c.minOrderCents) : '',
        maxUses: c.maxUses,
        startsAt: toDateInput(c.startsAt),
        expiresAt: toDateInput(c.expiresAt),
        description: c.description,
        active: c.active,
      });
    }
  }

  protected async save(): Promise<void> {
    if (this.form.invalid) {
      this.error.set('Código: 3 a 20 letras ou números, sem espaço.');
      return;
    }
    const v = this.form.getRawValue();
    const body: CouponInput = {
      code: v.code.toUpperCase(),
      kind: v.kind,
      value: v.kind === 'free_shipping' ? 0 : v.kind === 'fixed' ? toCents(v.value) : Math.trunc(Number(v.value)),
      minOrderCents: toCents(v.min),
      maxUses: v.maxUses || null,
      startsAt: toIso(v.startsAt, false),
      expiresAt: toIso(v.expiresAt, true),
      description: v.description.trim(),
      active: v.active,
    };
    const id = this.editing();
    this.busy.set(true);
    this.error.set('');
    try {
      await firstValueFrom(this.api.saveCoupon(id === 'new' ? null : id, body));
      this.editing.set(null);
      this.message.set(`Cupom ${body.code} salvo.`);
      await this.list.load(true);
    } catch (e) {
      this.error.set(apiMessage(e));
    } finally {
      this.busy.set(false);
    }
  }

  protected async remove(c: AdminCoupon): Promise<void> {
    if (!confirm(`Excluir o cupom ${c.code}? Se já foi usado, ele só é desativado.`)) return;
    try {
      const r = await firstValueFrom(this.api.deleteCoupon(c.id));
      this.message.set(r.archived ? `${c.code} já foi usado: ficou desativado, mas continua no histórico.` : `${c.code} excluído.`);
      await this.list.load(true);
    } catch (e) {
      this.message.set(apiMessage(e));
    }
  }
}
