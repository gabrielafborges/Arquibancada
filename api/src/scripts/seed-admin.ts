/**
 * Cria (ou atualiza) o admin a partir do .env. É o ÚNICO jeito de existir um admin:
 * nem o cadastro nem o painel promovem ninguém.
 *
 *   npm run seed:admin                        cria o admin e mostra o QR do app autenticador
 *   npm run seed:admin -- --novo-autenticador gera um QR novo (celular trocado ou perdido)
 *
 * O QR só aparece quando o autenticador é criado. Rodar de novo sem a opção só
 * atualiza nome e senha, sem mexer no app já configurado.
 */
import QRCode from 'qrcode';
import { z } from 'zod';
import { hashPassword } from '../auth/passwords.js';
import { encryptSecret, generateSecret, otpauthUri } from '../auth/totp.js';
import { createDb } from '../db.js';
import { email, newPassword, personName } from '../shared/validate.js';

const input = z
  .object({
    ADMIN_EMAIL: email,
    ADMIN_PASSWORD: newPassword,
    ADMIN_NAME: personName.default('Administrador'),
    APP_SECRET: z.string().min(16, 'Defina APP_SECRET no api/.env antes de criar o admin.'),
    DATABASE_URL: z.string().default('postgresql://postgres:postgres@127.0.0.1:54322/postgres'),
  })
  .parse(process.env);
const newAuthenticator = process.argv.includes('--novo-autenticador');

const sql = createDb(input.DATABASE_URL);
const hash = await hashPassword(input.ADMIN_PASSWORD);
const [admin] = await sql<{ id: string; totp_secret_enc: string | null }[]>`
  insert into users (email, name, password_hash, role, email_verified_at)
  values (${input.ADMIN_EMAIL}, ${input.ADMIN_NAME}, ${hash}, 'admin', now())
  on conflict (email) do update set name = excluded.name, role = 'admin', password_hash = excluded.password_hash,
    email_verified_at = coalesce(users.email_verified_at, now())
  returning id, totp_secret_enc
`;

console.log(`\nAdmin pronto: ${input.ADMIN_EMAIL} (senha: a do ADMIN_PASSWORD no api/.env)\n`);

if (admin!.totp_secret_enc && !newAuthenticator) {
  console.log('O app autenticador já está configurado. Para gerar outro QR (celular novo ou perdido):');
  console.log('  npm run seed:admin -- --novo-autenticador\n');
} else {
  const secret = generateSecret();
  await sql.begin(async (tx) => {
    await tx`
      update users set totp_secret_enc = ${encryptSecret(secret, input.APP_SECRET)}, totp_last_step = null, totp_failures = 0, locked_until = null
      where id = ${admin!.id}
    `;
    // Autenticador novo derruba as sessões abertas: quem entrou com o antigo sai.
    await tx`delete from sessions where user_id = ${admin!.id}`;
  });
  console.log('Abra o Google Authenticator, Microsoft Authenticator ou outro app autenticador,');
  console.log('toque em "+" / "Adicionar" e leia este QR Code:\n');
  console.log(await QRCode.toString(otpauthUri(secret, input.ADMIN_EMAIL), { type: 'terminal', small: true }));
  console.log('Sem câmera? Digite esta chave no app (tipo "baseada em tempo"):');
  console.log(`  ${secret.match(/.{1,4}/g)!.join(' ')}\n`);
  console.log('Este QR e esta chave só aparecem agora. Não mande print deles para ninguém.');
  console.log('Depois, limpe o terminal (comando: cls).\n');
}
await sql.end();
