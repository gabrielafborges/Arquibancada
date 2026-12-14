import type { RawPlayer, SquadSource } from '../types.js';

/**
 * Grêmio: o portal (portal.gremio.net) é Next.js e monta o elenco no navegador, lendo o Firestore
 * público do clube (projeto "gremio-a1502"). Usamos a API REST do Firestore, que aceita GET sem chave
 * nesse projeto:
 *  1. AppSetting/CurrentSeason diz qual é a temporada atual (Id do Salesforce);
 *  2. a coleção PlayerSeason é listada em páginas, só com os campos que usamos (mask), e filtramos
 *     aqui como o site faz: temporada atual, jogador ativo e time "GRE" (profissional masculino;
 *     feminino e base têm códigos próprios, como GREFEM e GRE20).
 */
const PAGE = 'https://portal.gremio.net/equipe/masculino?tab=ELENCO';
const DOCS = 'https://firestore.googleapis.com/v1/projects/gremio-a1502/databases/(default)/documents';
const FIELDS = [
  'Season__c',
  'Team__r.TeamCode__c',
  'Player__r.Active__c',
  'Player__r.Nickname__c',
  'Player__r.Number__c',
  'Player__r.Position__c',
  'Player__r.PositionDetail__c',
  'Player__r.Thumbnail__c',
  'Player__r.Birthdate__c',
  'Player__r.Hometown__c',
];

/** Valor do Firestore REST vem embrulhado pelo tipo: { stringValue: 'x' }, { mapValue: { fields } }... */
type FsValue = { mapValue?: { fields?: Record<string, FsValue> } } & Record<string, unknown>;
type FsDoc = { fields?: Record<string, FsValue> };
const val = (v: FsValue | undefined): unknown => (v ? Object.values(v)[0] : undefined);
const map = (v: FsValue | undefined) => v?.mapValue?.fields ?? {};

/** Quando o clube não preenche a posição detalhada, o site mostra a posição geral (código). */
const POSITIONS: Record<string, string> = { GK: 'Goleiro', D: 'Defensor', M: 'Meio-campista', F: 'Atacante' };

/**
 * Naturalidade vem em formatos variados ("Cidade/RJ", "Cidade (BA)", "Cidade, RJ", "Cidade/ARG").
 * UF de 2 letras é Brasil; sigla de 3 letras é o país como o clube escreve; o resto fica sem país.
 */
const country = (hometown: unknown) => {
  const code = typeof hometown === 'string' ? hometown.match(/[/,(]\s*([A-Z]{2,3})\)?\s*$/)?.[1] : undefined;
  if (!code) return null;
  return code.length === 2 ? 'Brasil' : code;
};

const source: SquadSource = {
  slug: 'gremio',
  page: PAGE,
  photoHosts: ['gremio.net', 'gremio.blob.core.windows.net'],
  async load(get) {
    const setting = JSON.parse(await get(`${DOCS}/AppSetting/CurrentSeason`)) as FsDoc;
    const season = (JSON.parse(String(val(setting.fields?.TextValue__c))) as { Id: string }).Id;

    const mask = FIELDS.map((f) => `&mask.fieldPaths=${f}`).join('');
    const players: RawPlayer[] = [];
    let token = '';
    // A coleção tem algumas centenas de documentos (todas as temporadas e categorias): 2 ou 3 páginas.
    for (let page = 0; page < 5; page++) {
      const url = `${DOCS}/PlayerSeason?pageSize=300${mask}${token ? `&pageToken=${encodeURIComponent(token)}` : ''}`;
      const body = JSON.parse(await get(url)) as { documents?: FsDoc[]; nextPageToken?: string };
      for (const doc of body.documents ?? []) {
        const f = doc.fields ?? {};
        const p = map(f.Player__r);
        if (val(f.Season__c) !== season || val(map(f.Team__r).TeamCode__c) !== 'GRE' || val(p.Active__c) !== true) continue;
        const code = String(val(p.Position__c) ?? '');
        players.push({
          name: String(val(p.Nickname__c) ?? ''),
          number: val(p.Number__c) as string | null,
          position: (val(p.PositionDetail__c) as string | null) || POSITIONS[code] || null,
          photo: val(p.Thumbnail__c) as string | null,
          nationality: country(val(p.Hometown__c)),
          birthDate: val(p.Birthdate__c) as string | null,
        });
      }
      if (!body.nextPageToken) break;
      token = body.nextPageToken;
    }
    // O site ordena pelo número da camisa.
    return players.sort((a, b) => Number(a.number ?? 999) - Number(b.number ?? 999));
  },
};

export default source;
