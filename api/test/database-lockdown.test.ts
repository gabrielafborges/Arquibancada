import { afterAll, describe, expect, it } from 'vitest';
import { sql } from './helpers.js';

afterAll(() => sql.end());

/**
 * ATAQUE: "abrir o banco inteiro porque o Supabase está com a proteção desligada".
 * Confere direto no Postgres que toda tabela do schema public tem RLS ligado e
 * que os papéis públicos do Supabase (anon e authenticated) não têm permissão nenhuma.
 */
describe('banco trancado', () => {
  it('toda tabela pública tem RLS ligado', async () => {
    const rows = await sql<{ relname: string; relrowsecurity: boolean }[]>`
      select c.relname, c.relrowsecurity
      from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relkind = 'r'
    `;
    expect(rows.length).toBeGreaterThan(0);
    for (const r of rows) expect(r, r.relname).toMatchObject({ relrowsecurity: true });
  });

  it('anon e authenticated não têm nenhum privilégio nas tabelas', async () => {
    const grants = await sql`
      select grantee, table_name, privilege_type from information_schema.role_table_grants
      where table_schema = 'public' and grantee in ('anon', 'authenticated')
    `;
    expect(grants).toEqual([]);
  });

  it('nenhuma política de RLS libera acesso', async () => {
    expect(await sql`select policyname from pg_policies where schemaname = 'public'`).toEqual([]);
  });
});
