import { DatePipe } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '@core/auth/auth.service';
import { toSignal } from '@angular/core/rxjs-interop';
import { FavoriteClubService } from '@core/football/favorite-club.service';
import { FootballApiService } from '@core/football/football-api.service';
import type { ClubBadge } from '@core/football/football.models';
import { apiMessage } from '@core/http/api-error';
import { ClubCrestComponent } from '@shared/club-crest.component';
import { catchError, of } from 'rxjs';

@Component({
  selector: 'app-account-page',
  imports: [ReactiveFormsModule, RouterLink, ClubCrestComponent, DatePipe],
  template: `
    <section class="page">
      <div class="container column">
        <header class="head">
          <p class="eyebrow">Minha conta</p>
          <h1 class="hello">Olá, {{ firstName() }}</h1>
          <nav class="shortcuts">
            <a class="btn btn-quiet" routerLink="/conta/pedidos">Meus pedidos</a>
            <a class="btn btn-quiet" routerLink="/loja">Ir para a loja</a>
          </nav>
        </header>

        @if (auth.user(); as u) {
          <section class="form-card data" aria-labelledby="dados">
            <h2 id="dados">Seus dados</h2>
            <dl>
              <div><dt>Nome</dt><dd>{{ u.name }}</dd></div>
              <div>
                <dt>E-mail</dt>
                <dd class="email">{{ u.email }} <span class="tag" [class.ok]="u.emailVerified">{{ u.emailVerified ? 'confirmado' : 'não confirmado' }}</span></dd>
              </div>
              <div>
                <dt>Time do coração</dt>
                <dd class="club">
                  @if (favoriteClub(); as club) {
                    <app-club-crest [club]="club" [size]="24" /> {{ club.name }}
                  } @else {
                    <span class="hint">Nenhum clube escolhido</span>
                  }
                </dd>
              </div>
              <div><dt>Conta criada em</dt><dd>{{ u.createdAt | date: "d 'de' MMMM 'de' y" }}</dd></div>
              @if (u.role === 'admin') {
                <div><dt>Tipo de conta</dt><dd>Administrador</dd></div>
              }
            </dl>
          </section>
        }

        <div class="stack">
          <div class="form-card form">
            <h2>Time do coração</h2>
            <div class="field">
              <label for="fav">Escolha o clube</label>
              <select id="fav" class="input" (change)="setFavorite($any($event.target).value)" [disabled]="!clubs().length">
                <option value="" [selected]="!favorites.clubId()">Nenhum</option>
                @for (c of clubs(); track c.id) {
                  <option [value]="c.id" [selected]="c.id === favorites.clubId()">{{ c.name }}</option>
                }
              </select>
            </div>
            @if (favMsg(); as m) {
              <p class="alert" [class.alert-ok]="m.ok" [class.alert-error]="!m.ok" role="status">{{ m.text }}</p>
            }
          </div>

          <form class="form-card form" [formGroup]="profile" (ngSubmit)="saveName()" novalidate>
            <h2>Editar nome</h2>
            <div class="field">
              <label for="name">Nome</label>
              <input id="name" class="input" formControlName="name" maxlength="60" autocomplete="name" />
            </div>
            @if (profileMsg(); as m) {
              <p class="alert" [class.alert-ok]="m.ok" [class.alert-error]="!m.ok" role="status">{{ m.text }}</p>
            }
            <button class="btn btn-primary" type="submit" [disabled]="busy()">Salvar</button>
          </form>

          <form class="form-card form" [formGroup]="password" (ngSubmit)="savePassword()" novalidate>
            <h2>Trocar senha</h2>
            <div class="field">
              <label for="current">Senha atual</label>
              <input id="current" class="input" type="password" formControlName="current" autocomplete="current-password" maxlength="128" />
            </div>
            <div class="field">
              <label for="next">Nova senha</label>
              <input id="next" class="input" type="password" formControlName="next" autocomplete="new-password" maxlength="128" />
              <span class="hint">Pelo menos 10 caracteres, com letras e números. As outras sessões serão encerradas.</span>
            </div>
            @if (passwordMsg(); as m) {
              <p class="alert" [class.alert-ok]="m.ok" [class.alert-error]="!m.ok" role="status">{{ m.text }}</p>
            }
            <button class="btn btn-primary" type="submit" [disabled]="busy()">Trocar senha</button>
          </form>
        </div>

        <button class="btn btn-danger logout" type="button" (click)="logout()">Sair da conta</button>
      </div>
    </section>
  `,
  styles: `
    .column { max-width: 680px; }
    .head { display: grid; gap: var(--space-2); }
    .eyebrow { margin: 0; }
    .hello { margin: 0; font-size: clamp(1.5rem, 3vw, 2rem); font-weight: 800; line-height: 1.15; overflow-wrap: anywhere; }
    .shortcuts { display: flex; flex-wrap: wrap; gap: var(--space-2); margin-top: var(--space-2); }
    .data { margin-top: var(--space-6); }
    dl { display: grid; gap: var(--space-4); margin: 0; }
    dt { font-size: 13px; font-weight: 600; color: var(--text-3); }
    dd { margin: 2px 0 0; font-size: 17px; font-weight: 600; overflow-wrap: anywhere; }
    .club { display: flex; align-items: center; gap: var(--space-2); }
    .tag { display: inline-block; margin-left: 6px; padding: 2px 8px; border-radius: 999px; background: var(--surface-3); color: var(--text-2); font-size: 12px; font-weight: 700; vertical-align: middle; }
    .tag.ok { background: var(--accent-soft); color: var(--text); }
    .stack { display: grid; gap: var(--space-5); margin-top: var(--space-5); }
    .form-card {
      width: auto;
      align-content: start;
    }
    .form-card .btn {
      justify-self: start;
    }
    h2 {
      margin: 0;
      font-size: 20px;
      font-weight: 700;
    }
    .logout {
      margin-top: var(--space-6);
    }
  `,
})
export class AccountPage {
  protected readonly auth = inject(AuthService);
  protected readonly favorites = inject(FavoriteClubService);
  protected readonly clubs = toSignal(inject(FootballApiService).clubs$.pipe(catchError(() => of([] as ClubBadge[]))), { initialValue: [] as ClubBadge[] });
  protected readonly firstName = computed(() => (this.auth.user()?.name ?? '').trim().split(/\s+/)[0] ?? '');
  protected readonly favoriteClub = computed(() => this.clubs().find((c) => c.id === this.favorites.clubId()) ?? null);
  protected readonly favMsg = signal<{ ok: boolean; text: string } | null>(null);

  protected async setFavorite(clubId: string): Promise<void> {
    this.favMsg.set(null);
    try {
      await this.favorites.set(clubId || null);
      this.favMsg.set({ ok: true, text: clubId ? 'Clube do coração salvo.' : 'Clube do coração removido.' });
    } catch (e) {
      this.favMsg.set({ ok: false, text: apiMessage(e) });
    }
  }
  private readonly router = inject(Router);
  private readonly fb = inject(NonNullableFormBuilder);

  protected readonly profile = this.fb.group({ name: [this.auth.user()?.name ?? '', [Validators.required, Validators.minLength(2)]] });
  protected readonly password = this.fb.group({ current: ['', Validators.required], next: ['', [Validators.required, Validators.minLength(10)]] });
  protected readonly busy = signal(false);
  protected readonly profileMsg = signal<{ ok: boolean; text: string } | null>(null);
  protected readonly passwordMsg = signal<{ ok: boolean; text: string } | null>(null);

  async saveName(): Promise<void> {
    await this.run(this.profileMsg, async () => {
      await this.auth.updateName(this.profile.getRawValue().name.trim());
      return 'Nome atualizado.';
    });
  }

  async savePassword(): Promise<void> {
    await this.run(this.passwordMsg, async () => {
      const { current, next } = this.password.getRawValue();
      const res = await this.auth.changePassword(current, next);
      this.password.reset();
      return res.message;
    });
  }

  async logout(): Promise<void> {
    await this.auth.logout();
    await this.router.navigateByUrl('/');
  }

  private async run(target: typeof this.profileMsg, action: () => Promise<string>): Promise<void> {
    this.busy.set(true);
    target.set(null);
    try {
      target.set({ ok: true, text: await action() });
    } catch (e) {
      target.set({ ok: false, text: apiMessage(e) });
    } finally {
      this.busy.set(false);
    }
  }
}
