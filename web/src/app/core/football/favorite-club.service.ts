import { computed, effect, inject, Injectable, signal, untracked } from '@angular/core';
import { AuthService } from '@core/auth/auth.service';

const STORAGE_KEY = 'arquibancada.clube-do-coracao.v1';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function readLocal(): string | null {
  try {
    const value = localStorage.getItem(STORAGE_KEY);
    return value && UUID.test(value) ? value : null;
  } catch {
    return null;
  }
}

/**
 * Clube do coração.
 * - Com login: fica salvo na conta (vale em qualquer aparelho).
 * - Sem login: fica neste navegador. Ao entrar, se a conta ainda não tem clube, leva o daqui.
 */
@Injectable({ providedIn: 'root' })
export class FavoriteClubService {
  private readonly auth = inject(AuthService);
  private readonly local = signal<string | null>(readLocal());
  private readonly saving = signal(false);

  readonly clubId = computed(() => (this.auth.user() ? this.auth.user()!.favoriteClubId : this.local()));

  constructor() {
    effect(() => {
      const user = this.auth.user();
      const local = this.local();
      if (user && !user.favoriteClubId && local && !untracked(this.saving)) {
        void this.save(local);
      }
    });
  }

  isFavorite(clubId: string | null | undefined): boolean {
    return !!clubId && this.clubId() === clubId;
  }

  /** Marca o clube; marcar de novo o mesmo desmarca. */
  async toggle(clubId: string): Promise<void> {
    await this.set(this.clubId() === clubId ? null : clubId);
  }

  async set(clubId: string | null): Promise<void> {
    this.local.set(clubId);
    try {
      if (clubId) localStorage.setItem(STORAGE_KEY, clubId);
      else localStorage.removeItem(STORAGE_KEY);
    } catch {
      /* navegação privada: vale só nesta aba */
    }
    if (this.auth.user()) await this.save(clubId);
  }

  private async save(clubId: string | null): Promise<void> {
    this.saving.set(true);
    try {
      await this.auth.setFavoriteClub(clubId);
    } finally {
      this.saving.set(false);
    }
  }
}
