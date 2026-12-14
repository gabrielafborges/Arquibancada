import type { RawPlayer, SquadSource } from '../types.js';

/**
 * EC Vitória: WordPress + Elementor. A página do elenco masculino já vem pronta no HTML, um "loop item"
 * por jogador (post do tipo "jogador"). A foto não é <img>: fica num <style> logo antes do card, como
 * background-image da classe .e-loop-item-<id>.
 */
const page = 'https://ecvitoria.com.br/elenco/masculino/';

const text = (s: string | undefined) =>
  (s ?? '')
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&amp;/g, '&')
    .trim();

const source: SquadSource = {
  slug: 'vitoria',
  page,
  photoHosts: ['ecvitoria.com.br'],
  async load(get) {
    const html = await get(page);

    // Foto de cada card: id do post -> URL do background.
    const photos = new Map<string, string>();
    for (const m of html.matchAll(/\.e-loop-item-(\d+) [^{]*\{background-image:url\("([^"]+)"\)/g)) {
      if (!photos.has(m[1])) photos.set(m[1], m[2]);
    }

    const players: RawPlayer[] = [];
    for (const card of html.split('<div data-elementor-type="loop-item"').slice(1)) {
      if (!/type-jogador/.test(card.slice(0, 600))) continue;
      const id = card.match(/e-loop-item-(\d+)/)?.[1] ?? '';
      players.push({
        // No card: <h5> = número, <h6> = nome, <span> do icon-box = posição.
        number: text(card.match(/<h5[^>]*>([^<]*)<\/h5>/)?.[1]),
        name: text(card.match(/<h6[^>]*>([^<]*)<\/h6>/)?.[1]),
        position: text(card.match(/icon-box-title">\s*<span[^>]*>([^<]*)<\/span>/)?.[1]),
        photo: photos.get(id) ?? null,
      });
    }
    return players;
  },
};

export default source;
