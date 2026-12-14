import type { RawPlayer, SquadSource } from '../types.js';

/**
 * SE Palmeiras: WordPress com tema próprio. A página /elenco ("Futebol Profissional") vem pronta no
 * HTML; cada atleta é um <div class="futebolprofissional box-elenco"> com foto, número (<h4>),
 * bandeira do país, nome (<h6>) e posição (<p>). Comissão técnica e staff ficam em outras páginas.
 */
const page = 'https://www.palmeiras.com.br/elenco/';

const text = (html = '') => html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();

/** "GUSTAVO GÓMEZ" -> "Gustavo Gómez". */
const titleCase = (name: string) => name.toLowerCase().replace(/(^|[\s-])\p{L}/gu, (c) => c.toUpperCase());

/** País pelo nome do arquivo da bandeira ("argentina-bandeira.png", "bandeira-belgica.png", "brasil-01.png"). */
const ACCENTS: Record<string, string> = { colombia: 'Colômbia', belgica: 'Bélgica', espanha: 'Espanha', japao: 'Japão' };
function countryFromFlag(src?: string): string | null {
  const word = src?.split('/').pop()?.replace(/\.\w+$/, '').replace(/bandeira|\d+/gi, '').replace(/[-_]+/g, ' ').trim();
  if (!word) return null;
  return ACCENTS[word.toLowerCase()] ?? titleCase(word);
}

const source: SquadSource = {
  slug: 'palmeiras',
  page,
  photoHosts: ['palmeiras.com.br'],
  async load(get) {
    const html = await get(page);
    const players: RawPlayer[] = [];
    // Cada card começa com essa classe; o pedaço até o próximo card é o corpo dele.
    for (const card of html.split('class="futebolprofissional box-elenco').slice(1)) {
      const name = text(card.match(/<h6>([\s\S]*?)<\/h6>/)?.[1]);
      if (!name) continue;
      players.push({
        name: titleCase(name),
        number: text(card.match(/<h4>([\s\S]*?)<\/h4>/)?.[1]) || null,
        position: text(card.match(/<p>([\s\S]*?)<\/p>/)?.[1]),
        photo: card.match(/<img[^>]*\ssrc="([^"]+)"/)?.[1],
        nationality: countryFromFlag(card.match(/cnt-nacionalidade">\s*<img[^>]*\ssrc="([^"]+)"/)?.[1]),
      });
    }
    return players;
  },
};

export default source;
