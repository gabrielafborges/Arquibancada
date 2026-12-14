import { HttpError, notFound } from '../../shared/http-error.js';
import { TtlCache } from '../espn.js';
import { ImageResizer } from '../../shared/image-resizer.js';
import { httpGet, httpGetBytes } from './http.js';
import { sanitizeSquad, type SquadPlayer } from './sanitize.js';
import type { HttpBytes, HttpGet, SquadSource } from './types.js';

export interface SquadResponse {
  /** Página de elenco no site oficial (crédito). */
  page: string;
  updatedAt: string;
  players: SquadPlayer[];
}

const HOUR = 60 * 60 * 1000;
/** Menos que isso não é um elenco: o site provavelmente mudou e o leitor pegou só um pedaço. */
const MIN_PLAYERS = 15;

/** Elenco atual de cada clube, lido do site oficial e guardado por 12 horas. */
export class SquadService {
  private readonly cache = new TtlCache(() => this.now().getTime());
  /** Fotos já reduzidas: 20 clubes × ~35 jogadores × ~25 KB cabem folgado na memória. */
  private readonly photos: ImageResizer;

  constructor(
    private readonly sources: ReadonlyMap<string, SquadSource>,
    private readonly get: HttpGet = httpGet,
    private readonly now: () => Date = () => new Date(),
    getBytes: HttpBytes = httpGetBytes,
  ) {
    this.photos = new ImageResizer(getBytes, 480, 1200, now);
  }

  has(slug: string): boolean {
    return this.sources.has(slug);
  }

  async squad(slug: string): Promise<SquadResponse> {
    const source = this.sources.get(slug);
    if (!source) throw notFound('Elenco');
    try {
      // Se o site falhar depois, o cache devolve a última cópia boa.
      return await this.cache.get(
        `squad:${slug}`,
        async () => {
          const players = sanitizeSquad(await source.load(this.get), source);
          if (players.length < MIN_PLAYERS) throw new Error(`elenco incompleto (${players.length})`);
          // Já começa a reduzir as fotos: quando o navegador pedir, a maioria estará pronta.
          for (const p of players) if (p.photo) void this.photos.get(p.photo).catch(() => undefined);
          return { page: source.page, updatedAt: this.now().toISOString(), players };
        },
        () => 12 * HOUR,
      );
    } catch (e) {
      console.warn(`Elenco de ${slug} indisponível:`, e instanceof Error ? e.message : e);
      throw new HttpError(502, 'O site do clube não respondeu agora.');
    }
  }

  /**
   * Foto do jogador n do elenco, reduzida para 480 px de largura em WebP. Só serve fotos que estão
   * na lista do próprio clube (já conferidas pelo sanitize): ninguém consegue pedir uma URL qualquer.
   */
  async photo(slug: string, index: number): Promise<Buffer> {
    const { players } = await this.squad(slug);
    const url = players[index]?.photo;
    if (!url) throw notFound('Foto');
    try {
      return await this.photos.get(url);
    } catch (e) {
      console.warn(`Foto ${index} de ${slug} indisponível:`, e instanceof Error ? e.message : e);
      throw new HttpError(502, 'A foto não carregou agora.');
    }
  }
}
