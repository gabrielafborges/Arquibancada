import { Component, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { AuthService } from '@core/auth/auth.service';
import { apiMessage } from '@core/http/api-error';

@Component({
  selector: 'app-forgot-password-page',
  imports: [ReactiveFormsModule, RouterLink],
  template: `
    <section class="form-page">
      <div class="form-card">
        <h1>Esqueci a senha</h1>
        <p>Digite seu e-mail e enviaremos um link para criar uma nova senha.</p>
        @if (done()) {
          <p class="alert alert-ok" role="status">{{ done() }}</p>
        } @else {
          <form class="form" [formGroup]="form" (ngSubmit)="submit()" novalidate>
            <div class="field">
              <label for="email">E-mail</label>
              <input id="email" class="input" type="email" formControlName="email" autocomplete="email" maxlength="254" />
            </div>
            @if (error()) {
              <p class="alert alert-error" role="alert">{{ error() }}</p>
            }
            <button class="btn btn-primary btn-block" type="submit" [disabled]="busy() || form.invalid">
              {{ busy() ? 'Enviando…' : 'Enviar link' }}
            </button>
          </form>
        }
        <div class="form-links"><a routerLink="/entrar">Voltar para o login</a></div>
      </div>
    </section>
  `,
})
export class ForgotPasswordPage {
  private readonly auth = inject(AuthService);
  protected readonly form = inject(NonNullableFormBuilder).group({ email: ['', [Validators.required, Validators.email]] });
  protected readonly busy = signal(false);
  protected readonly error = signal('');
  protected readonly done = signal('');

  async submit(): Promise<void> {
    this.busy.set(true);
    this.error.set('');
    try {
      this.done.set((await this.auth.forgotPassword(this.form.getRawValue().email.trim())).message);
    } catch (e) {
      this.error.set(apiMessage(e));
    } finally {
      this.busy.set(false);
    }
  }
}
