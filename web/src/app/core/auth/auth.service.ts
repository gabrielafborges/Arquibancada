import { HttpClient } from '@angular/common/http';
import { computed, inject, Injectable, signal } from '@angular/core';
import { environment } from '@env/environment';
import { firstValueFrom } from 'rxjs';
import type { LoginResponse, MeResponse, MessageResponse, User } from './auth.models';

/**
 * Estado da sessão no navegador. O token fica num cookie HttpOnly que este código
 * NUNCA enxerga: aqui só guardamos quem é o usuário, para desenhar a tela.
 * Quem decide o que cada um pode fazer é sempre a API.
 */
@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly base = `${environment.apiUrl}/auth`;

  private readonly state = signal<{ user: User | null; twoFactorPending: boolean; loaded: boolean }>({
    user: null,
    twoFactorPending: false,
    loaded: false,
  });

  readonly user = computed(() => this.state().user);
  readonly loaded = computed(() => this.state().loaded);
  readonly isLoggedIn = computed(() => this.state().user !== null);
  readonly isAdmin = computed(() => this.state().user?.role === 'admin');
  readonly twoFactorPending = computed(() => this.state().twoFactorPending);

  private pending?: Promise<void>;

  /** Pergunta à API quem está logado. Também faz a API entregar o cookie XSRF-TOKEN. */
  refresh(): Promise<void> {
    this.pending ??= firstValueFrom(this.http.get<MeResponse>(`${this.base}/me`))
      .then((me) => this.state.set({ user: me.user, twoFactorPending: !!me.twoFactorPending, loaded: true }))
      .catch(() => this.state.set({ user: null, twoFactorPending: false, loaded: true }))
      .finally(() => (this.pending = undefined));
    return this.pending;
  }

  /** Para os guards: espera a primeira resposta de /me antes de decidir. */
  async ready(): Promise<void> {
    if (!this.state().loaded) await this.refresh();
  }

  async login(email: string, password: string): Promise<'ok' | 'two-factor'> {
    const res = await firstValueFrom(this.http.post<LoginResponse>(`${this.base}/login`, { email, password }));
    if ('twoFactorRequired' in res) {
      this.state.set({ user: null, twoFactorPending: true, loaded: true });
      return 'two-factor';
    }
    this.state.set({ user: res.user, twoFactorPending: false, loaded: true });
    return 'ok';
  }

  async verifyCode(code: string): Promise<void> {
    const res = await firstValueFrom(this.http.post<{ user: User }>(`${this.base}/2fa`, { code }));
    this.state.set({ user: res.user, twoFactorPending: false, loaded: true });
  }

  register(name: string, email: string, password: string) {
    return firstValueFrom(this.http.post<MessageResponse>(`${this.base}/register`, { name, email, password }));
  }

  verifyEmail(token: string) {
    return firstValueFrom(this.http.post<MessageResponse>(`${this.base}/verify-email`, { token }));
  }

  resendVerification(email: string) {
    return firstValueFrom(this.http.post<MessageResponse>(`${this.base}/resend-verification`, { email }));
  }

  forgotPassword(email: string) {
    return firstValueFrom(this.http.post<MessageResponse>(`${this.base}/forgot-password`, { email }));
  }

  resetPassword(token: string, password: string) {
    return firstValueFrom(this.http.post<MessageResponse>(`${this.base}/reset-password`, { token, password }));
  }

  async updateName(name: string): Promise<void> {
    const res = await firstValueFrom(this.http.patch<{ user: User }>(`${this.base}/me`, { name }));
    this.state.update((s) => ({ ...s, user: res.user }));
  }

  async setFavoriteClub(clubId: string | null): Promise<void> {
    const res = await firstValueFrom(this.http.patch<{ user: User }>(`${this.base}/me/favorite-club`, { clubId }));
    this.state.update((s) => ({ ...s, user: res.user }));
  }

  changePassword(currentPassword: string, newPassword: string) {
    return firstValueFrom(this.http.post<MessageResponse>(`${this.base}/me/password`, { currentPassword, newPassword }));
  }

  async logout(): Promise<void> {
    try {
      await firstValueFrom(this.http.post(`${this.base}/logout`, {}));
    } finally {
      this.state.set({ user: null, twoFactorPending: false, loaded: true });
    }
  }

  /** Chamado quando a API responde 401 (sessão vencida ou encerrada em outro lugar). */
  clear(): void {
    this.state.set({ user: null, twoFactorPending: false, loaded: true });
  }
}
