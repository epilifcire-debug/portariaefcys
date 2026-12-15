// Dados reais: Supabase (RLS + RPCs do banco) + pequena API própria para o que exige chave privilegiada.
import { createClient } from '@supabase/supabase-js';
import { UNITS, SEM_EMAIL } from '../lib/format.js';
import { shrink } from '../lib/image.js';

let sb; // criado em createLive(), para o modo demonstrativo não exigir URL

const friendly = (m = '') => {
  if (m.includes('parcels_tracking_unique')) return 'Este rastreamento já foi cadastrado.';
  if (m === 'Forbidden') return 'Você não tem permissão para esta ação.';
  if (/Failed to fetch|NetworkError/i.test(m)) return 'Sem conexão com o servidor. Tente novamente.';
  return m;
};
const ok = (error) => { if (error) throw new Error(friendly(error.message)); };

async function call(path, body, auth = true) {
  const headers = { 'Content-Type': 'application/json' };
  if (auth) headers.Authorization = `Bearer ${(await sb.auth.getSession()).data.session?.access_token}`;
  let r;
  try { r = await fetch(path, { method: 'POST', headers, body: JSON.stringify(body) }); } catch { throw new Error(friendly('Failed to fetch')); }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || 'Não foi possível concluir a operação.');
  return j;
}

async function upload(blob, bucket) {
  const { path } = await call('/api/uploads/prepare', { bucket, mime: blob.type, size: blob.size });
  ok((await sb.storage.from(bucket).upload(path, blob, { contentType: blob.type, upsert: false })).error);
  await call('/api/uploads/verify', { path });
  return path;
}
const signed = async (bucket, path) => (path ? (await sb.storage.from(bucket).createSignedUrl(path, 300)).data?.signedUrl ?? '' : '');

async function allRows(fetchPage) {
  const rows = [];
  for (let n = 0; ; n += 500) { const { data, error } = await fetchPage(n); ok(error); rows.push(...(data ?? [])); if ((data?.length ?? 0) < 500) break; }
  return rows;
}

export function createLive() {
  sb = createClient(import.meta.env.VITE_SUPABASE_URL, import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
  });
  return {
    demo: false,
    async session() {
      const { data } = await sb.auth.getSession();
      if (!data.session) return null;
      const uid = data.session.user.id;
      const [role, prof] = await Promise.all([sb.rpc('current_app_role'), sb.from('profiles').select('*').eq('id', uid).single()]);
      if (!role.data || prof.error) { await sb.auth.signOut(); return null; }
      return { id: uid, name: prof.data.name, username: prof.data.username, email: prof.data.email.endsWith(SEM_EMAIL) ? '' : prof.data.email, role: role.data };
    },
    onSignedOut(cb) { const { data } = sb.auth.onAuthStateChange((ev) => { if (ev === 'SIGNED_OUT') cb(); }); return () => data.subscription.unsubscribe(); },
    onRecovery(cb) { const { data } = sb.auth.onAuthStateChange((ev) => { if (ev === 'PASSWORD_RECOVERY') cb(); }); return () => data.subscription.unsubscribe(); },
    async login(identifier, password) {
      const s = await call('/api/auth/login', { identifier, password }, false);
      ok((await sb.auth.setSession({ access_token: s.access_token, refresh_token: s.refresh_token })).error);
      return this.session();
    },
    async logout() { await sb.auth.signOut(); },
    async requestReset(email) { await sb.auth.resetPasswordForEmail(email, { redirectTo: `${location.origin}/reset-password` }); },
    async setPassword(pw) { ok((await sb.auth.updateUser({ password: pw })).error); },
    async units() { return UNITS; },
    async residents() {
      const rows = await allRows((n) => sb.from('residents').select('*').order('name').range(n, n + 499));
      return rows.map((r) => ({ id: r.id, name: r.name, apt: r.apartment, phone: r.whatsapp || '', active: r.active }));
    },
    async stats() { const { data, error } = await sb.rpc('dashboard_stats'); ok(error); return data; },
    async pendingByUnit() {
      const rows = await allRows((n) => sb.from('parcels').select('apartment').eq('status', 'aguardando_retirada').range(n, n + 499));
      const m = {}; rows.forEach((r) => { m[r.apartment] = (m[r.apartment] || 0) + 1; }); return m;
    },
    async parcelPage(f) {
      if (f.start && f.end && f.start > f.end) throw new Error('A data final deve ser posterior à inicial.');
      const st = { pending: 'aguardando_retirada', done: 'retirado', cancelled: 'cancelado' }[f.status] || '';
      const ty = f.type === 'Encomenda' ? 'encomenda' : f.type === 'Item deixado por morador' ? 'item_deixado' : '';
      const { data: raw, error } = await sb.rpc('parcel_page', { _offset: f.offset ?? 0, _limit: f.limit ?? 20, _search: f.search ?? '', _status: st, _type: ty, _apartment: f.apt ?? '', _start: f.start ?? '', _end: f.end ?? '', _history: !!f.history });
      ok(error);
      const ids = raw.rows.map((p) => p.id);
      const [q, it] = await Promise.all([
        sb.from('notification_queue').select('parcel_id,state,phone,message,last_error').in('parcel_id', ids),
        sb.from('withdrawal_items').select('parcel_id,withdrawal_id').in('parcel_id', ids),
      ]);
      ok(q.error); ok(it.error);
      const rows = await Promise.all(raw.rows.map(async (p) => {
        const n = q.data.find((x) => x.parcel_id === p.id);
        return {
          id: p.id, protocol: p.protocol, type: p.type === 'encomenda' ? 'Encomenda' : 'Item deixado por morador', description: p.description, sender: p.sender,
          residentId: p.resident_id, name: p.recipient_name, apt: p.apartment, tracking: p.tracking ?? '', notes: p.notes, photo: await signed('parcel-photos', p.photo_path),
          createdAt: p.created_at, officer: p.officer_name, status: p.status === 'retirado' ? 'done' : p.status === 'cancelado' ? 'cancelled' : 'pending',
          notification: n?.state ?? 'pendente', message: n?.message ?? '', phone: n?.phone ?? '', receiptId: it.data.find((x) => x.parcel_id === p.id)?.withdrawal_id, cancellationReason: p.cancellation_reason ?? '',
        };
      }));
      return { rows, count: raw.count, summary: raw.summary };
    },
    async registerParcel(d) {
      const photo = d.photoFile ? await upload(await shrink(d.photoFile), 'parcel-photos') : '';
      const { data: id, error } = await sb.rpc('register_parcel', { _request: d.requestId, _resident: d.residentId, _apartment: d.apt, _type: d.type === 'Encomenda' ? 'encomenda' : 'item_deixado', _description: d.description, _sender: d.sender, _tracking: d.tracking, _notes: d.notes, _photo: photo });
      ok(error);
      const p = await sb.from('parcels').select('protocol').eq('id', id).single(); ok(p.error);
      const n = await sb.from('notification_queue').select('state').eq('parcel_id', id).maybeSingle();
      return { protocol: p.data.protocol, notification: n.data?.state ?? 'pendente' };
    },
    async cancelParcel(id, reason) { ok((await sb.rpc('cancel_parcel', { _id: id, _reason: reason })).error); },
    async resendNotification(id) { ok((await sb.rpc('resend_notification', { _parcel: id })).error); },
    async completeWithdrawal({ requestId, ids, receiver, third, authorization, signature }) {
      const path = await upload(await (await fetch(signature)).blob(), 'receipt-signatures');
      const { data, error } = await sb.rpc('complete_withdrawal', { _request: requestId, _ids: ids, _receiver: receiver, _third: third, _authorization: authorization, _signature: path });
      ok(error); return data;
    },
    async getReceipt(id) {
      const r = await sb.from('receipts').select('snapshot').eq('withdrawal_id', id).single(); ok(r.error);
      const { withdrawal: w, items } = r.data.snapshot;
      return { id: w.id, apt: w.apartment, receiver: w.receiver, third: w.third_party, authorization: w.authorized_by ?? '', signature: await signed('receipt-signatures', w.signature_path), date: w.created_at, officer: w.officer_name, items: items.map((i) => ({ id: i.id, protocol: i.protocol, description: i.description })) };
    },
    async saveResident(d) {
      ok((await sb.rpc('save_resident', { _id: d.id, _name: d.name, _apartment: d.apt, _whatsapp: d.phone.replace(/\D/g, '') ? '55' + d.phone.replace(/\D/g, '') : '', _active: d.active })).error);
    },
    async users() {
      const [p, r] = await Promise.all([sb.from('profiles').select('*').order('name'), sb.from('user_roles').select('*')]); ok(p.error); ok(r.error);
      return p.data.map((u) => ({ id: u.id, name: u.name, username: u.username || '', email: u.email.endsWith(SEM_EMAIL) ? '' : u.email, role: r.data.find((x) => x.user_id === u.id)?.role, active: u.active })).filter((u) => u.role);
    },
    async saveUser(d) { await call('/api/users/save', d); },
    async building() { const { data, error } = await sb.from('building').select('name,signature').single(); ok(error); return data; },
    async saveSignature(v) { ok((await sb.rpc('save_building_signature', { _value: v })).error); },
    async extractLabel() { return null; }, // leitura por IA ainda não integrada (ver README)
  };
}
