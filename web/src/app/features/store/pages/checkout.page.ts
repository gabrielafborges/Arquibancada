import { HttpClient } from '@angular/common/http';
import { Component, inject, signal, type OnInit } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '@core/auth/auth.service';
import { apiMessage } from '@core/http/api-error';
import { CartService } from '@core/store/cart.service';
import { StoreApiService } from '@core/store/store-api.service';
import type { Quote } from '@core/store/store.models';
import { BrlPipe } from '@shared/brl.pipe';
import { firstValueFrom } from 'rxjs';
import { OrderSummaryComponent } from '../components/order-summary.component';

interface ViaCep {
  logradouro?: string;
  bairro?: string;
  localidade?: string;
  uf?: string;
  erro?: boolean;
}

const UFS = 'AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO'.split(' ');

@Component({
  selector: 'app-checkout-page',
  imports: [ReactiveFormsModule, RouterLink, OrderSummaryComponent, BrlPipe],
  template: `
    <section class="page">
      <div class="container">
        <p class="eyebrow">Finalizar compra</p>
        <h1 class="display">Quase <span class="accent">lá</span></h1>

        @if (!cart.items().length) {
          <div class="form-card"><h2>Carrinho vazio</h2><a class="btn btn-primary" routerLink="/loja">Ir para a loja</a></div>
        } @else {
          <form class="layout" [formGroup]="form" (ngSubmit)="submit()" novalidate>
            <div class="col">
              <fieldset class="form-card form">
                <legend>Entrega</legend>
                <div class="field">
                  <label for="name">Quem recebe</label>
                  <input id="name" class="input" formControlName="name" autocomplete="name" maxlength="80" />
                </div>
                <div class="grid-2">
                  <div class="field">
                    <label for="cep">CEP</label>
                    <input id="cep" class="input" formControlName="cep" inputmode="numeric" autocomplete="postal-code" maxlength="9" (blur)="lookupCep()" />
                    @if (cepMsg()) {
                      <span class="hint">{{ cepMsg() }}</span>
                    }
                  </div>
                  <div class="field">
                    <label for="state">UF</label>
                    <select id="state" class="input" formControlName="state">
                      <option value="">—</option>
                      @for (uf of ufs; track uf) {
                        <option [value]="uf">{{ uf }}</option>
                      }
                    </select>
                  </div>
                </div>
                <div class="field">
                  <label for="street">Rua</label>
                  <input id="street" class="input" formControlName="street" autocomplete="address-line1" maxlength="120" />
                </div>
                <div class="grid-2">
                  <div class="field">
                    <label for="number">Número</label>
                    <input id="number" class="input" formControlName="number" maxlength="10" />
                  </div>
                  <div class="field">
                    <label for="complement">Complemento</label>
                    <input id="complement" class="input" formControlName="complement" autocomplete="address-line2" maxlength="60" />
                  </div>
                </div>
                <div class="grid-2">
                  <div class="field">
                    <label for="district">Bairro</label>
                    <input id="district" class="input" formControlName="district" maxlength="60" />
                  </div>
                  <div class="field">
                    <label for="city">Cidade</label>
                    <input id="city" class="input" formControlName="city" autocomplete="address-level2" maxlength="60" />
                  </div>
                </div>
              </fieldset>

              <fieldset class="form-card pay">
                <legend>Pagamento</legend>
                <label class="option" [class.on]="form.controls.paymentMethod.value === 'pix'">
                  <input type="radio" formControlName="paymentMethod" value="pix" />
                  <span><strong>Pix</strong><small>Aprovação na hora. O código vale 30 minutos.</small></span>
                </label>
                <label class="option" [class.on]="form.controls.paymentMethod.value === 'card'" [class.off]="!quote()?.cardEnabled">
                  <input type="radio" formControlName="paymentMethod" value="card" [attr.disabled]="quote()?.cardEnabled ? null : true" />
                  <span>
                    <strong>Cartão de crédito</strong>
                    <small>{{ quote()?.cardEnabled ? 'Página segura da Stripe (modo teste: use 4242 4242 4242 4242).' : 'Indisponível no momento.' }}</small>
                  </span>
                </label>
              </fieldset>
            </div>

            <aside class="side">
              <ul class="items glass">
                @for (l of quote()?.lines ?? []; track l.productId + l.size) {
                  <li><span>{{ l.quantity }}× {{ l.name }} ({{ l.size }})</span><span>{{ l.lineTotalCents | brl }}</span></li>
                }
              </ul>
              @if (quote()?.coupon; as c) {
                <p class="alert" [class.alert-ok]="c.applied" [class.alert-error]="!c.applied">Cupom {{ c.code }}: {{ c.message }}</p>
              }
              <app-order-summary [totals]="quote()?.totals ?? null" />
              @if (error()) {
                <p class="alert alert-error" role="alert">{{ error() }}</p>
              }
              <button class="btn btn-primary btn-block" type="submit" [disabled]="busy() || !quote() || (quote()?.issues?.length ?? 0) > 0">
                {{ busy() ? 'Enviando…' : form.controls.paymentMethod.value === 'pix' ? 'Gerar Pix' : 'Pagar com cartão' }}
              </button>
              <p class="hint">Comprando como {{ auth.user()?.email }}. Pagamento de teste: nada é cobrado.</p>
            </aside>
          </form>
        }
      </div>
    </section>
  `,
  styles: `
    .layout { display: grid; grid-template-columns: 1fr 380px; gap: var(--space-6); margin-top: var(--space-6); align-items: start; }
    .col { display: grid; gap: var(--space-5); }
    .form-card { width: auto; margin: 0; }
    legend { float: left; width: 100%; margin-bottom: var(--space-4); font-size: 20px; font-weight: 700; }
    fieldset { border: 1px solid var(--line); }
    .grid-2 { display: grid; grid-template-columns: 1fr 1fr; gap: var(--space-3); }
    .pay { display: grid; gap: var(--space-3); }
    .option { display: flex; gap: var(--space-3); align-items: flex-start; padding: var(--space-4); border: 1px solid var(--line-strong); border-radius: var(--radius-sm); cursor: pointer; }
    .option.on { border-color: var(--text); background: var(--surface); }
    .option.off { opacity: 0.5; cursor: not-allowed; }
    .option span { display: grid; gap: 2px; }
    .option small { color: var(--text-3); }
    .side { display: grid; gap: var(--space-3); position: sticky; top: calc(var(--header-h) + var(--space-4)); }
    .items { margin: 0; padding: var(--space-3) var(--space-4); border-radius: var(--radius); list-style: none; display: grid; gap: var(--space-2); font-size: 14px; color: var(--text-2); }
    .items li { display: flex; justify-content: space-between; gap: var(--space-3); }
    .side .alert { margin: 0; }
    @media (max-width: 900px) { .layout { grid-template-columns: 1fr; } .side { position: static; } }
  `,
})
export class CheckoutPage implements OnInit {
  protected readonly cart = inject(CartService);
  protected readonly auth = inject(AuthService);
  private readonly api = inject(StoreApiService);
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);

  protected readonly ufs = UFS;
  protected readonly form = inject(NonNullableFormBuilder).group({
    name: [this.auth.user()?.name ?? '', [Validators.required, Validators.maxLength(80)]],
    cep: ['', [Validators.required, Validators.pattern(/^\d{5}-?\d{3}$/)]],
    street: ['', Validators.required],
    number: ['', Validators.required],
    complement: [''],
    district: ['', Validators.required],
    city: ['', Validators.required],
    state: ['', Validators.required],
    paymentMethod: ['pix' as 'pix' | 'card', Validators.required],
  });
  protected readonly quote = signal<Quote | null>(null);
  protected readonly busy = signal(false);
  protected readonly error = signal('');
  protected readonly cepMsg = signal('');

  async ngOnInit(): Promise<void> {
    if (!this.cart.items().length) return;
    try {
      this.quote.set(await firstValueFrom(this.api.quote(this.cart.items(), this.cart.couponCode() || undefined)));
    } catch (e) {
      this.error.set(apiMessage(e, 'Não deu para calcular o pedido.'));
    }
  }

  /** Preenche o endereço pelo CEP (ViaCEP, API pública). Se falhar, a pessoa digita. */
  protected async lookupCep(): Promise<void> {
    const cep = this.form.controls.cep.value.replace(/\D/g, '');
    if (cep.length !== 8) return;
    this.cepMsg.set('Buscando endereço…');
    try {
      const r = await firstValueFrom(this.http.get<ViaCep>(`https://viacep.com.br/ws/${cep}/json/`));
      if (r.erro) {
        this.cepMsg.set('CEP não encontrado. Preencha o endereço.');
        return;
      }
      this.form.patchValue({ street: r.logradouro ?? '', district: r.bairro ?? '', city: r.localidade ?? '', state: r.uf ?? '' });
      this.cepMsg.set('');
    } catch {
      this.cepMsg.set('Não deu para buscar o CEP. Preencha o endereço.');
    }
  }

  async submit(): Promise<void> {
    this.form.markAllAsTouched();
    if (this.form.invalid) {
      this.error.set('Preencha todos os dados de entrega.');
      return;
    }
    const { paymentMethod, ...shipping } = this.form.getRawValue();
    this.busy.set(true);
    this.error.set('');
    try {
      const res = await firstValueFrom(
        this.api.checkout({ items: this.cart.items(), couponCode: this.cart.couponCode() || undefined, paymentMethod, shipping }),
      );
      this.cart.clear();
      // Só segue para a página da Stripe; qualquer outro endereço é ignorado.
      if (res.checkoutUrl && res.checkoutUrl.startsWith('https://checkout.stripe.com/')) {
        window.location.href = res.checkoutUrl;
        return;
      }
      await this.router.navigate(['/conta/pedidos', res.order.id]);
    } catch (e) {
      this.error.set(apiMessage(e, 'Não deu para finalizar o pedido.'));
      // O estoque ou o cupom podem ter mudado: atualiza o resumo.
      void this.ngOnInit();
    } finally {
      this.busy.set(false);
    }
  }
}
