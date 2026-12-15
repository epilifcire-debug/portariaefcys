import { SEM_EMAIL } from './const.js';

const ROLES = ['porteiro', 'sindico', 'admin_master'];
const USERNAME = /^[a-z0-9._-]{3,30}$/;

// Cria/atualiza usuário. Sem e-mail: conta com e-mail sintético + senha provisória. Com e-mail: convite.
export async function saveUser(admin, caller, role, d) {
  const name = String(d.name ?? '').trim();
  if (!name || name.length > 150 || !USERNAME.test(d.username ?? '') || !ROLES.includes(d.role)) return [400, { error: 'Dados do usuário inválidos.' }];
  if (role === 'sindico' && d.role !== 'porteiro') return [403, { error: 'O síndico gerencia apenas porteiros.' }];
  if (d.password && String(d.password).length < 8) return [400, { error: 'A senha precisa ter pelo menos 8 caracteres.' }];
  let id = d.id;
  const email = String(d.email ?? '').trim().toLowerCase();
  if (!id) {
    if (!email && !d.password) return [400, { error: 'Sem e-mail, defina uma senha provisória.' }];
    const taken = await admin.from('profiles').select('id').ilike('username', d.username).maybeSingle();
    if (taken.data) return [409, { error: 'Esse nome de usuário já está em uso.' }];
    const res = email
      ? await admin.auth.admin.inviteUserByEmail(email, { redirectTo: `${process.env.APP_URL ?? ''}/reset-password` })
      : await admin.auth.admin.createUser({ email: `${d.username}${SEM_EMAIL}`, password: d.password, email_confirm: true });
    if (res.error || !res.data?.user) return [409, { error: 'Não foi possível criar a conta. O e-mail pode já estar em uso.' }];
    id = res.data.user.id;
    if (email && d.password) await admin.auth.admin.updateUserById(id, { password: d.password });
  } else if (d.password) {
    const r = await admin.auth.admin.updateUserById(id, { password: d.password });
    if (r.error) return [400, { error: 'Não foi possível redefinir a senha.' }];
  }
  const { data: u } = await admin.auth.admin.getUserById(id);
  const finalEmail = u?.user?.email;
  if (!finalEmail) return [404, { error: 'Usuário não encontrado.' }];
  // admin_save_user valida permissões pelo JWT de quem chama (auth.uid()).
  const { error } = await caller.rpc('admin_save_user', { _id: id, _name: name, _email: finalEmail, _role: d.role, _active: d.active !== false });
  if (error) return [403, { error: 'Você não tem permissão para esta alteração.' }];
  const up = await admin.from('profiles').update({ username: d.username }).eq('id', id);
  return up.error ? [409, { error: 'Esse nome de usuário já está em uso.' }] : [200, { ok: true, id }];
}
