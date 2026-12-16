import { tx } from './db.js';
import { hashPassword } from './auth.js';

const ROLES = ['porteiro', 'sindico', 'admin_master'];
const USERNAME = /^[a-z0-9._-]{3,30}$/;
export const SEM_EMAIL = '@sem-email.efcsys.com';

// Cria/atualiza usuário numa única transação: se a função SQL negar a permissão, nada é gravado.
export async function saveUser(callerId, d) {
  const name = String(d.name ?? '').trim();
  const email = String(d.email ?? '').trim().toLowerCase();
  if (!name || name.length > 150 || !USERNAME.test(d.username ?? '') || !ROLES.includes(d.role) || (email && !/^\S+@\S+\.\S+$/.test(email))) return [400, { error: 'Dados do usuário inválidos.' }];
  const pw = d.password ? String(d.password) : '';
  if (pw && pw.length < 8) return [400, { error: 'A senha precisa ter pelo menos 8 caracteres.' }];
  if (!d.id && !pw) return [400, { error: 'Defina uma senha provisória de pelo menos 8 caracteres.' }];
  return tx(callerId, async (c) => {
    let id = d.id, mail = email || `${d.username}${SEM_EMAIL}`;
    if (!id) {
      const { rows } = await c.query('INSERT INTO portaria.users(email,password_hash) VALUES($1,$2) ON CONFLICT DO NOTHING RETURNING id', [mail, await hashPassword(pw)]);
      if (!rows[0]) return [409, { error: 'Esse e-mail já está em uso.' }];
      id = rows[0].id;
    } else {
      const cur = await c.query('SELECT email FROM portaria.users WHERE id=$1', [id]);
      if (!cur.rows[0]) return [404, { error: 'Usuário não encontrado.' }];
      mail = cur.rows[0].email;
    }
    await c.query('SELECT portaria.admin_save_user($1,$2,$3,$4,$5)', [id, name, mail, d.role, d.active !== false]);
    const un = await c.query('UPDATE profiles SET username=$2 WHERE id=$1 AND NOT EXISTS(SELECT 1 FROM profiles WHERE lower(username)=$2 AND id<>$1)', [id, d.username]);
    if (!un.rowCount) return [409, { error: 'Esse nome de usuário já está em uso.' }];
    if (d.id && pw) await c.query('UPDATE portaria.users SET password_hash=$2 WHERE id=$1', [id, await hashPassword(pw)]);
    if (d.id && (pw || d.active === false)) await c.query('DELETE FROM sessions WHERE user_id=$1', [id]);
    return [200, { ok: true, id }];
  });
}
