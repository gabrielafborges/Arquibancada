import type { HttpGet } from './types.js';

/**
 * Fotos de um produto numa loja Nuvemshop, na ordem da galeria da página do produto. Cada foto fica num
 * bloco "js-product-slide"; as fotos dos produtos relacionados, mais abaixo, ficam de fora.
 */
export async function nuvemshopGallery(productUrl: string, get: HttpGet): Promise<string[]> {
  const html = await get(productUrl);
  const urls: string[] = [];
  for (const m of html.matchAll(/class="[^"]*js-product-slide[^"]*"[\s\S]{0,3000}?\/\/(acdn-us\.mitiendanube\.com\/stores\/[^"'\s,]+?)-\d+-\d+\.(webp|jpe?g|png)/g)) {
    const url = `https://${m[1]}-1024-1024.${m[2]}`;
    if (!urls.includes(url)) urls.push(url);
  }
  return urls;
}
