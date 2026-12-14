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
  imports: [ReactiveFormsModule, RouterLink, ClubCrestComponent],
  template: `
    <section class="page">
      <div class="container">
        <p class="eyebrow">Minha conta</p>
        <h1 class="display">Olá, {{ firstName() }}</h1>
        <nav class="shortcuts">
          <a class="btn btn-quiet" routerLink="/conta/pedidos">Meus pedidos</a>
          <a class="btn btn-quiet" routerLink="/loja">Ir para a loja</a>
        </nav>

        <div class="grid">
          <div class="form-card form">
            <h2>Clube do coração</h2>
            <div class="fav-preview">
              @if (favoriteClub(); as club) {
                <app-club-crest [club]="club" [size]="40" />
                <strong>{{ club.name }}</strong>
              } @else {
                <span class="hint">Nenhum clube escolhido.</span>
              }
            </div>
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
            <h2>Perfil</h2>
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
    .shortcuts { display: flex; flex-wrap: wrap; gap: var(--space-2); }
    .fav-preview { display: flex; align-items: center; gap: var(--space-3); min-height: 44px; }
    .fav-preview strong { font-size: 18px; }
    .grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(300px, 1fr));
      gap: var(--space-5);
      margin-top: var(--space-6);
    }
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
