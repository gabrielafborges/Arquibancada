import { Component, inject, input, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { BrasileiraoShowcaseComponent } from '@features/auth/components/brasileirao-showcase.component';
import { safeReturnUrl } from '@core/auth/auth.guards';
import { AuthService } from '@core/auth/auth.service';
import { apiCode, apiMessage } from '@core/http/api-error';

@Component({
  selector: 'app-login-page',
  imports: [ReactiveFormsModule, RouterLink, BrasileiraoShowcaseComponent],
  template: `
    <section class="form-page auth-split">
      <app-brasileirao-showcase class="auth-art" />
      <div class="auth-side">
        <div class="form-card">
          @if (step() === 'password') {
            <h1>Entrar</h1>
            <p>Acesse sua conta para acompanhar pedidos e agendamentos.</p>

            <form class="form" [formGroup]="form" (ngSubmit)="submit()" novalidate>
              <div class="field">
                <label for="email">E-mail</label>
                <input id="email" class="input" type="email" formControlName="email" autocomplete="email" maxlength="254" />
              </div>
              <div class="field">
                <label for="password">Senha</label>
                <input id="password" class="input" type="password" formControlName="password" autocomplete="current-password" maxlength="128" />
              </div>

              @if (error()) {
                <p class="alert alert-error" role="alert">
                  {{ error() }}
                  @if (notVerified()) {
                    <br /><button type="button" class="link as-link" (click)="resend()">Reenviar link de confirmação</button>
                  }
                </p>
              }
              @if (info()) {
                <p class="alert alert-ok" role="status">{{ info() }}</p>
              }

              <button class="btn btn-primary btn-block" type="submit" [disabled]="busy()">
                {{ busy() ? 'Entrando…' : 'Entrar' }}
              </button>
            </form>

            <div class="form-links">
              <a routerLink="/esqueci-a-senha">Esqueci a senha</a>
              <span>Novo por aqui? <a routerLink="/cadastro">Criar conta</a></span>
            </div>
          } @else {
            <h1>Código de acesso</h1>
            <p>Abra o app autenticador no celular e digite o código de 6 dígitos da Arquibancada. Ele muda a cada 30 segundos.</p>

            <form class="form" (submit)="$event.preventDefault(); submitCode()" novalidate>
              <div class="field">
                <label for="code">Código do app</label>
                <input
                  id="code"
                  class="input code-input"
                  inputmode="numeric"
                  autocomplete="one-time-code"
                  maxlength="6"
                  [value]="code()"
                  (input)="onCode($event)"
                />
              </div>
              @if (error()) {
                <p class="alert alert-error" role="alert">{{ error() }}</p>
              }
              @if (info()) {
                <p class="alert alert-ok" role="status">{{ info() }}</p>
              }
              <button class="btn btn-primary btn-block" type="submit" [disabled]="busy() || code().length !== 6">
                {{ busy() ? 'Conferindo…' : 'Confirmar' }}
              </button>
            </form>

            <div class="form-links">
              <button type="button" class="link as-link" (click)="restart()">Voltar</button>
            </div>
          }
        </div>
      </div>
    </section>
  `,
  styles: `
    .as-link {
      padding: 0;
      border: 0;
      background: none;
      font: inherit;
      cursor: pointer;
    }
  `,
})
export class LoginPage {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  /** ?voltar=/conta (vem do guard). Só caminhos internos são aceitos. */
  readonly voltar = input<string>();

  protected readonly form = inject(NonNullableFormBuilder).group({
    email: ['', [Validators.required, Validators.email]],
    password: ['', Validators.required],
  });
  protected readonly step = signal<'password' | 'code'>(this.auth.twoFactorPending() ? 'code' : 'password');
  protected readonly code = signal('');
  protected readonly busy = signal(false);
  protected readonly error = signal('');
  protected readonly info = signal('');
  protected readonly notVerified = signal(false);

  async submit(): Promise<void> {
    if (this.form.invalid) {
      this.error.set('Preencha e-mail e senha.');
      return;
    }
    await this.run(async () => {
      const { email, password } = this.form.getRawValue();
      const result = await this.auth.login(email, password);
      if (result === 'two-factor') {
        this.step.set('code');
        this.form.controls.password.reset();
        return;
      }
      await this.goBack();
    });
  }

  async submitCode(): Promise<void> {
    await this.run(async () => {
      await this.auth.verifyCode(this.code());
      await this.router.navigateByUrl(safeReturnUrl(this.voltar(), '/admin'));
    }).catch(() => undefined);
    if (['senha de novo', 'Entre com e-mail', 'configurado de novo'].some((t) => this.error().includes(t))) this.restart(this.error());
  }

  onCode(event: Event): void {
    const el = event.target as HTMLInputElement;
    el.value = el.value.replace(/\D/g, '').slice(0, 6);
    this.code.set(el.value);
  }

  async resend(): Promise<void> {
    await this.run(async () => this.info.set((await this.auth.resendVerification(this.form.getRawValue().email)).message));
  }

  restart(message = ''): void {
    this.step.set('password');
    this.code.set('');
    this.error.set(message);
    this.info.set('');
    this.auth.clear();
  }

  private async goBack(): Promise<void> {
    await this.router.navigateByUrl(safeReturnUrl(this.voltar(), '/conta'));
  }

  private async run(action: () => Promise<void>): Promise<void> {
    this.busy.set(true);
    this.error.set('');
    this.info.set('');
    this.notVerified.set(false);
    try {
      await action();
    } catch (e) {
      this.error.set(apiMessage(e));
      this.notVerified.set(apiCode(e) === 'EMAIL_NOT_VERIFIED');
    } finally {
      this.busy.set(false);
    }
  }
}
