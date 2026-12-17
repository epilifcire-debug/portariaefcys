import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { q } from './db.js';

const COOKIE = 'portaria_sid';
const DAYS = 14;
const kdf = (pw, salt) => new Promise((ok, no) => scrypt(pw, salt, 64, (e, k) => (e ? no(e) : ok(k))));
const sha = (t) => createHash('sha256').update(t).digest('hex');

export async function hashPassword(pw) {
  const salt = randomBytes(16);
  return `scrypt:${salt.toString('base64')}:${(await kdf(pw, salt)).toString('base64')}`;
}
const DUMMY = await hashPassword('nao-existe'); // gasta o mesmo tempo quando o usuário não existe
export async function checkPassword(pw, stored) {
  const [, s, h] = (stored || DUMMY).split(':');
  const want = Buffer.from(h, 'base64'), got = await kdf(pw, Buffer.from(s, 'base64'));
  return !!stored && want.length === got.length && timingSafeEqual(want, got);
}

export async function openSession(res, secure, userId) {
  const token = randomBytes(32).toString('base64url');
  await q("INSERT INTO sessions(token_hash,user_id,expires_at) VALUES($1,$2,now()+make_interval(days=>$3))", [sha(token), userId, DAYS]);
  res.cookie(COOKIE, token, { httpOnly: true, sameSite: 'lax', secure, maxAge: DAYS * 864e5, path: '/' });
}
export async function closeSession(req, res) {
  const t = readCookie(req);
  if (t) await q('DELETE FROM sessions WHERE token_hash=$1', [sha(t)]);
  res.clearCookie(COOKIE, { path: '/' });
}
// Encerra as outras sessões do usuário e mantém a atual.
export async function endOtherSessions(req, userId) {
  const t = readCookie(req);
  await q('DELETE FROM sessions WHERE user_id=$1 AND token_hash<>$2', [userId, t ? sha(t) : '']);
}
const readCookie = (req) => /(?:^|;\s*)portaria_sid=([^;]+)/.exec(req.headers.cookie ?? '')?.[1];

export const userShape = (u) => ({ id: u.id, name: u.name, username: u.username ?? '', email: u.email.endsWith('@sem-email.efcsys.com') ? '' : u.email, role: u.role });

// Usuário da sessão (ativo e com papel) ou null.
export async function sessionUser(req) {
  const t = readCookie(req);
  if (!t) return null;
  const { rows } = await q(
    `SELECT p.id,p.name,p.username,p.email,r.role FROM sessions s JOIN profiles p ON p.id=s.user_id JOIN user_roles r ON r.user_id=p.id
     WHERE s.token_hash=$1 AND s.expires_at>now() AND p.active`, [sha(t)]);
  return rows[0] ? userShape(rows[0]) : null;
}
