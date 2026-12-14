import type { RawPlayer, SquadSource } from '../types.js';

/**
 * EC Juventude: a página de plantel vem pronta no HTML (sem JS). Cada atleta é um <button> com foto,
 * "número. nome" e posição; um <dialog id="squadNNN"> no fim da página traz a ficha (nascimento etc.).
 * A aba "male" lista o profissional e, depois do título "Comissão técnica", a equipe de staff.
 */
const page = 'https://www.juventude.com.br/plantel/profissional';

const text = (html: string) => html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();

const source: SquadSource = {
  slug: 'juventude',
  page,
  photoHosts: ['juventude.com.br'],
  async load(get) {
    const html = await get(page);
    // Só a aba masculina, e só até a comissão técnica.
    const start = html.indexOf('data-tab-panel="male"');
    const end = html.indexOf('data-tab-panel="female"', start);
    if (start < 0) return [];
    let male = html.slice(start, end > start ? end : undefined);
    const staff = male.search(/<h2[^>]*>\s*comiss[aã]o/i);
    if (staff > 0) male = male.slice(0, staff);

    const players: RawPlayer[] = [];
    const card = /<button[^>]*onclick="(squad\d+)\.showModal\(\)"[^>]*>([\s\S]*?)<\/button>/g;
    for (const [, id, body] of male.matchAll(card)) {
      const photo = body.match(/<img[^>]*\ssrc="([^"]+)"/)?.[1];
      const name = body.match(/<img[^>]*\salt="([^"]*)"/)?.[1];
      const strong = text(body.match(/<strong[^>]*>([\s\S]*?)<\/strong>/)?.[1] ?? '');
      const position = text(body.match(/<span[^>]*>([\s\S]*?)<\/span>/)?.[1] ?? '');
      // Ficha do atleta (mesmo HTML): só a data de nascimento.
      const dialog = html.match(new RegExp(`<dialog id="${id}"[\\s\\S]*?</dialog>`))?.[0] ?? '';
      const birth = dialog.match(/Data de nascimento:<\/strong>\s*([\d/]+)/)?.[1];
      players.push({
        name: name?.trim() || strong.replace(/^\d+\.\s*/, ''),
        number: strong.match(/^(\d+)\./)?.[1] ?? null,
        position,
        photo,
        birthDate: birth ?? null,
      });
    }
    return players;
  },
};

export default source;
