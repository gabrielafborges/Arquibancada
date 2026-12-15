import type { StoreSource } from './types.js';

/**
 * Junta a loja oficial do clube com outra loja (autorizada) que vende produtos dele: os produtos da
 * oficial vêm primeiro e a outra completa a vitrine (por exemplo, quando a oficial só tem fotos com modelo).
 * Basta uma das duas responder.
 */
export function combineStores(main: StoreSource, extra: StoreSource): StoreSource {
  const owner = (url: string) => ([main, extra].find((s) => s.hosts.some((h) => new URL(url).hostname.endsWith(h.split('/')[0]))) ?? main);
  return {
    slug: main.slug,
    store: main.store,
    hosts: [...main.hosts, ...extra.hosts],
    async load(get) {
      const [a, b] = await Promise.allSettled([main.load(get), extra.load(get)]);
      if (a.status === 'rejected' && b.status === 'rejected') throw a.reason;
      return [...(a.status === 'fulfilled' ? a.value : []), ...(b.status === 'fulfilled' ? b.value : [])];
    },
    gallery(product, get) {
      const source = owner(product.url);
      return source.gallery ? source.gallery(product, get) : Promise.resolve([]);
    },
  };
}
