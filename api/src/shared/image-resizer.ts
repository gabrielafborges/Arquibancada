import sharp from 'sharp';
import { TtlCache } from '../football/espn.js';

const HOUR = 60 * 60 * 1000;
/** Fotos baixadas e reduzidas ao mesmo tempo, no máximo (originais de até ~2,7 MB). */
const CONCURRENCY = 4;

/**
 * Baixa uma foto de outro site e devolve em WebP, com largura máxima fixa. Guarda o resultado por 12 h;
 * pedidos repetidos da mesma foto esperam o mesmo trabalho. Quem chama decide quais URLs são permitidas.
 */
export class ImageResizer {
  private readonly cache: TtlCache;
  private readonly inFlight = new Map<string, Promise<Buffer>>();
  private readonly waiting: (() => void)[] = [];
  private active = 0;

  constructor(
    private readonly getBytes: (url: string) => Promise<Buffer>,
    private readonly width: number,
    maxEntries: number,
    now: () => Date = () => new Date(),
  ) {
    this.cache = new TtlCache(() => now().getTime(), maxEntries);
  }

  get(url: string): Promise<Buffer> {
    const running = this.inFlight.get(url);
    if (running) return running;
    const job = this.cache
      .get(
        `img:${url}`,
        () =>
          this.limited(async () =>
            sharp(await this.getBytes(url), { limitInputPixels: 40_000_000, failOn: 'error' })
              .rotate()
              .resize({ width: this.width, withoutEnlargement: true })
              .webp({ quality: 78 })
              .toBuffer(),
          ),
        () => 12 * HOUR,
      )
      .finally(() => this.inFlight.delete(url));
    this.inFlight.set(url, job);
    return job;
  }

  private async limited<T>(task: () => Promise<T>): Promise<T> {
    if (this.active >= CONCURRENCY) await new Promise<void>((resolve) => this.waiting.push(resolve));
    this.active++;
    try {
      return await task();
    } finally {
      this.active--;
      this.waiting.shift()?.();
    }
  }
}
