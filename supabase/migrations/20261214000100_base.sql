-- =====================================================================
-- Base: usuários, sessões, códigos, fila de e-mails e auditoria.
--
-- Regra de segurança do projeto: o navegador NUNCA fala com o banco.
-- Só a API (conectada como dona das tabelas) lê e escreve. Os papéis que
-- o Supabase expõe na internet (anon e authenticated) não têm acesso a
-- nada: RLS ligado sem políticas + REVOKE ALL. Mesmo que alguém ache a
-- chave anon, a API REST do Supabase não devolve nenhuma linha.
-- =====================================================================

create extension if not exists citext;
create extension if not exists pgcrypto;

create table public.users (
  id               uuid primary key default gen_random_uuid(),
  email            citext not null unique check (length(email) <= 254),
  name             text   not null check (length(name) between 2 and 60),
  password_hash    text   not null,
  -- Ninguém vira admin pelo cadastro: o padrão é customer e a API não aceita o campo.
  role             text   not null default 'customer' check (role in ('customer', 'admin')),
  email_verified_at timestamptz,
  blocked_at       timestamptz,
  failed_logins    int    not null default 0 check (failed_logins >= 0),
  locked_until     timestamptz,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

-- O cookie guarda um token aleatório; aqui fica só o hash dele.
create table public.sessions (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.users (id) on delete cascade,
  token_hash  bytea not null unique,
  -- 'pending_2fa': admin acertou a senha mas ainda não digitou o código do e-mail.
  stage       text not null check (stage in ('full', 'pending_2fa')),
  ip          inet,
  user_agent  text,
  expires_at  timestamptz not null,
  created_at  timestamptz not null default now()
);
create index sessions_user_idx on public.sessions (user_id);

-- Códigos e links de uso único: 2FA do admin, confirmação de e-mail e troca de senha.
create table public.auth_codes (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.users (id) on delete cascade,
  purpose     text not null check (purpose in ('admin_2fa', 'verify_email', 'reset_password')),
  code_hash   bytea not null,
  attempts    int not null default 0 check (attempts >= 0),
  expires_at  timestamptz not null,
  used_at     timestamptz,
  created_at  timestamptz not null default now()
);
create index auth_codes_lookup_idx on public.auth_codes (user_id, purpose) where used_at is null;
create unique index auth_codes_hash_idx on public.auth_codes (code_hash) where purpose <> 'admin_2fa';

-- Fila de e-mails: a requisição grava aqui e responde; um worker envia depois.
create table public.email_jobs (
  id          bigint generated always as identity primary key,
  to_email    citext not null,
  template    text not null,
  subject     text not null,
  html        text not null,
  text_body   text not null,
  status      text not null default 'pending' check (status in ('pending', 'sending', 'sent', 'failed')),
  attempts    int not null default 0,
  run_at      timestamptz not null default now(),
  last_error  text,
  provider_id text,
  created_at  timestamptz not null default now(),
  sent_at     timestamptz
);
create index email_jobs_ready_idx on public.email_jobs (run_at) where status = 'pending';

-- Toda ação de admin fica registrada.
create table public.audit_log (
  id         bigint generated always as identity primary key,
  actor_id   uuid references public.users (id) on delete set null,
  action     text not null,
  target     text,
  details    jsonb not null default '{}'::jsonb,
  ip         inet,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Tranca do banco (vale para as tabelas atuais e futuras)
-- ---------------------------------------------------------------------
create or replace function public.lock_down_table(t regclass) returns void
language plpgsql as $$
begin
  execute format('alter table %s enable row level security', t);
  execute format('revoke all on %s from anon, authenticated', t);
end;
$$;

-- A API conecta como dona das tabelas (postgres) e não é afetada pelo RLS; anon e authenticated ficam sem nada.
select public.lock_down_table(t)
from unnest(array['public.users', 'public.sessions', 'public.auth_codes', 'public.email_jobs', 'public.audit_log']::regclass[]) t;

revoke all on all sequences in schema public from anon, authenticated;
revoke execute on all functions in schema public from anon, authenticated, public;
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;
alter default privileges in schema public revoke execute on functions from anon, authenticated, public;
