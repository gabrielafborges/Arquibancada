import type { RawPlayer, SquadSource } from '../types.js';

/**
 * Red Bull Bragantino: o site usa a plataforma da Red Bull e monta a página /jogadores com JS, um
 * carrossel por posição. Cada carrossel lê o mesmo "feed" JSON de perfis de atleta filtrado por duas
 * tags: a da posição e a do elenco profissional masculino. Pedimos o feed só com a tag do elenco,
 * em uma página de até 50, ordenado pelo número da camisa.
 */
const page = 'https://www.redbullbragantino.com/br-pt/jogadores';

/** Tag do elenco profissional (a mesma em todos os carrosséis da página). Se mudar, a lista vem vazia. */
const SQUAD_TAG = 'rrn:content:tags:849fbae7-0fd7-45b7-b125-15e15fab9a15:en-INT';
const feed =
  'https://www.redbullbragantino.com/v3/api/graphql/v1/v3/feed/pt-BR?filter[type]=person-profiles' +
  `&filter[relationships.tags][and]=${SQUAD_TAG}&sort=athleteNumber&rb3Schema=v1:cardList&rb3Locale=br-pt&page[limit]=50`;

/** As URLs das fotos vêm com "{op}" no lugar das transformações do Cloudinary: usamos o recorte da página. */
const IMAGE_OP = 'c_fill,g_auto,w_300,h_300/q_auto,f_auto';

interface Image { imageEssence?: { imageURL?: string } }
interface Athlete {
  type?: string;
  athleteNumber?: number | null;
  content?: { title?: string; tag?: { text?: string } };
  media?: { profileImage?: Image; mainImage?: Image };
  location?: { countryName?: string | null };
}

const source: SquadSource = {
  slug: 'bragantino',
  page,
  photoHosts: ['redbullbragantino.com'],
  async load(get) {
    const json = JSON.parse(await get(feed)) as { data?: Athlete[] };
    const players: RawPlayer[] = [];
    for (const a of json.data ?? []) {
      if (a.type !== 'athlete' || !a.content?.title) continue;
      // Foto de rosto (quadrada); se faltar, a foto principal.
      const url = (a.media?.profileImage ?? a.media?.mainImage)?.imageEssence?.imageURL;
      players.push({
        name: a.content.title,
        number: a.athleteNumber ?? null,
        position: a.content.tag?.text ?? null,
        photo: url ? url.replace('{op}', IMAGE_OP) : null,
        nationality: a.location?.countryName ?? null,
      });
    }
    return players;
  },
};

export default source;
