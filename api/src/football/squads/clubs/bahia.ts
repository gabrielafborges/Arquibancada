import type { RawPlayer, SquadSource } from '../types.js';

/**
 * EC Bahia: o site (WordPress) traz o elenco masculino no HTML de /elenco/masculino/.
 * Cada <section class="players-category-section"> é uma posição (título no plural, ex.: "Laterais")
 * e cada <a class="player-link"> é um jogador com foto, camisa e nome.
 */
const source: SquadSource = {
  slug: 'bahia',
  page: 'https://www.esporteclubebahia.com.br/elenco/masculino/',
  // As fotos ficam nos buckets S3 do clube.
  photoHosts: ['esporteclubebahia.com.br', 'repositorio-bahia.s3.amazonaws.com', 'media-bahia.s3.amazonaws.com'],
  async load(get) {
    const html = await get(this.page);
    const players: RawPlayer[] = [];
    for (const section of html.split('class="players-category-section"').slice(1)) {
      const title = section.match(/class="players-category-title">([^<]*)</)?.[1]?.trim() ?? '';
      // Singular: "Laterais" -> "Lateral", "Goleiros" -> "Goleiro" (o agrupamento procura "lateral").
      const position = title.replace(/is$/i, 'l').replace(/s$/i, '');
      for (const card of section.split('class="player-link"').slice(1)) {
        const name = card.match(/class="player-card-name">([^<]*)</)?.[1];
        if (!name) continue;
        players.push({
          name,
          number: card.match(/class="player-card-number">\s*(\d+)/)?.[1] ?? null,
          position,
          photo: card.match(/<img[^>]*\ssrc="([^"]+)"/)?.[1] ?? null,
        });
      }
    }
    return players;
  },
};

export default source;
