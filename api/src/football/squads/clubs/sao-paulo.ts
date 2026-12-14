import type { RawPlayer, SquadSource } from '../types.js';

/**
 * São Paulo FC: WordPress com tema próprio. A página do futebol masculino profissional tem a seção
 * "Nosso elenco" pronta no HTML: um .esporte_elenco_box por jogador, com a foto (no CDN do clube) e a
 * posição no alt da imagem, o número num <span> e o nome em <h3>, em maiúsculas.
 */
const page = 'https://www.saopaulofc.net/esporte/futebol-masculino-profissional/';

/** "DOMINGOS DUARTE" -> "Domingos Duarte" (o site só escreve em maiúsculas). */
const titleCase = (s: string) => s.toLocaleLowerCase('pt-BR').replace(/(^|[\s'-])(\p{L})/gu, (_, sep, c) => sep + c.toLocaleUpperCase('pt-BR'));

const source: SquadSource = {
  slug: 'sao-paulo',
  page,
  photoHosts: ['saopaulofc.net'],
  async load(get) {
    const html = await get(page);
    // Só o trecho do elenco: corta antes da comissão técnica.
    const start = html.indexOf('id="elenco"');
    const end = html.indexOf('esporte_comissao', start);
    if (start < 0) throw new Error('Seção de elenco não encontrada');
    const section = html.slice(start, end > 0 ? end : undefined);

    const players: RawPlayer[] = [];
    const card = /esporte_elenco_box">[\s\S]*?<img src="([^"]+)" alt="([^"]*)"[\s\S]*?<span>([^<]*)<\/span>\s*<h3>([^<]*)<\/h3>/g;
    for (const m of section.matchAll(card)) {
      players.push({ photo: m[1], position: m[2], number: m[3].trim(), name: titleCase(m[4].trim()) });
    }
    return players;
  },
};

export default source;
