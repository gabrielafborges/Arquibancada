import type { RawPlayer, SquadSource } from '../types.js';

/**
 * Flamengo: o site é Next.js (App Router). A página de elenco vem com os dados do CMS (Strapi)
 * embutidos no "flight" do React, em vários `self.__next_f.push([1,"..."])`. Juntamos esses
 * pedaços e procuramos os cartões de jogador ({"name","position","number","slug","photo":{url}}).
 * As fotos ficam no bucket do Strapi no Google Cloud Storage.
 */
const PAGE = 'https://www.flamengo.com.br/futebol/elenco';

const source: SquadSource = {
  slug: 'flamengo',
  page: PAGE,
  photoHosts: ['storage.googleapis.com/crf-strapi-media-prd'],
  async load(get) {
    const html = await get(PAGE);
    // Cada push traz uma string JSON; JSON.parse desfaz os escapes.
    let flight = '';
    for (const m of html.matchAll(/self\.__next_f\.push\(\[1,("(?:[^"\\]|\\.)*")\]\)/g)) flight += JSON.parse(m[1]) as string;

    const card =
      /\{"name":"([^"]+)","lastname":(?:null|"[^"]*"),"position":(null|"[^"]*"),"number":(null|\d+|"[^"]*"),"slug":"[^"]*","photo":\{[^{}]*?"url":"([^"]+)"/g;
    const players: RawPlayer[] = [];
    for (const m of flight.matchAll(card)) {
      players.push({
        name: m[1],
        position: JSON.parse(m[2]) as string | null,
        number: JSON.parse(m[3]) as number | string | null,
        photo: m[4],
      });
    }
    return players;
  },
};

export default source;
