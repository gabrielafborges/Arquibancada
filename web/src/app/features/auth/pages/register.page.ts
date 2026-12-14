import { Component, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { BrasileiraoShowcaseComponent } from '@features/auth/components/brasileirao-showcase.component';
import { AuthService } from '@core/auth/auth.service';
import { apiMessage } from '@core/http/api-error';

@Component({
  selector: 'app-register-page',
  imports: [ReactiveFormsModule, RouterLink, BrasileiraoShowcaseComponent],
  template: `
    <section class="form-page auth-split">
      <app-brasileirao-showcase class="auth-art" />
      <div class="auth-side">
        <div class="form-card">
          @if (!sent()) {
            <h1>Criar conta</h1>
            <p>Compre na loja, agende o tour pelos estádios e acompanhe tudo num lugar só.</p>

            <form class="form" [formGroup]="form" (ngSubmit)="submit()" novalidate>
              <div class="field">
                <label for="name">Nome</label>
                <input id="name" class="input" formControlName="name" autocomplete="name" maxlength="60" [attr.aria-invalid]="invalid('name')" />
                @if (invalid('name')) {
                  <span class="field-error">Use de 2 a 60 letras.</span>
                }
              </div>
              <div class="field">
                <label for="email">E-mail</label>
                <input id="email" class="input" type="email" formControlName="email" autocomplete="email" maxlength="254" [attr.aria-invalid]="invalid('email')" />
                @if (invalid('email')) {
                  <span class="field-error">Digite um e-mail válido.</span>
                }
              </div>
              <div class="field">
                <label for="password">Senha</label>
                <input id="password" class="input" type="password" formControlName="password" autocomplete="new-password" maxlength="128" [attr.aria-invalid]="invalid('password')" />
                <span class="hint">Pelo menos 10 caracteres, com letras e números.</span>
              </div>

              @if (error()) {
                <p class="alert alert-error" role="alert">{{ error() }}</p>
              }

              <button class="btn btn-primary btn-block" type="submit" [disabled]="busy()">
                {{ busy() ? 'Criando…' : 'Criar conta' }}
              </button>
            </form>

            <div class="form-links">
              <span>Já tem conta? <a routerLink="/entrar">Entrar</a></span>
            </div>
          } @else {
            <h1>Confira seu e-mail</h1>
            <p>{{ sent() }}</p>
            <p class="hint">Não chegou? Olhe a caixa de spam. O link vale por 24 horas.</p>
            <a class="btn btn-quiet" routerLink="/entrar">Ir para o login</a>
          }
        </div>
      </div>
    </section>
  `,
})
export class RegisterPage {
  private readonly auth = inject(AuthService);

  protected readonly form = inject(NonNullableFormBuilder).group({
    name: ['', [Validators.required, Validators.minLength(2), Validators.maxLength(60)]],
    email: ['', [Validators.required, Validators.email]],
    password: ['', [Validators.required, Validators.minLength(10)]],
  });
  protected readonly busy = signal(false);
  protected readonly error = signal('');
  protected readonly sent = signal('');

  protected invalid(name: 'name' | 'email' | 'password'): boolean {
    const c = this.form.controls[name];
    return c.invalid && c.touched;
  }

  async submit(): Promise<void> {
    this.form.markAllAsTouched();
    if (this.form.invalid) return;
    this.busy.set(true);
    this.error.set('');
    try {
      const { name, email, password } = this.form.getRawValue();
      this.sent.set((await this.auth.register(name.trim(), email.trim(), password)).message);
    } catch (e) {
      this.error.set(apiMessage(e));
    } finally {
      this.busy.set(false);
    }
  }
}
