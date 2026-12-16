// Primeiro acesso: cria o Administrador Master a partir das variáveis do painel, se ainda não existir nenhum.
// MASTER_PASSWORD (obrigatória para criar), MASTER_USERNAME (padrão: eric), MASTER_EMAIL e MASTER_NAME (opcionais).
// A senha nunca é registrada em log. Depois do primeiro login, troque a senha em Configurações e apague MASTER_PASSWORD do painel.
import { q } from './db.js';
import { hashPassword } from './auth.js';
import { SEM_EMAIL } from './const.js';

export async function ensureMaster(env = process.env) {
  if (!env.DATABASE_URL) return;
  try {
    const { rows } = await q("SELECT 1 FROM user_roles WHERE role='admin_master' LIMIT 1");
    if (rows.length) return;
    const username = (env.MASTER_USERNAME || 'eric').trim().toLowerCase();
    if (!env.MASTER_PASSWORD || env.MASTER_PASSWORD.length < 8) {
      console.warn('Nenhum Administrador Master cadastrado. Defina MASTER_PASSWORD (8+ caracteres) no painel e reinicie para criar o usuário', username);
      return;
    }
    const email = (env.MASTER_EMAIL || `${username}${SEM_EMAIL}`).trim().toLowerCase();
    const u = await q('INSERT INTO portaria.users(email,password_hash) VALUES($1,$2) ON CONFLICT (email) DO NOTHING RETURNING id', [email, await hashPassword(env.MASTER_PASSWORD)]);
    if (!u.rows[0]) { console.warn('Administrador Master não criado: o e-mail', email, 'já tem conta sem perfil de Master.'); return; }
    await q('SELECT portaria.bootstrap_master($1,$2)', [u.rows[0].id, email]);
    await q('UPDATE profiles SET name=$2, username=$3 WHERE id=$1', [u.rows[0].id, env.MASTER_NAME || 'Eric Filipe', username]);
    console.log('Administrador Master criado: usuário', username);
  } catch (e) { console.error('Não foi possível conferir/criar o Administrador Master:', e.message); }
}

// Faxina leve: sessões vencidas não servem para nada.
export const purgeSessions = () => q('DELETE FROM sessions WHERE expires_at < now()').catch(() => {});
