import type { RawPlayer, SquadSource } from '../types.js';

/**
 * Cruzeiro: o site é um app React que monta tudo no navegador (o HTML vem vazio e /elenco dá 404).
 * A aba "Elenco" de /categoria/masculino lê o Firestore público do clube (projeto "cruzeiro-e553e"),
 * que a API REST do Firestore deixa ler com GET e sem chave:
 *  1. AppSetting/CurrentSeason diz qual é a temporada atual (Id do Salesforce);
 *  2. a coleção PlayerSeason é listada em páginas, só com os campos que usamos (mask), e filtramos
 *     aqui como o site faz: temporada atual, jogador ativo e time "CRU" (masculino profissional;
 *     feminino e base são CRUFEM e CRU20).
 */
const PAGE = 'https://www.cruzeiro.com.br/categoria/masculino?tab=elenco';
const DOCS = 'https://firestore.googleapis.com/v1/projects/cruzeiro-e553e/databases/(default)/documents';
const FIELDS = [
  'Season__c',
  'Team__r.TeamCode__c',
  'Player__r.Active__c',
  'Player__r.Nickname__c',
  'Player__r.Number__c',
  'Player__r.Position__c',
  'Player__r.PositionDetail__c',
  'Player__r.DisplayOrder__c',
  'Player__r.Thumbnail__c',
  'Player__r.Birthdate__c',
  'Player__r.Hometown__c',
];

/** Valor do Firestore REST vem embrulhado pelo tipo: { stringValue: 'x' }, { mapValue: { fields } }... */
type FsValue = { mapValue?: { fields?: Record<string, FsValue> } } & Record<string, unknown>;
type FsDoc = { fields?: Record<string, FsValue> };
const val = (v: FsValue | undefined): unknown => (v ? Object.values(v)[0] : undefined);
const map = (v: FsValue | undefined) => v?.mapValue?.fields ?? {};

/** O clube só preenche o código da posição; o site agrupa em Goleiros, Defesa, Meio de Campo e Ataque. */
const POSITIONS: Record<string, string> = { GK: 'Goleiro', D: 'Defensor', M: 'Meio-campista', F: 'Atacante' };

/** Naturalidade vem como "Cidade - UF" ou "Cidade (ARG)": UF de 2 letras é Brasil; sigla de 3 é o país. */
const country = (hometown: unknown) => {
  const code = typeof hometown === 'string' ? hometown.match(/[-(/,]\s*([A-Z]{2,3})\)?\s*$/)?.[1] : undefined;
  if (!code) return null;
  return code.length === 2 ? 'Brasil' : code;
};

const source: SquadSource = {
  slug: 'cruzeiro',
  page: PAGE,
  photoHosts: ['cruzeiro.com.br'],
  async load(get) {
    const setting = JSON.parse(await get(`${DOCS}/AppSetting/CurrentSeason`)) as FsDoc;
    const season = (JSON.parse(String(val(setting.fields?.TextValue__c))) as { Id: string }).Id;

    const mask = FIELDS.map((f) => `&mask.fieldPaths=${f}`).join('');
    const players: (RawPlayer & { order: number })[] = [];
    let token = '';
    // A coleção tem perto de mil documentos (todas as temporadas e categorias): 3 ou 4 páginas.
    for (let page = 0; page < 6; page++) {
      const url = `${DOCS}/PlayerSeason?pageSize=300${mask}${token ? `&pageToken=${encodeURIComponent(token)}` : ''}`;
      const body = JSON.parse(await get(url)) as { documents?: FsDoc[]; nextPageToken?: string };
      for (const doc of body.documents ?? []) {
        const f = doc.fields ?? {};
        const p = map(f.Player__r);
        if (val(f.Season__c) !== season || val(map(f.Team__r).TeamCode__c) !== 'CRU' || val(p.Active__c) !== true) continue;
        const code = String(val(p.Position__c) ?? '');
        players.push({
          name: String(val(p.Nickname__c) ?? ''),
          number: val(p.Number__c) as string | null,
          position: (val(p.PositionDetail__c) as string | null) || POSITIONS[code] || null,
          photo: val(p.Thumbnail__c) as string | null,
          nationality: country(val(p.Hometown__c)),
          birthDate: val(p.Birthdate__c) as string | null,
          order: Number(val(p.DisplayOrder__c) ?? 999),
        });
      }
      if (!body.nextPageToken) break;
      token = body.nextPageToken;
    }
    // Mesma ordem do site (campo DisplayOrder__c do clube).
    return players.sort((a, b) => a.order - b.order).map(({ order: _order, ...player }) => player);
  },
};

export default source;
