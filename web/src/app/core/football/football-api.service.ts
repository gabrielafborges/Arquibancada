import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { environment } from '@env/environment';
import { shareReplay } from 'rxjs';
import type { ClubBadge, ClubPageData, FeedItem, HomeFeed, MatchDetail, MatchSummary, Season, StandingsResponse, Squad } from './football.models';

@Injectable({ providedIn: 'root' })
export class FootballApiService {
  private readonly http = inject(HttpClient);
  private readonly base = `${environment.apiUrl}/football`;

  /** Temporadas e clubes mudam pouco: uma busca por visita basta. */
  readonly seasons$ = this.http.get<Season[]>(`${this.base}/seasons`).pipe(shareReplay({ bufferSize: 1, refCount: false }));
  readonly clubs$ = this.http.get<ClubBadge[]>(`${this.base}/clubs`).pipe(shareReplay({ bufferSize: 1, refCount: false }));

  home() {
    return this.http.get<HomeFeed>(`${this.base}/home`);
  }

  market() {
    return this.http.get<FeedItem[]>(`${this.base}/market`);
  }

  seasonMatches(season: number) {
    return this.http.get<{ season: number; matches: MatchSummary[] }>(`${this.base}/matches`, { params: { season } });
  }

  match(id: string) {
    return this.http.get<MatchDetail>(`${this.base}/matches/${encodeURIComponent(id)}`);
  }

  club(slug: string) {
    return this.http.get<ClubPageData>(`${this.base}/clubs/${encodeURIComponent(slug)}`);
  }

  squad(slug: string) {
    return this.http.get<Squad>(`${this.base}/clubs/${encodeURIComponent(slug)}/squad`);
  }

  /** Foto do jogador (posição na lista do elenco), já reduzida pela API. `v` troca quando o elenco é relido. */
  squadPhotoUrl(slug: string, index: number, v: string): string {
    return `${this.base}/clubs/${encodeURIComponent(slug)}/squad/photos/${index}?v=${encodeURIComponent(v)}`;
  }

  standings(year: number) {
    return this.http.get<StandingsResponse>(`${this.base}/standings/${year}`);
  }
}
