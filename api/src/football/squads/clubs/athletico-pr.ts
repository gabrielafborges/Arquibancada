import type { RawPlayer, SquadSource } from '../types.js';

/**
 * Athletico Paranaense: o site (WordPress) mostra o elenco principal em /equipe/principal/ já no HTML.
 * Cada <ul class="list-player"> é uma posição: o primeiro <li> traz o nome da posição e os
 * seguintes trazem número, foto e nome do jogador. O bloco "Comissão técnica" é ignorado.
 */
const source: SquadSource = {
  slug: 'athletico-pr',
  page: 'https://www.athletico.com.br/equipe/principal/',
  // As fotos ficam no bucket S3 do clube.
  photoHosts: ['athletico.com.br', 'atleticopr-www-static.s3.sa-east-1.amazonaws.com'],
  async load(get) {
    const html = await get(this.page);
    const players: RawPlayer[] = [];
    for (const block of html.split('<ul class="list-player">').slice(1)) {
      const position = block.match(/class="name-postion">([^<]*)</)?.[1]?.trim() ?? '';
      if (!position || /comiss|t[eé]cnic/i.test(position)) continue;
      const cards = block.matchAll(/<a href="[^"]*\/jogador\/[^"]*"[^>]*>([\s\S]*?)<\/a>/g);
      for (const [, card] of cards) {
        const name = card.match(/class="name-player">([^<]*)</)?.[1];
        if (!name) continue;
        players.push({
          name,
          number: card.match(/class="number">\s*(\d+)/)?.[1] ?? null,
          position,
          photo: card.match(/<img[^>]*src="([^"]+)"/)?.[1] ?? null,
        });
      }
    }
    return players;
  },
};

export default source;
