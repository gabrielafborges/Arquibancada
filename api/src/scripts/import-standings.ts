/**
 * Importa as tabelas do Brasileirão para o banco.
 *   npm run import:tabelas               todas as temporadas, de 2000 até o ano atual, e a próxima se o ano já terminou
 *   npm run import:tabelas -- --ano 2026 só uma temporada
 */
import { createDb } from '../db.js';
import { FIRST_SEASON, importSeason } from '../football/standings-import.js';

const sql = createDb(process.env.DATABASE_URL ?? 'postgresql://postgres:postgres@127.0.0.1:54322/postgres');
const flag = process.argv.indexOf('--ano');
const only = flag > 0 ? Number(process.argv[flag + 1]) : null;
const last = new Date().getFullYear();
const years = only ? [only] : Array.from({ length: last - FIRST_SEASON + 2 }, (_, i) => FIRST_SEASON + i);

let failed = 0;
for (const year of years) {
  try {
    const r = await importSeason(sql, year);
    console.log(`${year}: ${r.rows} clubes (${r.source}), ${r.zones} em zona de classificação/rebaixamento`);
    if (r.warning) console.warn(`  aviso: ${r.warning}`);
  } catch (e) {
    // A próxima temporada só fica pronta quando a atual acaba: não é erro.
    if (!only && year === last + 1) console.log(`${year}: ainda não dá para preparar (${(e as Error).message})`);
    else {
      failed++;
      console.error(`${year}: ${(e as Error).message}`);
    }
  }
  // Pausa entre temporadas para não sobrecarregar a Wikipédia (ela limita robôs).
  if (years.length > 1) await new Promise((r) => setTimeout(r, 2000));
}
await sql.end();
process.exitCode = failed ? 1 : 0;
