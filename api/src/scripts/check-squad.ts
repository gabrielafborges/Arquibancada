/**
 * Testa o leitor de elenco de um clube direto no site oficial.
 * Uso: npx tsx src/scripts/check-squad.ts cruzeiro
 */
import { httpGet } from '../football/squads/http.js';
import { sanitizeSquad } from '../football/squads/sanitize.js';

const slug = process.argv[2];
if (!slug) throw new Error('Informe o slug do clube');
const { default: source } = (await import(`../football/squads/clubs/${slug}.js`)) as { default: import('../football/squads/types.js').SquadSource };
const raw = await source.load(httpGet);
const players = sanitizeSquad(raw, source);
const byGroup = new Map<string, typeof players>();
for (const p of players) byGroup.set(p.group, [...(byGroup.get(p.group) ?? []), p]);
console.log(`${slug}: ${players.length} jogadores (${raw.length} crus), ${players.filter((p) => p.photo).length} com foto, ${players.filter((p) => p.number).length} com número`);
for (const [g, list] of byGroup) console.log(`  ${g}: ${list.map((p) => `${p.number ?? '-'} ${p.name}`).join(', ')}`);
console.log('  exemplo:', JSON.stringify(players[0]));
const lost = raw.filter((r) => r.photo && !sanitizeSquad([r], source)[0]?.photo).length;
if (lost) console.log(`  ATENÇÃO: ${lost} fotos descartadas (domínio fora de photoHosts ou não https)`);
