import type { RawPlayer, SquadSource } from '../types.js';

/**
 * Vila Nova FC: a página do elenco profissional vem pronta no HTML, dividida em <section> por posição
 * (<h2> Goleiros </h2>, <h2> Zagueiros </h2>...). Cada jogador é um card .card-cast com a foto em
 * data-src (carregamento preguiçoso, caminho relativo). O site não mostra número da camisa.
 */
const base = 'https://www.vilanovafc.com.br';
const page = `${base}/elenco-profissional`;

// O título da seção vem no plural; no singular ele casa com as palavras-chave do sanitize.
const singular: Record<string, string> = {
  goleiros: 'Goleiro',
  zagueiros: 'Zagueiro',
  laterais: 'Lateral',
  volantes: 'Volante',
  meias: 'Meia',
  atacantes: 'Atacante',
};

const source: SquadSource = {
  slug: 'vila-nova',
  page,
  photoHosts: ['vilanovafc.com.br'],
  async load(get) {
    const html = await get(page);
    const players: RawPlayer[] = [];

    for (const section of html.split('<section').slice(1)) {
      const heading = section.match(/<h2>\s*([^<]+?)\s*<\/h2>/)?.[1] ?? '';
      const position = singular[heading.toLowerCase()];
      if (!position) continue;

      // Só o card (o modal repete a mesma foto): foto em data-src, nome no .card-cast_title.
      for (const m of section.matchAll(/class="card-cast_img">\s*<img[^>]*data-src="([^"]+)"[\s\S]*?card-cast_title">\s*([^<]+?)\s*<\/h3>/g)) {
        players.push({ name: m[2], position, photo: new URL(m[1], base).href });
      }
    }
    return players;
  },
};

export default source;
