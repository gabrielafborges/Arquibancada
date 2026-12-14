import type { RawPlayer, SquadSource } from '../types.js';

/**
 * Atlético Mineiro: o site (WordPress) traz o elenco masculino já no HTML de /futebol/masculino/elenco/.
 * Cada jogador é um <div class="elenco-atleta"> com foto, camisa, nome (<h4>) e posição.
 * Atenção: /elenco sozinho redireciona para o feminino, por isso o caminho completo.
 */
const source: SquadSource = {
  slug: 'atletico-mg',
  page: 'https://atletico.com.br/futebol/masculino/elenco/',
  photoHosts: ['atletico.com.br'],
  async load(get) {
    const html = await get(this.page);
    const players: RawPlayer[] = [];
    for (const card of html.split('class="elenco-atleta"').slice(1)) {
      // Corta no fim do link do card para não pegar dados do próximo.
      const body = card.slice(0, card.indexOf('</a>') + 1 || undefined);
      const name = body.match(/<h4>([^<]*)<\/h4>/)?.[1];
      if (!name) continue;
      players.push({
        name,
        number: body.match(/class="elenco-atleta-camisa">\s*(\d+)/)?.[1] ?? null,
        position: body.match(/class="elenco-atleta-posicao">([^<]*)</)?.[1] ?? null,
        photo: body.match(/<img[^>]*src="([^"]+)"/)?.[1] ?? null,
      });
    }
    return players;
  },
};

export default source;
