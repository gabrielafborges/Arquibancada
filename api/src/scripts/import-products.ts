/**
 * Traz os produtos das lojas dos clubes (oficiais ou autorizadas) para o banco.
 *   npm run import:produtos                 todos os clubes
 *   npm run import:produtos -- cruzeiro     só um clube
 */
import { createDb } from '../db.js';
import { httpGet, httpGetBytes } from '../football/squads/http.js';
import { storeSources } from '../store/official/clubs/index.js';
import { importOfficialProducts } from '../store/official/import.js';

const sql = createDb(process.env.DATABASE_URL ?? 'postgresql://postgres:postgres@127.0.0.1:54322/postgres');
const only = process.argv.slice(2).filter((a) => !a.startsWith('-'));
const sources = [...storeSources.values()].filter((s) => !only.length || only.includes(s.slug));
if (!sources.length) {
  console.error(`Nenhuma loja com esse nome. Disponíveis: ${[...storeSources.keys()].join(', ')}`);
  process.exit(1);
}

const report = await importOfficialProducts(sql, sources, httpGet, httpGetBytes);
// Produtos de demonstração sem clube (moletom, boné, bola...) saem quando a loja tem produtos oficiais.
if (report.some((r) => r.imported)) await sql`update products set active = false, updated_at = now() where origin = 'seed' and club_id is null and active`;
for (const r of report) console.log(r.error ? `✗ ${r.club}: ${r.error}` : `✓ ${r.club}: ${r.imported} produtos`);
const total = report.reduce((n, r) => n + r.imported, 0);
console.log(`\n${total} produtos de ${report.filter((r) => r.imported).length} clubes.`);
await sql.end();
