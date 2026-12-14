import type { RawPlayer, SquadSource } from '../types.js';

/**
 * Coritiba: o site é um app Vue da plataforma Fanbase e monta o elenco no navegador. Os dados vêm
 * da API de conteúdo da Fanbase, pelo id do clube na plataforma (ownerId 54, que está na
 * configuração do site em config.fanbase.com.br/sys/fanhub/templates/coritiba.com.br.json).
 * A resposta traz vários elencos (profissional, sub-20, feminino); usamos só o masculino profissional.
 */
const OWNER_ID = 54;
const SQUAD_SLUG = 'masculino-profissional';

interface FanbasePlayer {
  displayName?: string;
  image?: string | null;
  jerseyNumber?: string | number | null;
  position?: string | null;
}
interface FanbaseSquad {
  slug?: string;
  categories?: { name?: string; players?: FanbasePlayer[] }[];
}

const source: SquadSource = {
  slug: 'coritiba',
  page: `https://www.coritiba.com.br/elenco/${SQUAD_SLUG}`,
  // As fotos ficam no CDN da Fanbase, que hospeda o site do clube.
  photoHosts: ['cdn.fanbase.com.br'],
  async load(get) {
    const body = await get(`https://fancontentapi.fanbase.com.br/api/owner/${OWNER_ID}/squads`);
    const squads = (JSON.parse(body) as { data?: FanbaseSquad[] }).data ?? [];
    const squad = squads.find((s) => s.slug === SQUAD_SLUG);
    const players: RawPlayer[] = [];
    for (const category of squad?.categories ?? []) {
      for (const p of category.players ?? []) {
        if (!p.displayName) continue;
        players.push({
          name: p.displayName,
          number: p.jerseyNumber ?? null,
          // Posição do jogador; se faltar, a da categoria ("Goleiros", "Meias"...).
          position: p.position || category.name || null,
          photo: p.image ?? null,
        });
      }
    }
    return players;
  },
};

export default source;
