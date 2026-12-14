import type { RawPlayer, SquadSource } from '../types.js';

/**
 * Santos FC: WordPress + Elementor. A página "Masculino" (menu Elencos) traz o elenco profissional
 * pronto no HTML, um "loop item" por jogador (post do tipo "jogadores"): foto em <img>, nome em <h1>
 * e posição em <h3>. O site não mostra número da camisa (nem na página de cada jogador).
 * Obs.: a API /wp-json/wp/v2/jogadores mistura o masculino com as Sereias da Vila, por isso a página.
 */
const page = 'https://www.santosfc.com.br/masculino/';

const text = (s: string | undefined) =>
  (s ?? '')
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&amp;/g, '&')
    .trim();

const source: SquadSource = {
  slug: 'santos',
  page,
  photoHosts: ['santosfc.com.br'],
  async load(get) {
    const html = await get(page);
    const players: RawPlayer[] = [];

    for (const card of html.split('<div data-elementor-type="loop-item"').slice(1)) {
      const classes = card.match(/class="([^"]*)"/)?.[1] ?? '';
      if (!classes.includes('type-jogadores') || classes.includes('sereias')) continue;
      players.push({
        name: text(card.match(/<h1[^>]*>([^<]*)<\/h1>/)?.[1]),
        position: text(card.match(/<h3[^>]*>([^<]*)<\/h3>/)?.[1]),
        photo: card.match(/<img[^>]*\ssrc="(https:[^"]+)"/)?.[1] ?? null,
      });
    }
    return players;
  },
};

export default source;
