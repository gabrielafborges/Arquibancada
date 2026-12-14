-- O segundo fator do admin passa a ser um app autenticador (TOTP, RFC 6238),
-- em vez de código por e-mail.
--   totp_secret_enc: segredo cifrado com AES-256-GCM (chave derivada do APP_SECRET da API).
--                    Quem copiar o banco não consegue gerar códigos.
--   totp_last_step:  último intervalo de 30 s aceito. Um código já usado não vale de novo.
--   totp_failures:   erros seguidos de código. No 5º a conta fica bloqueada por um tempo.
alter table public.users
  add column totp_secret_enc text,
  add column totp_last_step bigint,
  add column totp_failures int not null default 0 check (totp_failures >= 0);

-- Códigos por e-mail que ainda estivessem valendo deixam de servir.
update public.auth_codes set used_at = now() where purpose = 'admin_2fa' and used_at is null;
