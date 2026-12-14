import type { RawPlayer, SquadSource } from '../types.js';

/**
 * CR Vasco da Gama: o site é um app Vue da plataforma Fanbase e o HTML vem vazio. A tela de elenco
 * busca o JSON em fancontentapi-vasco.vasco.com.br/api/owner/<ownerId>/squads, que traz todos os
 * elencos (profissional masculino e feminino) separados por categoria de posição.
 * O ownerId do Vasco (297) está em config.fanbase.com.br/sys/fanhub/templates/vasco.com.br.json.
 * As fotos ficam no CDN da Fanbase (fornecedora do site oficial), não no domínio vasco.com.br.
 */
const page = 'https://vasco.com.br/elenco';
const api = 'https://fancontentapi-vasco.vasco.com.br/api/owner/297/squads';

interface ApiPlayer {
  displayName: string;
  image?: string | null;
  jerseyNumber?: string | null;
  position?: string | null;
}
interface ApiSquad {
  slug: string;
  categories: { name: string; players: ApiPlayer[] }[];
}

const source: SquadSource = {
  slug: 'vasco',
  page,
  photoHosts: ['vasco.com.br', 'cdn.fanbase.com.br'],
  async load(get) {
    const { data } = JSON.parse(await get(api)) as { data: ApiSquad[] };
    const squad = data.find((s) => s.slug === 'profissional-masculino');
    if (!squad) throw new Error('Elenco profissional masculino não encontrado');

    const players: RawPlayer[] = [];
    for (const category of squad.categories) {
      for (const p of category.players) {
        players.push({
          name: p.displayName,
          // Alguns números vêm com zero à esquerda ("05").
          number: p.jerseyNumber?.replace(/^0+(?=\d)/, ''),
          // A posição do jogador é mais específica; a categoria ("VOLANTE") serve de reserva.
          position: p.position || category.name,
          photo: p.image,
        });
      }
    }
    return players;
  },
};

export default source;
