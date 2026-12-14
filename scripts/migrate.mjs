/**
 * Aplica as migrações pendentes de supabase/migrations num Postgres já rodando.
 *   node scripts/migrate.mjs [DATABASE_URL]
 */
import pg from 'pg';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const MIGRATIONS = fileURLToPath(new URL('../supabase/migrations', import.meta.url));
export const LOCAL_URL = 'postgresql://postgres:postgres@127.0.0.1:54322/postgres';

/** Papéis e permissões iguais aos de um projeto Supabase novo (só para o banco local). */
export const SUPABASE_LIKE_BOOTSTRAP = `
  do $$ begin
    if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
    if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
    if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role nologin bypassrls; end if;
  end $$;
  grant usage on schema public to anon, authenticated, service_role;
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
  alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
  create table if not exists public._migrations (name text primary key, applied_at timestamptz not null default now());
  alter table public._migrations enable row level security;
  revoke all on public._migrations from anon, authenticated;
`;

export async function applyMigrations(client, log = console.log) {
  const done = new Set((await client.query('select name from _migrations')).rows.map((r) => r.name));
  for (const file of readdirSync(MIGRATIONS).filter((f) => f.endsWith('.sql')).sort()) {
    if (done.has(file)) continue;
    await client.query('begin');
    try {
      await client.query(readFileSync(join(MIGRATIONS, file), 'utf8'));
      await client.query('insert into _migrations (name) values ($1)', [file]);
      await client.query('commit');
      log(`Migração aplicada: ${file}`);
    } catch (error) {
      await client.query('rollback');
      throw new Error(`${file}: ${error.message}`);
    }
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const client = new pg.Client({ connectionString: process.argv[2] ?? LOCAL_URL });
  await client.connect();
  try {
    await applyMigrations(client);
    console.log('Banco em dia.');
  } catch (error) {
    console.error('Falhou:', error.message);
    process.exitCode = 1;
  } finally {
    await client.end();
  }
}
