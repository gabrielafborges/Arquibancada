import { Component, inject, input, signal, type OnInit } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthService } from '@core/auth/auth.service';
import { apiMessage } from '@core/http/api-error';

@Component({
  selector: 'app-verify-email-page',
  imports: [RouterLink],
  template: `
    <section class="form-page">
      <div class="form-card">
        @switch (status()) {
          @case ('loading') {
            <h1>Confirmando…</h1>
            <p>Só um instante.</p>
          }
          @case ('ok') {
            <h1>Tudo certo!</h1>
            <p>{{ message() }}</p>
            <a class="btn btn-primary" routerLink="/entrar">Entrar</a>
          }
          @default {
            <h1>Link inválido</h1>
            <p>{{ message() }}</p>
            <a class="btn btn-quiet" routerLink="/entrar">Ir para o login</a>
          }
        }
      </div>
    </section>
  `,
})
export class VerifyEmailPage implements OnInit {
  private readonly auth = inject(AuthService);
  readonly token = input<string>();

  protected readonly status = signal<'loading' | 'ok' | 'error'>('loading');
  protected readonly message = signal('');

  async ngOnInit(): Promise<void> {
    const token = this.token();
    if (!token) {
      this.status.set('error');
      this.message.set('O link está incompleto. Abra de novo o link do e-mail.');
      return;
    }
    try {
      this.message.set((await this.auth.verifyEmail(token)).message);
      this.status.set('ok');
    } catch (e) {
      this.message.set(apiMessage(e));
      this.status.set('error');
    }
  }
}
