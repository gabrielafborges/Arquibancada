import type { RawPlayer, SquadSource } from '../types.js';

/**
 * Corinthians: o site traz o elenco profissional masculino no HTML de /futebol/profissional/elenco.
 * Cada <h4 class="ct-title-block"> é uma posição (no plural, minúscula: "laterais") seguida de um
 * <ul class="ct-team"> com nome (<h2>) e foto de cada jogador. O site não mostra o número da camisa.
 */
const source: SquadSource = {
  slug: 'corinthians',
  page: 'https://www.corinthians.com.br/futebol/profissional/elenco',
  // As fotos ficam em static.corinthians.com.br.
  photoHosts: ['corinthians.com.br'],
  async load(get) {
    const html = await get(this.page);
    const players: RawPlayer[] = [];
    for (const block of html.split('class="ct-title-block').slice(1)) {
      const title = block.match(/^[^>]*>([^<]*)</)?.[1]?.trim() ?? '';
      // Singular com inicial maiúscula: "laterais" -> "Lateral", "meias" -> "Meia".
      const singular = title.replace(/is$/i, 'l').replace(/s$/i, '');
      const position = singular.charAt(0).toUpperCase() + singular.slice(1);
      // Só até o fim da lista desta posição.
      const list = block.slice(0, block.indexOf('</ul>') + 1 || undefined);
      for (const card of list.split('class="ct-team-player"').slice(1)) {
        const name = card.match(/<h2>([^<]*)<\/h2>/)?.[1];
        if (!name) continue;
        players.push({ name, position, photo: card.match(/<img[^>]*src="([^"]+)"/)?.[1] ?? null });
      }
    }
    return players;
  },
};

export default source;
