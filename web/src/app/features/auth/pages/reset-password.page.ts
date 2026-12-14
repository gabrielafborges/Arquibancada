import { Component, inject, input, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { AuthService } from '@core/auth/auth.service';
import { apiMessage } from '@core/http/api-error';

@Component({
  selector: 'app-reset-password-page',
  imports: [ReactiveFormsModule, RouterLink],
  template: `
    <section class="form-page">
      <div class="form-card">
        <h1>Nova senha</h1>
        @if (done()) {
          <p class="alert alert-ok" role="status">{{ done() }}</p>
          <a class="btn btn-primary" routerLink="/entrar">Entrar</a>
        } @else if (!token()) {
          <p class="alert alert-error" role="alert">O link está incompleto. Abra de novo o link do e-mail.</p>
        } @else {
          <p>Ao trocar a senha, todas as sessões abertas são encerradas.</p>
          <form class="form" [formGroup]="form" (ngSubmit)="submit()" novalidate>
            <div class="field">
              <label for="password">Nova senha</label>
              <input id="password" class="input" type="password" formControlName="password" autocomplete="new-password" maxlength="128" />
              <span class="hint">Pelo menos 10 caracteres, com letras e números.</span>
            </div>
            <div class="field">
              <label for="confirm">Repita a senha</label>
              <input id="confirm" class="input" type="password" formControlName="confirm" autocomplete="new-password" maxlength="128" />
            </div>
            @if (error()) {
              <p class="alert alert-error" role="alert">{{ error() }}</p>
            }
            <button class="btn btn-primary btn-block" type="submit" [disabled]="busy()">
              {{ busy() ? 'Salvando…' : 'Salvar nova senha' }}
            </button>
          </form>
        }
      </div>
    </section>
  `,
})
export class ResetPasswordPage {
  private readonly auth = inject(AuthService);
  readonly token = input<string>();

  protected readonly form = inject(NonNullableFormBuilder).group({
    password: ['', [Validators.required, Validators.minLength(10)]],
    confirm: ['', Validators.required],
  });
  protected readonly busy = signal(false);
  protected readonly error = signal('');
  protected readonly done = signal('');

  async submit(): Promise<void> {
    const { password, confirm } = this.form.getRawValue();
    if (password !== confirm) {
      this.error.set('As senhas não são iguais.');
      return;
    }
    this.busy.set(true);
    this.error.set('');
    try {
      this.done.set((await this.auth.resetPassword(this.token()!, password)).message);
      this.auth.clear();
    } catch (e) {
      this.error.set(apiMessage(e));
    } finally {
      this.busy.set(false);
    }
  }
}
