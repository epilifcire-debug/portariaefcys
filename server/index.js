import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { botQueue } from './bot-queue.js';
import { saveUpload, tipoImagem, BUCKETS } from './uploads.js';
import { interpretar, lerEtiqueta } from './etiqueta.js';
import { saveUser } from './users.js';
import { q, tx } from './db.js';
import { toDataURL } from 'qrcode';
import { checkPassword, closeSession, endOtherSessions, hashPassword, openSession, sessionUser, userShape } from './auth.js';
import { securityHeaders } from './headers.js';
import { ensureMaster, purgeSessions } from './bootstrap.js';

const env = process.env;
export const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1); // atrás do proxy da Shard: req.secure e req.ip corretos
app.use(express.json({ limit: '64kb' }));
app.use(securityHeaders);
// Proteção CSRF: toda escrita da API exige um cabeçalho que formulários de outros sites não conseguem enviar.
app.use('/api', (req, res, next) => (req.method === 'GET' || req.path.startsWith('/public/') || req.get('x-portaria') === '1' ? next() : res.status(403).json({ error: 'Requisição recusada.' })));

app.get('/health', (_, res) => res.json({ ok: true }));

// Limite simples em memória, a cada 10 min: 8 erros por IP+usuário e 30 erros por IP somando todos os usuários
// (impede testar uma senha comum em vários usuários). shortcut: instância única; usar Redis se escalar.
const tries = new Map();
setInterval(() => { for (const [k, t] of tries) if (!t.some((x) => Date.now() - x < 6e5)) tries.delete(k); }, 6e5).unref();
const blocked = (k, max) => { const t = (tries.get(k) ?? []).filter((x) => Date.now() - x < 6e5); tries.set(k, t); return t.length >= max; };

app.post('/api/auth/login', async (req, res) => {
  res.set('Cache-Control', 'no-store');
  const { identifier, password } = req.body ?? {};
  if (typeof identifier !== 'string' || typeof password !== 'string' || !identifier.trim() || !password) return res.status(400).json({ error: 'Informe usuário ou e-mail e a senha.' });
  if (!env.DATABASE_URL) return res.status(503).json({ error: 'Serviço indisponível no momento.' });
  const id = identifier.trim().toLowerCase();
  const key = `${req.ip}|${id}`, ipKey = `${req.ip}|*`;
  if (blocked(key, 8) || blocked(ipKey, 30)) return res.status(429).json({ error: 'Muitas tentativas. Aguarde alguns minutos e tente de novo.' });
  try {
    const { rows } = await q(`SELECT u.id, u.password_hash FROM portaria.users u JOIN profiles p ON p.id=u.id JOIN user_roles r ON r.user_id=u.id
      WHERE p.active AND (lower(u.email)=$1 OR lower(p.username)=$1)`, [id]);
    if (!(await checkPassword(password, rows[0]?.password_hash)) || !rows[0]) { tries.get(key).push(Date.now()); tries.get(ipKey).push(Date.now()); return res.status(401).json({ error: 'Usuário ou senha incorretos.' }); }
    tries.delete(key);
    await openSession(res, req.secure, rows[0].id);
    const { rows: u } = await q('SELECT p.id,p.name,p.username,p.email,r.role FROM profiles p JOIN user_roles r ON r.user_id=p.id WHERE p.id=$1', [rows[0].id]);
    res.json({ user: userShape(u[0]) });
  } catch (e) { console.error('login:', e.message); res.status(503).json({ error: 'Serviço indisponível no momento.' }); }
});

// Rotas autenticadas: carregam o usuário da sessão e conferem o papel antes de executar.
const ANY = ['porteiro', 'sindico', 'admin_master'], OPS = ['porteiro', 'admin_master'], MGR = ['sindico', 'admin_master'];
const route = (roles, fn) => async (req, res) => {
  res.set('Cache-Control', 'no-store');
  try {
    const user = await sessionUser(req);
    if (!user) return res.status(401).json({ error: 'Sessão expirada. Entre novamente.' });
    if (!roles.includes(user.role)) return res.status(403).json({ error: 'Você não tem permissão para esta ação.' });
    const out = await fn(user, req, res);
    if (out !== undefined && !res.headersSent) { const [code, body] = Array.isArray(out) && typeof out[0] === 'number' ? out : [200, out]; res.status(code).json(body); }
  } catch (e) {
    if (e.code === '23505' && e.constraint === 'parcels_tracking_unique') return res.status(409).json({ error: 'Este rastreamento já foi cadastrado.' });
    if (e.code === 'P0001') return res.status(e.message === 'Forbidden' ? 403 : 400).json({ error: e.message === 'Forbidden' ? 'Você não tem permissão para esta ação.' : e.message });
    if (['22P02', '23503', '23514', '22001'].includes(e.code)) return res.status(400).json({ error: 'Dados inválidos.' });
    console.error(req.path, e.message);
    res.status(500).json({ error: 'Não foi possível concluir a operação.' });
  }
};
const get = (p, roles, fn) => app.get(p, route(roles, fn));
const post = (p, roles, fn) => app.post(p, route(roles, fn));
const call = (user, sql, params) => tx(user.id, (c) => c.query(sql, params)).then((r) => r.rows);
const fileUrl = (bucket, p) => (p ? `/api/files/${bucket}/${p}` : '');
// Busca: % _ e \ digitados valem como texto, não como curinga do ILIKE.
const likeText = (v) => (typeof v === 'string' ? v.slice(0, 100) : '').replace(/[\\%_]/g, '\\$&');

app.get('/api/auth/session', async (req, res) => { res.set('Cache-Control', 'no-store'); res.json({ user: await sessionUser(req).catch(() => null) }); });
app.post('/api/auth/logout', async (req, res) => { await closeSession(req, res).catch(() => {}); res.json({ ok: true }); });
post('/api/auth/password', ANY, async (u, req) => {
  const { current, next } = req.body ?? {};
  if (typeof next !== 'string' || next.length < 8) return [400, { error: 'A nova senha precisa ter pelo menos 8 caracteres.' }];
  const { rows } = await q('SELECT password_hash FROM portaria.users WHERE id=$1', [u.id]);
  if (!(await checkPassword(String(current ?? ''), rows[0]?.password_hash))) return [403, { error: 'A senha atual está incorreta.' }];
  await q('UPDATE portaria.users SET password_hash=$2 WHERE id=$1', [u.id, await hashPassword(next)]);
  await endOtherSessions(req, u.id); // senha trocada: outros aparelhos (ou um cookie roubado) saem; este continua logado
  return { ok: true };
});

get('/api/residents', ANY, async () => (await q('SELECT id,name,apartment,whatsapp,active FROM residents ORDER BY name')).rows.map((r) => ({ id: r.id, name: r.name, apt: r.apartment, phone: r.whatsapp || '', active: r.active })));
post('/api/residents/save', MGR, async (u, req) => {
  const d = req.body ?? {};
  await call(u, 'SELECT portaria.save_resident($1,$2,$3,$4,$5)', [d.id || crypto.randomUUID(), d.name, d.apt, d.phone, d.active !== false]);
  return { ok: true };
});

get('/api/stats', ANY, async (u) => (await call(u, 'SELECT portaria.dashboard_stats() AS s'))[0].s);
get('/api/pending-by-unit', ANY, async () => Object.fromEntries((await q("SELECT apartment, count(*)::int n FROM parcels WHERE status='aguardando_retirada' GROUP BY 1")).rows.map((r) => [r.apartment, r.n])));

post('/api/parcels/page', ANY, async (u, req) => {
  const f = req.body ?? {};
  if (f.start && f.end && f.start > f.end) return [400, { error: 'A data final deve ser posterior à inicial.' }];
  const st = { pending: 'aguardando_retirada', done: 'retirado', cancelled: 'cancelado' }[f.status] || '';
  const ty = f.type === 'Encomenda' ? 'encomenda' : f.type === 'Item deixado por morador' ? 'item_deixado' : '';
  const raw = (await call(u, 'SELECT portaria.parcel_page($1,$2,$3,$4,$5,$6,$7,$8,$9) AS r', [f.offset ?? 0, f.limit ?? 20, likeText(f.search), st, ty, f.apt ?? '', f.start ?? '', f.end ?? '', !!f.history]))[0].r;
  const ids = raw.rows.map((p) => p.id);
  const notif = (await q('SELECT parcel_id,state,phone,message FROM notification_queue WHERE parcel_id=ANY($1)', [ids])).rows;
  const items = (await q('SELECT parcel_id,withdrawal_id FROM withdrawal_items WHERE parcel_id=ANY($1)', [ids])).rows;
  const rows = raw.rows.map((p) => {
    const n = notif.find((x) => x.parcel_id === p.id);
    return {
      id: p.id, protocol: p.protocol, type: p.type === 'encomenda' ? 'Encomenda' : 'Item deixado por morador', description: p.description, sender: p.sender,
      residentId: p.resident_id, name: p.recipient_name, apt: p.apartment, tracking: p.tracking ?? '', notes: p.notes, photo: fileUrl('parcel-photos', p.photo_path),
      createdAt: p.created_at, officer: p.officer_name, status: p.status === 'retirado' ? 'done' : p.status === 'cancelado' ? 'cancelled' : 'pending',
      notification: n?.state ?? 'pendente', message: n?.message ?? '', phone: n?.phone ?? '', receiptId: items.find((x) => x.parcel_id === p.id)?.withdrawal_id, cancellationReason: p.cancellation_reason ?? '',
    };
  });
  return { rows, count: raw.count, summary: raw.summary };
});
post('/api/parcels/register', OPS, async (u, req) => {
  const d = req.body ?? {};
  const id = (await call(u, 'SELECT portaria.register_parcel($1,$2,$3,$4,$5,$6,$7,$8,$9) AS id', [d.requestId, d.residentId, d.apt, d.type === 'Encomenda' ? 'encomenda' : 'item_deixado', d.description, d.sender, d.tracking ?? '', d.notes ?? '', d.photo ?? '']))[0].id;
  const r = (await q('SELECT p.protocol, n.state FROM parcels p LEFT JOIN notification_queue n ON n.parcel_id=p.id WHERE p.id=$1', [id])).rows[0];
  return { protocol: r.protocol, notification: r.state ?? 'pendente' };
});
post('/api/parcels/cancel', OPS, async (u, req) => { await call(u, 'SELECT portaria.cancel_parcel($1,$2)', [req.body?.id, req.body?.reason]); return { ok: true }; });
post('/api/parcels/resend', OPS, async (u, req) => { await call(u, 'SELECT portaria.resend_notification($1)', [req.body?.id]); return { ok: true }; });
post('/api/withdrawals/complete', OPS, async (u, req) => {
  const d = req.body ?? {};
  return { id: (await call(u, 'SELECT portaria.complete_withdrawal($1,$2,$3,$4,$5,$6) AS id', [d.requestId, d.ids, d.receiver, !!d.third, d.authorization ?? '', d.signature]))[0].id };
});
get('/api/receipts/:id', ANY, async (u, req) => {
  const r = (await q('SELECT snapshot FROM receipts WHERE withdrawal_id=$1', [req.params.id])).rows[0];
  if (!r) return [404, { error: 'Comprovante não encontrado.' }];
  const { withdrawal: w, items } = r.snapshot;
  return { id: w.id, apt: w.apartment, receiver: w.receiver, third: w.third_party, authorization: w.authorized_by ?? '', signature: fileUrl('receipt-signatures', w.signature_path), date: w.created_at, officer: w.officer_name, items: items.map((i) => ({ id: i.id, protocol: i.protocol, description: i.description })) };
});

// Arquivos: envio (bytes crus, Content-Type = mime) e leitura só para usuários logados.
// A sessão e o bucket são conferidos ANTES de receber o corpo: sem login ninguém faz o servidor guardar 6 MB na memória.
const gate = (roles) => async (req, res, next) => {
  res.set('Cache-Control', 'no-store');
  const user = await sessionUser(req).catch(() => null);
  if (!user) return res.status(401).json({ error: 'Sessão expirada. Entre novamente.' });
  if (!roles.includes(user.role)) return res.status(403).json({ error: 'Você não tem permissão para esta ação.' });
  if (req.params.bucket && !BUCKETS.includes(req.params.bucket)) return res.status(404).json({ error: 'Não encontrado.' });
  next();
};
app.post('/api/uploads/:bucket', gate(OPS), express.raw({ type: () => true, limit: '6mb' }), route(OPS, async (u, req) => {
  if (!BUCKETS.includes(req.params.bucket)) return [404, { error: 'Não encontrado.' }];
  return saveUpload(u.id, req.params.bucket, req.get('content-type'), req.body);
}));
// Leitor de etiquetas: recebe a foto (já reduzida pelo navegador), lê com IA e cruza com os moradores. Não grava nada.
const leituras = new Map(); // limite por usuário: protege a chave paga da IA contra rajadas
app.post('/api/labels/extract', gate(OPS), express.raw({ type: () => true, limit: '3mb' }), route(OPS, async (u, req) => {
  const agora = Date.now(), rec = (leituras.get(u.id) ?? []).filter((t) => agora - t < 60000);
  if (rec.length >= 20) return [429, { error: 'Muitas leituras seguidas. Aguarde um instante.' }];
  leituras.set(u.id, [...rec, agora]);
  const mime = Buffer.isBuffer(req.body) ? tipoImagem(req.body) : '';
  if (!mime) return [422, { error: 'Envie uma foto em JPEG, PNG ou WebP.' }];
  let ia;
  try { ia = await lerEtiqueta(req.body, mime); } catch (e) {
    if (e.code === 'LEITOR_DESATIVADO') return [501, { code: e.code, error: 'A leitura automática ainda não está ativada. Preencha os dados abaixo.' }];
    console.error('etiqueta:', e.message); // sem o conteúdo da foto no log
    return [502, { error: 'Não consegui ler a etiqueta agora. Tente de novo ou preencha os dados.' }];
  }
  const unidades = new Set((await q('SELECT apartment FROM units')).rows.map((r) => r.apartment));
  const moradores = (await q('SELECT id,name,apartment,active FROM residents')).rows.map((r) => ({ id: r.id, name: r.name, apt: r.apartment, active: r.active }));
  return interpretar(ia, unidades, moradores);
}));
app.get('/api/files/:bucket/*', route(ANY, async (u, req, res) => {
  const f = BUCKETS.includes(req.params.bucket) && (await q('SELECT mime,bytes FROM stored_files WHERE bucket=$1 AND path=$2', [req.params.bucket, req.params[0]])).rows[0];
  if (!f) return [404, { error: 'Arquivo não encontrado.' }];
  res.set({ 'Content-Type': f.mime, 'Cache-Control': 'private, max-age=300' }).send(f.bytes);
}));

get('/api/users', MGR, async (u) => (await q(`SELECT p.id,p.name,p.username,p.email,p.active,r.role FROM profiles p JOIN user_roles r ON r.user_id=p.id ${u.role === 'sindico' ? "WHERE r.role='porteiro'" : ''} ORDER BY p.name`)).rows
  .map((x) => ({ ...userShape(x), active: x.active })));
post('/api/users/save', MGR, (u, req) => saveUser(u.id, req.body ?? {}));
get('/api/building', ANY, async () => (await q('SELECT name,signature FROM building')).rows[0]);
post('/api/building/signature', ['admin_master'], async (u, req) => { await call(u, 'SELECT portaria.save_building_signature($1)', [req.body?.value]); return { ok: true }; });

// Estado do WhatsApp (só o Master): status e QR Code como imagem para escanear.
get('/api/whatsapp', ['admin_master'], async () => {
  const s = (await q('SELECT status,qr,phone,updated_at FROM whatsapp_state WHERE id=1')).rows[0];
  const fila = (await q("SELECT state, count(*)::int n FROM notification_queue GROUP BY 1")).rows;
  return { status: s?.status ?? 'desconectado', phone: s?.phone ?? '', qr: s?.qr ? await toDataURL(s.qr, { margin: 1, width: 260 }) : '', updatedAt: s?.updated_at, fila: Object.fromEntries(fila.map((f) => [f.state, f.n])) };
});

app.post('/api/public/whatsapp/queue/reserve', botQueue('reserve'));
app.post('/api/public/whatsapp/queue/ack', botQueue('ack'));
app.use('/api', (_, res) => res.status(404).json({ error: 'Não encontrado.' }));

const dist = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'dist');
app.use(express.static(dist, { index: false, setHeaders: (res, f) => { if (/(index\.html|sw\.js|version\.json|manifest\.webmanifest)$/.test(f)) res.set('Cache-Control', 'no-cache'); } }));
app.get('/assets/*', (_, res) => res.status(404).type('text/plain').send('Arquivo não encontrado.')); // versão antiga pedindo arquivo que não existe mais: 404, não o index.html
app.get('*', (_, res) => res.set('Cache-Control', 'no-cache').sendFile(path.join(dist, 'index.html'), (e) => e && res.status(404).send('App não compilado. Rode npm run build.')));

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  app.listen(env.PORT || 3000, '0.0.0.0', () => console.log(`Portaria EFCSYS na porta ${env.PORT || 3000}`));
  if (env.DATABASE_URL) { ensureMaster(); purgeSessions(); setInterval(purgeSessions, 36e5).unref(); }
}
