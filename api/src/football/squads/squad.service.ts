import { HttpError, notFound } from '../../shared/http-error.js';
import { TtlCache } from '../espn.js';
import sharp from 'sharp';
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
/** Fotos baixadas e reduzidas ao mesmo tempo, no máximo (originais de até ~2,7 MB). */
const PHOTO_CONCURRENCY = 4;

/** Elenco atual de cada clube, lido do site oficial e guardado por 12 horas. */
export class SquadService {
  private readonly cache = new TtlCache(() => this.now().getTime());
  /** Fotos já reduzidas: 20 clubes × ~35 jogadores × ~25 KB cabem folgado na memória. */
  private readonly photos = new TtlCache(() => this.now().getTime(), 1200);
  private active = 0;
  private readonly inFlight = new Map<string, Promise<Buffer>>();
  private readonly waiting: (() => void)[] = [];

  constructor(
    private readonly sources: ReadonlyMap<string, SquadSource>,
    private readonly get: HttpGet = httpGet,
    private readonly now: () => Date = () => new Date(),
    private readonly getBytes: HttpBytes = httpGetBytes,
  ) {}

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
          for (const p of players) if (p.photo) void this.reduced(p.photo).catch(() => undefined);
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
      return await this.reduced(url);
    } catch (e) {
      console.warn(`Foto ${index} de ${slug} indisponível:`, e instanceof Error ? e.message : e);
      throw new HttpError(502, 'A foto não carregou agora.');
    }
  }

  /** Fila simples: no máximo PHOTO_CONCURRENCY tarefas ao mesmo tempo. */
  private async limited<T>(task: () => Promise<T>): Promise<T> {
    if (this.active >= PHOTO_CONCURRENCY) await new Promise<void>((resolve) => this.waiting.push(resolve));
    this.active++;
    try {
      return await task();
    } finally {
      this.active--;
      this.waiting.shift()?.();
    }
  }

  /** Baixa a foto original e reduz (guardado por 12 h; pedidos repetidos da mesma foto esperam o mesmo trabalho). */
  private reduced(url: string): Promise<Buffer> {
    const running = this.inFlight.get(url);
    if (running) return running;
    const job = this.photos
      .get(
        `photo:${url}`,
        () =>
          this.limited(async () =>
            sharp(await this.getBytes(url), { limitInputPixels: 40_000_000, failOn: 'error' })
              .rotate()
              .resize({ width: 480, withoutEnlargement: true })
              .webp({ quality: 78 })
              .toBuffer(),
          ),
        () => 12 * HOUR,
      )
      .finally(() => this.inFlight.delete(url));
    this.inFlight.set(url, job);
    return job;
  }
}
