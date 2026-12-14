import type { RawPlayer, SquadSource } from '../types.js';

/**
 * Fluminense: site Rails com HTML pronto. A página do profissional tem um carrossel com
 * "número - NOME", link /jogador/<slug> e a foto; a posição, a naturalidade e a data de nascimento
 * só aparecem na página de cada jogador, então fazemos um pedido extra por jogador (poucos por vez).
 */
const BASE = 'https://www.fluminense.com.br';
const PAGE = `${BASE}/o-time/futebol/profissional`;

/** Texto de um <div class="..."> simples (sem divs aninhadas). */
const div = (html: string, cls: string) => html.match(new RegExp(`<div class="${cls}">([^<]*)</div>`))?.[1].trim() ?? null;

/** O site mistura "THIAGO SILVA" e "Thiago Silva": deixa só a inicial maiúscula (siglas como "PH" ficam). */
const tidy = (name: string) =>
  name === name.toUpperCase()
    ? name
        .split(' ')
        .map((w) => (w.length <= 2 ? w : w[0] + w.slice(1).toLowerCase()))
        .join(' ')
    : name;

/** Naturalidade vem como "Cidade (UF)", "Cidade-UF" ou "Cidade (ARG)": UF de 2 letras é Brasil. */
const COUNTRIES: Record<string, string> = { ARG: 'Argentina', COL: 'Colômbia', URU: 'Uruguai', VEN: 'Venezuela', PAR: 'Paraguai', CHI: 'Chile', EQU: 'Equador', PER: 'Peru' };
const country = (birthplace: string | null) => {
  const code = birthplace?.match(/[(-]\s*([A-Z]{2,3})\)?\s*$/)?.[1];
  if (!code) return null;
  return code.length === 2 ? 'Brasil' : (COUNTRIES[code] ?? code);
};

const source: SquadSource = {
  slug: 'fluminense',
  page: PAGE,
  photoHosts: ['assets-fluminense.s3.amazonaws.com'],
  async load(get) {
    const html = await get(PAGE);
    const cards = [
      ...html.matchAll(/<a href="\/jogador\/([\w-]+)">\s*<div class="player-name[^"]*">\s*(\d+)?\s*-?\s*([^<]+?)\s*<\/div>[\s\S]*?<img[^>]*src="([^"]+)"/g),
    ];

    const players: RawPlayer[] = [];
    // Lotes de 4 para não martelar o site.
    for (let i = 0; i < cards.length; i += 4) {
      const batch = await Promise.all(
        cards.slice(i, i + 4).map(async ([, slug, number, name, img]) => {
          const page = await get(`${BASE}/jogador/${slug}`).catch(() => '');
          const stat = (label: string) =>
            page.match(new RegExp(`<div class="skill">${label}</div>\\s*<div class="statics">([^<]*)</div>`))?.[1].trim() ?? null;
          return {
            name: tidy(name),
            number,
            position: div(page, 'position'),
            // O HTML usa o endereço "s3.amazonaws.com/assets-fluminense/..."; trocamos pelo
            // subdomínio do bucket (mesmo arquivo) para liberar só o domínio do clube.
            photo: img.replace('https://s3.amazonaws.com/assets-fluminense/', 'https://assets-fluminense.s3.amazonaws.com/'),
            nationality: country(stat('Naturalidade')),
            birthDate: stat('Data de Nascimento'),
          };
        }),
      );
      players.push(...batch);
    }
    return players;
  },
};

export default source;
