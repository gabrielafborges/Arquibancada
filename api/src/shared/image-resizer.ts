import sharp from 'sharp';
import { TtlCache } from '../football/espn.js';

const HOUR = 60 * 60 * 1000;
/** Fotos baixadas e reduzidas ao mesmo tempo, no máximo (originais de até ~2,7 MB). */
const CONCURRENCY = 4;

/**
 * - 'width': só reduz até a largura dada.
 * - 'square': corta a borda de fundo e centraliza o objeto num quadrado do tamanho dado, sempre com a
 *   mesma margem, preenchendo com a cor do fundo da própria foto. Fotos de lojas diferentes ficam com o
 *   mesmo enquadramento (produtos).
 */
export type ResizeMode = 'width' | 'square';

/** Margem em volta do objeto no modo 'square' (fração do lado). */
const SQUARE_MARGIN = 0.07;

/**
 * Baixa uma foto de outro site e devolve em WebP, com tamanho fixo. Guarda o resultado por 12 h;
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
    private readonly mode: ResizeMode = 'width',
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
          this.limited(async () => {
            const bytes = await this.getBytes(url);
            return this.mode === 'square'
              ? square(bytes, this.width)
              : sharp(bytes, { limitInputPixels: 40_000_000, failOn: 'error' })
                  .rotate()
                  .resize({ width: this.width, withoutEnlargement: true })
                  .webp({ quality: 78 })
                  .toBuffer();
          }),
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

/** Lado máximo da foto enquanto o fundo é trocado por branco. */
const WORK_SIDE = 1000;
/** Diferença máxima (por canal) para um pixel contar como fundo. */
const BG_TOLERANCE = 36;

/**
 * Recorta o objeto e o centraliza num quadrado branco. O fundo de estúdio (branco, cinza, com moldura ou
 * vinheta) é pintado de branco a partir das bordas, como o balde de tinta de um editor de imagem: o que
 * está dentro da peça não encosta na borda e fica como está.
 */
async function square(bytes: Buffer, side: number): Promise<Buffer> {
  const { data, info } = await sharp(bytes, { limitInputPixels: 40_000_000, failOn: 'error' })
    .rotate()
    .flatten({ background: '#ffffff' })
    .resize(WORK_SIDE, WORK_SIDE, { fit: 'inside', withoutEnlargement: true })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  whitenBackground(data, info.width, info.height);
  const white = { r: 255, g: 255, b: 255 };
  const png = await sharp(data, { raw: { width: info.width, height: info.height, channels: 3 } }).png().toBuffer();
  let object = png;
  try {
    object = await sharp(png).trim({ background: white, threshold: 10 }).png().toBuffer();
  } catch {
    // imagem toda branca: usa como está
  }
  const margin = Math.round(side * SQUARE_MARGIN);
  return sharp(object)
    .resize(side - 2 * margin, side - 2 * margin, { fit: 'contain', background: white })
    .extend({ top: margin, bottom: margin, left: margin, right: margin, background: white })
    .webp({ quality: 80 })
    .toBuffer();
}

/**
 * Pinta de branco o fundo ligado às bordas. Duas camadas: a primeira pega a moldura (ou o fundo inteiro);
 * se dentro dela houver outro fundo liso (foto cinza com quadro branco em volta), a segunda pega esse.
 */
export function whitenBackground(px: Buffer, w: number, h: number): void {
  const done = new Uint8Array(w * h);
  const ring = (x0: number, y0: number, x1: number, y1: number) => {
    const out: number[] = [];
    for (let x = x0; x <= x1; x++) out.push(y0 * w + x, y1 * w + x);
    for (let y = y0 + 1; y < y1; y++) out.push(y * w + x0, y * w + x1);
    return out;
  };
  let seeds = ring(0, 0, w - 1, h - 1);
  for (let layer = 0; layer < 2 && seeds.length; layer++) {
    const bg = medianColor(px, seeds);
    // A camada só vale se for mesmo um fundo: a maior parte das sementes tem a cor dele.
    const start = seeds.filter((p) => near(px, p, bg));
    if (start.length < seeds.length * 0.6) break;
    const stack = [...start];
    for (const p of start) done[p] = 1;
    while (stack.length) {
      const p = stack.pop()!;
      px[p * 3] = px[p * 3 + 1] = px[p * 3 + 2] = 255;
      const x = p % w;
      for (const q of [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, p - w, p + w]) {
        if (q < 0 || q >= w * h || done[q] || !near(px, q, bg)) continue;
        done[q] = 1;
        stack.push(q);
      }
    }
    // Segunda camada só se o que sobrou for um retângulo inteiro (foto dentro de uma moldura): a borda
    // do retângulo em volta do que sobrou quase não tem fundo já pintado. Em volta de uma peça, tem muito.
    let [x0, y0, x1, y1] = [w, h, -1, -1];
    for (let p = 0; p < w * h; p++)
      if (!done[p]) {
        const x = p % w;
        const y = (p - x) / w;
        [x0, y0, x1, y1] = [Math.min(x0, x), Math.min(y0, y), Math.max(x1, x), Math.max(y1, y)];
      }
    if (x1 - x0 < 8 || y1 - y0 < 8) break;
    const inner = ring(x0, y0, x1, y1);
    if (inner.filter((p) => done[p]).length > inner.length * 0.05) break;
    seeds = inner;
  }
}

function near(px: Buffer, p: number, c: [number, number, number]): boolean {
  return Math.abs(px[p * 3] - c[0]) <= BG_TOLERANCE && Math.abs(px[p * 3 + 1] - c[1]) <= BG_TOLERANCE && Math.abs(px[p * 3 + 2] - c[2]) <= BG_TOLERANCE;
}

function medianColor(px: Buffer, at: number[]): [number, number, number] {
  const ch = (c: number) => at.map((p) => px[p * 3 + c]).sort((a, b) => a - b)[at.length >> 1];
  return [ch(0), ch(1), ch(2)];
}
