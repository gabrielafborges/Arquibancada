import type { RawPlayer, SquadSource } from '../types.js';

/**
 * Mirassol FC: o site é uma loja Shopify e o elenco é um "blog" (/blogs/elenco), cada atleta um post.
 * A listagem já vem no HTML como <li class="card-elenco"> com foto, número, nome e posição.
 * O elenco feminino fica em outro blog (/blogs/elenco-feminino); o técnico aparece no fim com posição "Técnico".
 */
const page = 'https://mirassolfc.com.br/blogs/elenco';

const text = (html = '') => html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();

const source: SquadSource = {
  slug: 'mirassol',
  page,
  photoHosts: ['mirassolfc.com.br'],
  async load(get) {
    const html = await get(page);
    const players: RawPlayer[] = [];
    for (const [, card] of html.matchAll(/<li class="card-elenco">([\s\S]*?)<\/li>/g)) {
      const position = text(card.match(/class="posicao">([\s\S]*?)<\/p>/)?.[1]);
      // Comissão técnica (técnico, auxiliar, preparador) não entra.
      if (/t[eé]cnic|auxiliar|preparador|treinador/i.test(position)) continue;
      const src = card.match(/<img[^>]*\ssrc="([^"]+)"/)?.[1];
      players.push({
        name: text(card.match(/<h2[^>]*>([\s\S]*?)<\/h2>/)?.[1]),
        number: text(card.match(/class="numero">([\s\S]*?)<\/span>/)?.[1]) || null,
        position,
        // As fotos vêm sem protocolo ("//mirassolfc.com.br/cdn/shop/...").
        photo: src ? new URL(src.replace(/&amp;/g, '&'), page).href : null,
      });
    }
    return players;
  },
};

export default source;
