import { Component, computed, HostListener, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { AuthService } from '@core/auth/auth.service';
import { FavoriteClubService } from '@core/football/favorite-club.service';
import { FootballApiService } from '@core/football/football-api.service';
import type { ClubBadge } from '@core/football/football.models';
import { CartService } from '@core/store/cart.service';
import { ClubCrestComponent } from '@shared/club-crest.component';
import { catchError, map, of, switchMap } from 'rxjs';

/**
 * Cabeçalho: faixa com os escudos da edição atual (no computador) e a barra principal.
 * Barra sólida, sem vidro nem sombra; a página ativa ganha um traço amarelo embaixo.
 */
@Component({
  selector: 'app-site-header',
  imports: [RouterLink, RouterLinkActive, ClubCrestComponent],
  template: `
    <header class="header">
      @if (strip().length) {
        <nav class="strip" aria-label="Clubes da Série A">
          <div class="strip-inner">
            <span class="strip-label">Série A {{ stripYear() }}</span>
            <ul>
              @for (club of strip(); track club.id) {
                <li>
                  <a [routerLink]="['/clubes', club.slug]" [title]="club.name" [attr.aria-label]="club.name">
                    <app-club-crest [club]="club" [size]="22" />
                  </a>
                </li>
              }
            </ul>
          </div>
        </nav>
      }
      <div class="bar">
        <div class="inner">
          <a class="brand" routerLink="/" aria-label="Arquibancada, página inicial">
            <img src="favicon.svg" alt="" width="28" height="28" />
            <span>Arquibancada</span>
          </a>

          <nav class="nav" id="menu-principal" aria-label="Principal" [class.open]="menuOpen()">
            @for (link of links; track link.path) {
              <a (click)="menuOpen.set(false)" [routerLink]="link.path" routerLinkActive="active" [routerLinkActiveOptions]="{ exact: link.path === '/' }">{{ link.label }}</a>
            }
          </nav>

          <div class="account">
            @if (favoriteClub(); as club) {
              <a class="icon-btn fav" [routerLink]="['/clubes', club.slug]" [attr.aria-label]="'Seu clube: ' + club.name" [title]="club.name">
                <app-club-crest [club]="club" [size]="28" />
              </a>
            }
            <a class="icon-btn cart" routerLink="/carrinho" [attr.aria-label]="'Carrinho com ' + cart.count() + ' itens'" title="Carrinho">
              <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path d="M3 4h2l2.4 11.2a2 2 0 0 0 2 1.6h7.7a2 2 0 0 0 2-1.5L21 8H6.2" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/><circle cx="10" cy="20.5" r="1.3" fill="currentColor"/><circle cx="17" cy="20.5" r="1.3" fill="currentColor"/></svg>
              @if (cart.count()) {
                <b>{{ cart.count() }}</b>
              }
            </a>
            @if (auth.isAdmin()) {
              <a class="text-link admin" routerLink="/admin">Painel</a>
            }
            <a
              class="icon-btn user"
              [class.on]="!!auth.user()"
              [routerLink]="auth.user() ? '/conta' : '/entrar'"
              [attr.aria-label]="auth.user() ? 'Minha conta (' + auth.user()!.name + ')' : 'Entrar ou criar conta'"
              [title]="auth.user() ? auth.user()!.name : 'Entrar ou criar conta'"
            >
              <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><circle cx="12" cy="8.2" r="4" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M4.5 20.5c1.3-3.9 4.2-5.8 7.5-5.8s6.2 1.9 7.5 5.8" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>
              @if (auth.user()) {
                <span class="dot" aria-hidden="true"></span>
              }
            </a>
            <button class="icon-btn menu" type="button" aria-controls="menu-principal" [attr.aria-expanded]="menuOpen()" (click)="menuOpen.set(!menuOpen())">
              <span class="sr-only">{{ menuOpen() ? 'Fechar menu' : 'Abrir menu' }}</span>
              <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path [attr.d]="menuOpen() ? 'M6 6l12 12M18 6L6 18' : 'M4 7h16M4 12h16M4 17h16'" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>
            </button>
          </div>
        </div>
      </div>
    </header>
  `,
  styles: `
    .header { --edge: clamp(16px, 2.5vw, 40px); position: fixed; inset: 0 0 auto; z-index: 50; }

    /* Faixa de escudos */
    .strip { background: var(--bg); border-bottom: 1px solid var(--line); }
    /* Faixa e barra ocupam a largura toda: marca colada no início, conta colada no fim */
    .strip-inner { display: flex; align-items: center; gap: var(--space-4); height: 36px; padding-inline: var(--edge); }
    .strip-label { flex-shrink: 0; font-size: 12px; font-weight: 600; color: var(--text-3); }
    .strip ul { display: flex; flex: 1; justify-content: space-between; gap: 2px; margin: 0; padding: 0; list-style: none; overflow: hidden; }
    .strip a { display: grid; place-items: center; height: 32px; padding: 0 4px; border-radius: var(--radius-sm); opacity: 0.8; transition: opacity var(--dur-hover) ease, background-color var(--dur-hover) ease; }

    /* Barra principal */
    .bar { background: var(--bg); border-bottom: 1px solid var(--line); }
    .inner { display: grid; grid-template-columns: 1fr auto 1fr; align-items: center; gap: var(--space-6); height: 72px; padding-inline: var(--edge); }
    .brand { justify-self: start; display: flex; align-items: center; gap: var(--space-3); font-family: var(--font-display); font-weight: var(--display-weight); font-stretch: var(--display-stretch); font-size: 20px; letter-spacing: -0.01em; text-transform: uppercase; text-decoration: none; }
    .brand img { width: 34px; height: 34px; }

    /* Navegação em pílulas: a página atual vira uma pílula cheia de tinta */
    .nav { display: flex; align-items: center; justify-content: center; gap: var(--space-1); padding: 4px; border: 1px solid var(--line); border-radius: var(--radius-pill); }
    .nav a { display: flex; align-items: center; min-height: 40px; padding: 0 var(--space-4); border-radius: var(--radius-pill); font-size: 15px; font-weight: 600; color: var(--text-2); text-decoration: none; transition: color var(--dur-hover) ease, background-color var(--dur-hover) ease; }
    .nav a.active { background: var(--text); color: var(--bg); }

    .account { justify-self: end; display: flex; align-items: center; gap: var(--space-2); }
    .icon-btn { position: relative; display: grid; place-items: center; min-width: 44px; height: 44px; padding: 0 8px; border: 0; border-radius: var(--radius-sm); background: transparent; color: var(--text); cursor: pointer; text-decoration: none; }
    .icon-btn.menu { display: none; }
    .cart b { position: absolute; top: 2px; right: 0; display: grid; place-items: center; min-width: 18px; height: 18px; padding: 0 4px; border-radius: 9px; background: var(--accent); color: var(--on-accent); font-size: 11px; font-weight: 800; }
    .text-link { padding: 8px 10px; font-size: 15px; font-weight: 600; color: var(--text); text-decoration: none; }
    .user { border: 1px solid var(--line-strong); border-radius: 50%; padding: 0; }
    .user.on { border-color: var(--text); }
    .dot { position: absolute; right: 2px; bottom: 2px; width: 10px; height: 10px; border: 2px solid var(--bg); border-radius: 50%; background: var(--win); }

    @media (hover: hover) and (pointer: fine) {
      .strip a:hover { opacity: 1; background: var(--surface); }
      .nav a:not(.active):hover { color: var(--text); background: var(--surface); }
      .icon-btn:hover, .text-link:hover { background: var(--surface); }
      .user:hover { border-color: var(--text-3); }
      .user.on:hover { border-color: var(--text-2); }
    }

    @media (max-width: 1100px) {
      .strip { display: none; }
    }

    @media (max-width: 900px) {
      .inner { grid-template-columns: 1fr auto; height: 64px; }
      .icon-btn.menu { display: grid; }
      .nav {
        position: absolute;
        top: 100%;
        left: 0;
        right: 0;
        display: none;
        flex-direction: column;
        gap: 0;
        padding: var(--space-2) var(--space-4) var(--space-4);
        border: 0;
        border-bottom: 1px solid var(--line);
        border-radius: 0;
        background: var(--bg);
      }
      .nav.open { display: flex; }
      .nav a { min-height: 48px; font-size: 17px; }
      .bar { position: relative; }
    }

    @media (max-width: 560px) {
      .inner { gap: var(--space-3); }
      .brand span, .admin { display: none; }
    }
  `,
})
export class SiteHeaderComponent {
  protected readonly auth = inject(AuthService);
  protected readonly cart = inject(CartService);
  private readonly football = inject(FootballApiService);
  private readonly favorites = inject(FavoriteClubService);
  protected readonly menuOpen = signal(false);

  /** Clubes da temporada mais recente, em ordem alfabética, para a faixa de escudos. */
  private readonly current = toSignal(
    this.football.seasons$.pipe(
      switchMap((seasons) => (seasons[0] ? this.football.standings(seasons[0].year) : of(null))),
      map((res) => (res ? { year: res.season.year, clubs: res.rows.map((r) => r.club).sort((a, b) => a.shortName.localeCompare(b.shortName, 'pt-BR')) } : null)),
      catchError(() => of(null)),
    ),
    { initialValue: null },
  );
  protected readonly strip = computed<ClubBadge[]>(() => this.current()?.clubs ?? []);
  protected readonly stripYear = computed(() => this.current()?.year ?? '');

  private readonly allClubs = toSignal(this.football.clubs$.pipe(catchError(() => of([] as ClubBadge[]))), { initialValue: [] as ClubBadge[] });
  protected readonly favoriteClub = computed(() => this.allClubs().find((c) => c.id === this.favorites.clubId()) ?? null);

  protected readonly links = [
    { path: '/', label: 'Início' },
    { path: '/tabela', label: 'Tabela' },
    { path: '/jogos', label: 'Jogos' },
    { path: '/loja', label: 'Loja' },
    { path: '/contato', label: 'Contato' },
  ];

  @HostListener('document:keydown.escape')
  protected closeMenu(): void {
    this.menuOpen.set(false);
  }
}
