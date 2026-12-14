/**
 * Postgres local SEM Docker, para desenvolver e testar (npm run db).
 *
 * Imita o Supabase de propósito: cria os papéis públicos (anon, authenticated) e dá a eles
 * as mesmas permissões padrão que o Supabase dá em toda tabela nova do schema public.
 * Assim os testes provam que as migrações trancam o banco mesmo nesse cenário.
 *
 *   node scripts/db.mjs          inicia (cria na 1ª vez) e aplica migrações pendentes
 *   node scripts/db.mjs --reset  apaga os dados e recria do zero
 */
import EmbeddedPostgres from 'embedded-postgres';
import { existsSync, rmSync } from 'node:fs';
import { applyMigrations, SUPABASE_LIKE_BOOTSTRAP } from './migrate.mjs';
import { join } from 'node:path';

const ROOT = new URL('..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
const DATA = join(ROOT, '.pgdata');
const PORT = 54322;

if (process.argv.includes('--reset') && existsSync(DATA)) rmSync(DATA, { recursive: true, force: true });
const fresh = !existsSync(DATA);

const pg = new EmbeddedPostgres({
  databaseDir: DATA,
  user: 'postgres',
  password: 'postgres',
  port: PORT,
  persistent: true,
  initdbFlags: ['--encoding=UTF8', '--locale=C'],
  onLog: () => undefined,
  onError: (e) => console.error('[postgres]', String(e).trim()),
});

if (fresh) await pg.initialise();
await pg.start();

const client = pg.getPgClient('postgres');
await client.connect();

await client.query(SUPABASE_LIKE_BOOTSTRAP);
try {
  await applyMigrations(client);
} catch (error) {
  console.error('Falhou:', error.message);
  await client.end();
  await pg.stop();
  process.exit(1);
}
await client.end();

console.log(`Postgres pronto em postgresql://postgres:postgres@127.0.0.1:${PORT}/postgres (Ctrl+C para parar)`);

const stop = async () => {
  await pg.stop();
  process.exit(0);
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
setInterval(() => undefined, 1 << 30);
