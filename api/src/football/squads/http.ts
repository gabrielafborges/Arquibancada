import type { HttpBytes, HttpGet } from './types.js';

/** Navegador comum: alguns sites de clube recusam pedidos sem cara de navegador. */
const BROWSER_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';

export const httpGet: HttpGet = async (url, init) => {
  const res = await fetch(url, {
    headers: { 'User-Agent': BROWSER_UA, 'Accept-Language': 'pt-BR,pt;q=0.9', ...init?.headers },
    signal: AbortSignal.timeout(15_000),
    redirect: 'follow',
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} em ${url}`);
  return res.text();
};

/** Teto para uma foto original (o Flamengo publica PNGs de ~2,7 MB). */
const MAX_PHOTO_BYTES = 12 * 1024 * 1024;

export const httpGetBytes: HttpBytes = async (url) => {
  const res = await fetch(url, { headers: { 'User-Agent': BROWSER_UA }, signal: AbortSignal.timeout(20_000), redirect: 'follow' });
  if (!res.ok) throw new Error(`HTTP ${res.status} em ${url}`);
  const type = res.headers.get('content-type') ?? '';
  if (!type.startsWith('image/')) throw new Error(`não é imagem (${type})`);
  if (Number(res.headers.get('content-length') ?? 0) > MAX_PHOTO_BYTES) throw new Error('foto grande demais');
  const bytes = Buffer.from(await res.arrayBuffer());
  if (bytes.length > MAX_PHOTO_BYTES) throw new Error('foto grande demais');
  return bytes;
};
