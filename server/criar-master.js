// Cria o Administrador Master (uma vez). Uso:
//   DATABASE_URL=... MASTER_PASSWORD='senha forte' node server/criar-master.js seu-email@exemplo.com eric "Eric Filipe"
// Sem MASTER_PASSWORD, gera uma senha aleatória e mostra uma única vez.
import { randomBytes } from 'node:crypto';
import { db, q } from './db.js';
import { hashPassword } from './auth.js';

const [email, username, name] = process.argv.slice(2);
if (!email || !username) { console.error('Uso: node server/criar-master.js <email> <usuario> [nome]'); process.exit(1); }
const pw = process.env.MASTER_PASSWORD || randomBytes(9).toString('base64url');
try {
  const { rows } = await q('INSERT INTO portaria.users(email,password_hash) VALUES($1,$2) RETURNING id', [email.toLowerCase(), await hashPassword(pw)]);
  await q('SELECT portaria.bootstrap_master($1,$2)', [rows[0].id, email]);
  await q('UPDATE profiles SET name=$2, username=$3 WHERE id=$1', [rows[0].id, name || username, username.toLowerCase()]);
  console.log(`Master criado: ${email} (usuário ${username})`);
  if (!process.env.MASTER_PASSWORD) console.log(`Senha provisória (anote agora, não será mostrada de novo): ${pw}`);
} catch (e) {
  console.error('Não foi possível criar o Master:', /already|duplicate/i.test(e.message) ? 'já existe um Master ou esse e-mail já está em uso.' : e.message);
  process.exitCode = 1;
} finally { await db().end(); }
