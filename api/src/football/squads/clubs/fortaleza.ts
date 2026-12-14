import type { RawPlayer, SquadSource } from '../types.js';

/**
 * Fortaleza: site WordPress com o elenco pronto no HTML da página /elenco/. Cada jogador é um
 * <article class="f1918-player"> com a foto (alt = nome) e a posição em <b> dentro de "f1918-meta".
 * O site não mostra número de camisa (o campo vem só com "#") e deixa a posição em branco para
 * alguns jogadores; nesses casos devolvemos null em vez de adivinhar.
 */
const PAGE = 'https://fortaleza1918.com.br/elenco/';

const source: SquadSource = {
  slug: 'fortaleza',
  page: PAGE,
  photoHosts: ['fortaleza1918.com.br'],
  async load(get) {
    const html = await get(PAGE);
    const card =
      /<article class="f1918-player[^"]*"[^>]*>[\s\S]*?<img class="f1918-photo" src="([^"]+)" alt="([^"]*)"[\s\S]*?<span class="f1918-number">([^<]*)<\/span>[\s\S]*?<div class="f1918-meta"><b>([^<]*)<\/b>/g;
    const players: RawPlayer[] = [];
    for (const [, photo, name, number, position] of html.matchAll(card)) {
      players.push({ name, photo, number: number.replace('#', '').trim() || null, position: position.trim() || null });
    }
    return players;
  },
};

export default source;
