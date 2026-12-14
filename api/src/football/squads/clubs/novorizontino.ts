import type { RawPlayer, SquadSource } from '../types.js';

/**
 * Grêmio Novorizontino: WordPress com page builder. A página /elenco já vem montada no HTML; cada
 * atleta é um bloco com link para /player/<slug>, foto, posição (legenda acima do nome) e nome no <h3>.
 * O site não mostra número de camisa (nem na API do SportsPress, onde o campo vem vazio).
 */
const page = 'https://www.gremionovorizontino.com.br/elenco/';

const text = (html = '') => html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();

/** "GABRIEL BAHIA" -> "Gabriel Bahia" (alguns nomes vêm em caixa alta). */
const titleCase = (name: string) =>
  name === name.toUpperCase() ? name.toLowerCase().replace(/(^|\s)\p{L}/gu, (c) => c.toUpperCase()) : name;

const source: SquadSource = {
  slug: 'novorizontino',
  page,
  photoHosts: ['gremionovorizontino.com.br'],
  async load(get) {
    const html = await get(page);
    const players: RawPlayer[] = [];
    const card =
      /<a href="[^"]*\/player\/[^"]*"[^>]*>\s*<img[^>]*\ssrc="([^"]+)"[\s\S]*?skin-caption[^>]*>([\s\S]*?)<\/span>[\s\S]*?<h3[^>]*>([\s\S]*?)<\/h3>/g;
    for (const [, photo, position, name] of html.matchAll(card)) {
      players.push({ name: titleCase(text(name)), position: text(position), photo });
    }
    return players;
  },
};

export default source;
