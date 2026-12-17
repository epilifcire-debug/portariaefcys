// Testes: bot/dry-run sem banco; fluxo completo com banco se TEST_DATABASE_URL existir (esquema db/01 + db/02 aplicado).
import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { encode } from 'fast-png';

process.env.WHATSAPP_BOT_TOKEN = 'segredo-de-teste-123';
if (process.env.TEST_DATABASE_URL) process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
const HAS_DB = !!process.env.DATABASE_URL;
const { app } = await import('./index.js');
const { q, db } = await import('./db.js');
const { hashPassword } = await import('./auth.js');
const srv = app.listen(0); await once(srv, 'listening');
const base = `http://127.0.0.1:${srv.address().port}`;
test.after(async () => { srv.close(); if (HAS_DB) await db().end(); });

const H = { 'Content-Type': 'application/json', 'X-Portaria': '1' };
const post = (p, body, h = {}) => fetch(base + p, { method: 'POST', headers: { ...H, ...h }, body: JSON.stringify(body) });
const bot = { Authorization: 'Bearer segredo-de-teste-123', 'X-Queue-Dry-Run': 'true' };

test('health', async () => assert.equal((await fetch(base + '/health')).status, 200));
test('bot: sem token 401, token errado 401', async () => {
  assert.equal((await post('/api/public/whatsapp/queue/reserve', { batch_size: 1, lease_seconds: 60 })).status, 401);
  assert.equal((await post('/api/public/whatsapp/queue/reserve', { batch_size: 1, lease_seconds: 60 }, { Authorization: 'Bearer x' })).status, 401);
});
test('bot dry-run: reserve -> ack failed ok, adulterado 409, sent recusado 400', async () => {
  const it = (await (await post('/api/public/whatsapp/queue/reserve', { batch_size: 1, lease_seconds: 60 }, bot)).json()).items[0];
  assert.equal(it.phone, null);
  const ack = { id: it.id, lease_token: it.lease_token, test_receipt: it.test_receipt, status: 'failed', error_code: 'TEST_MODE_NO_SEND', error_message: 'teste' };
  assert.equal((await post('/api/public/whatsapp/queue/ack', ack, bot)).status, 200);
  assert.equal((await post('/api/public/whatsapp/queue/ack', { ...ack, test_receipt: it.test_receipt + 'x' }, bot)).status, 409);
  assert.equal((await post('/api/public/whatsapp/queue/ack', { ...ack, status: 'sent' }, bot)).status, 400);
});
test('bot: lote inválido 400', async () => assert.equal((await post('/api/public/whatsapp/queue/reserve', { batch_size: 99, lease_seconds: 60 }, bot)).status, 400));
test('CSRF: escrita sem cabeçalho 403; rota protegida sem sessão 401', async () => {
  assert.equal((await fetch(base + '/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })).status, 403);
  assert.equal((await fetch(base + '/api/residents')).status, 401);
});

test('cabeçalhos de segurança e envio de arquivo sem sessão recusado antes do corpo', async () => {
  const h = (await fetch(base + '/health')).headers;
  assert.match(h.get('content-security-policy'), /script-src 'self'/);
  assert.match(h.get('content-security-policy'), /frame-ancestors 'none'/);
  assert.equal(h.get('x-frame-options'), 'DENY');
  const r = await fetch(base + '/api/uploads/parcel-photos', { method: 'POST', headers: { 'X-Portaria': '1', 'Content-Type': 'image/png' }, body: Buffer.alloc(1024) });
  assert.equal(r.status, 401);
});

// ---- Fluxo completo com banco ----
const flow = { skip: !HAS_DB && 'sem TEST_DATABASE_URL' };
const jar = {};
const as = (who) => ({ Cookie: jar[who] ?? '' });
const login = async (who, identifier, password) => {
  const r = await post('/api/auth/login', { identifier, password });
  if (r.ok) jar[who] = r.headers.get('set-cookie').split(';')[0];
  return r;
};
const png = (ink) => { const d = new Uint8Array(800 * 240 * 4); if (ink) for (let i = 0; i < 400; i++) d[(100 * 800 + i) * 4 + 3] = 255; return Buffer.from(encode({ width: 800, height: 240, data: d, channels: 4, depth: 8 })); };
const upload = (who, bucket, body, type) => fetch(`${base}/api/uploads/${bucket}`, { method: 'POST', headers: { 'Content-Type': type, 'X-Portaria': '1', ...as(who) }, body });
let ids = {};

test('fluxo: master, login por usuário e e-mail, erros genéricos', flow, async () => {
  await q('TRUNCATE portaria.users CASCADE');
  const { rows } = await q('INSERT INTO portaria.users(email,password_hash) VALUES($1,$2) RETURNING id', ['eric@teste.com', await hashPassword('senha-forte-1')]);
  await q('SELECT portaria.bootstrap_master($1,$2)', [rows[0].id, 'eric@teste.com']);
  await q("UPDATE profiles SET name='Eric',username='eric' WHERE id=$1", [rows[0].id]);
  assert.equal((await login('m', 'eric', 'errada')).status, 401);
  assert.equal((await login('m', 'naoexiste', 'senha-forte-1')).status, 401);
  assert.equal((await login('m', 'ERIC', 'senha-forte-1')).status, 200);
  assert.equal((await login('m2', 'eric@teste.com', 'senha-forte-1')).status, 200);
  const s = await (await fetch(base + '/api/auth/session', { headers: as('m') })).json();
  assert.equal(s.user.role, 'admin_master');
});
test('fluxo: usuários (porteiro sem e-mail, síndico) e permissões', flow, async () => {
  const mk = (b) => post('/api/users/save', b, as('m'));
  assert.equal((await mk({ name: 'Luiz', username: 'luiz', role: 'porteiro', password: 'curta' })).status, 400);
  assert.equal((await mk({ name: 'Luiz', username: 'luiz', role: 'porteiro', password: 'porteiro-123' })).status, 200);
  assert.equal((await mk({ name: 'Outro', username: 'luiz', role: 'porteiro', password: 'porteiro-123' })).status, 409);
  assert.equal((await mk({ name: 'Sônia', username: 'sonia', email: 'sonia@teste.com', role: 'sindico', password: 'sindico-123' })).status, 200);
  assert.equal((await login('p', 'luiz', 'porteiro-123')).status, 200);
  assert.equal((await login('s', 'sonia@teste.com', 'sindico-123')).status, 200);
  assert.equal((await post('/api/users/save', { name: 'X', username: 'xx1', role: 'porteiro', password: 'porteiro-123' }, as('p'))).status, 403);
  assert.equal((await post('/api/users/save', { name: 'Adm', username: 'adm1', role: 'admin_master', password: 'porteiro-123' }, as('s'))).status, 403);
  const lr = await fetch(base + '/api/users', { headers: as('s') }); const lista = await lr.json(); if (!Array.isArray(lista)) console.log('USERS', lr.status, JSON.stringify(lista));
  assert.deepEqual(lista.map((u) => u.username), ['luiz']);
  assert.equal(lista[0].email, '');
});
test('fluxo: morador, recebimento com foto, retirada com assinatura, cancelamento', flow, async () => {
  await q("INSERT INTO building(name) SELECT 'Port Saint John' WHERE NOT EXISTS(SELECT 1 FROM building)");
  await q("INSERT INTO units(building_id,apartment,floor,position) SELECT (SELECT id FROM building),(f*100+p)::text,f,p FROM generate_series(1,12) f, generate_series(1,4) p ON CONFLICT DO NOTHING");
  assert.equal((await post('/api/residents/save', { name: 'Ana', apt: '101', phone: '5579999990000', active: true }, as('p'))).status, 403);
  assert.equal((await post('/api/residents/save', { name: 'Ana Lima', apt: '101', phone: '5579999990000', active: true }, as('s'))).status, 200);
  const res = await (await fetch(base + '/api/residents', { headers: as('p') })).json();
  ids.res = res[0].id; assert.equal(res[0].apt, '101');

  assert.equal((await upload('p', 'parcel-photos', Buffer.from('nao e imagem'), 'image/jpeg')).status, 422);
  assert.equal((await upload('p', 'receipt-signatures', png(false), 'image/png')).status, 422, 'assinatura em branco');
  assert.equal((await upload('s', 'parcel-photos', Buffer.from([0xff, 0xd8, 0xff, 1]), 'image/jpeg')).status, 403, 'síndico não envia');
  const ph = await (await upload('p', 'parcel-photos', Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]), 'image/jpeg')).json();
  const req1 = crypto.randomUUID();
  const body = { requestId: req1, residentId: ids.res, apt: '101', type: 'Encomenda', description: 'Caixa', sender: 'Amazon', tracking: 'BR123', notes: '', photo: ph.path };
  const reg = await (await post('/api/parcels/register', body, as('p'))).json();
  assert.match(reg.protocol, /^PSJ-\d{8}$/);
  assert.equal((await (await post('/api/parcels/register', body, as('p'))).json()).protocol, reg.protocol, 'idempotente');
  assert.equal((await post('/api/parcels/register', { ...body, requestId: crypto.randomUUID(), photo: '' }, as('p'))).status, 409, 'rastreio duplicado');
  assert.equal((await post('/api/parcels/register', body, as('s'))).status, 403);

  const page = await (await post('/api/parcels/page', { status: 'pending' }, as('s'))).json();
  assert.equal(page.rows.length, 1); ids.parcel = page.rows[0].id;
  assert.equal(page.rows[0].photo, `/api/files/parcel-photos/${ph.path}`);
  const foto = await fetch(base + page.rows[0].photo, { headers: as('s') });
  assert.equal(foto.status, 200); assert.equal(foto.headers.get('content-type'), 'image/jpeg');
  assert.equal((await fetch(base + page.rows[0].photo)).status, 401);
  assert.equal((await (await fetch(base + '/api/stats', { headers: as('p') })).json()).pending, 1);

  const sg = await (await upload('p', 'receipt-signatures', png(true), 'image/png')).json();
  assert.equal((await post('/api/withdrawals/complete', { requestId: crypto.randomUUID(), ids: [ids.parcel], receiver: 'Ana Lima', third: false, authorization: '', signature: sg.path }, as('s'))).status, 403);
  const w = await (await post('/api/withdrawals/complete', { requestId: crypto.randomUUID(), ids: [ids.parcel], receiver: 'Ana Lima', third: false, authorization: '', signature: sg.path }, as('p'))).json();
  const rc = await (await fetch(`${base}/api/receipts/${w.id}`, { headers: as('s') })).json();
  assert.equal(rc.receiver, 'Ana Lima'); assert.equal(rc.items.length, 1);
  assert.equal((await fetch(base + rc.signature, { headers: as('s') })).status, 200);
  assert.equal((await post('/api/withdrawals/complete', { requestId: crypto.randomUUID(), ids: [ids.parcel], receiver: 'X', third: false, authorization: '', signature: sg.path }, as('p'))).status, 400, 'item já retirado / assinatura já usada');

  const r2 = await (await post('/api/parcels/register', { ...body, requestId: crypto.randomUUID(), tracking: '', photo: '' }, as('p'))).json();
  const pend = (await (await post('/api/parcels/page', { status: 'pending' }, as('p'))).json()).rows[0];
  assert.equal((await post('/api/parcels/cancel', { id: pend.id, reason: '' }, as('p'))).status, 400);
  assert.equal((await post('/api/parcels/cancel', { id: pend.id, reason: 'Enviada por engano' }, as('p'))).status, 200);
  const hist = await (await post('/api/parcels/page', { history: true }, as('s'))).json();
  assert.deepEqual(hist.rows.map((r) => r.status).sort(), ['cancelled', 'done']); assert.ok(r2.protocol);
});
test('fluxo: leitor de etiqueta (IA simulada): desativado, permissões, validação e casamento com morador', flow, async () => {
  const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(64)]);
  const ler = (who, body = jpeg) => fetch(base + '/api/labels/extract', { method: 'POST', headers: { 'X-Portaria': '1', 'Content-Type': 'image/jpeg', ...as(who) }, body });
  await q("DELETE FROM residents WHERE name='Beatriz Nogueira'"); // o banco de teste acumula moradores de outras rodadas: nome único evita empate
  assert.equal((await post('/api/residents/save', { name: 'Beatriz Nogueira', apt: '102', phone: '5579999990001', active: true }, as('s'))).status, 200);
  const ana = (await q("SELECT id FROM residents WHERE name='Beatriz Nogueira'")).rows[0].id;
  delete process.env.ANTHROPIC_API_KEY;
  const off = await ler('p'); assert.equal(off.status, 501); assert.equal((await off.json()).code, 'LEITOR_DESATIVADO');
  process.env.ANTHROPIC_API_KEY = 'chave-de-teste';
  const real = globalThis.fetch;
  globalThis.fetch = async (u, o) => String(u).startsWith('https://api.anthropic.com/') ? { ok: true, json: async () => ({ content: [{ type: 'tool_use', input: { legivel: true, destinatario: 'BEATRIZ NOGUEIRA', apartamento: 'AP 102', remetente: 'Correios', rastreamento: 'br 123456789 br', descricao: 'Envelope', duvidosos: ['rastreamento'] } }] }) } : real(u, o);
  try {
    assert.equal((await ler('s')).status, 403);
    assert.equal((await ler('p', Buffer.from('não é imagem'))).status, 422);
    assert.equal((await fetch(base + '/api/labels/extract', { method: 'POST', headers: { 'X-Portaria': '1' }, body: jpeg })).status, 401);
    const r = await ler('p'); assert.equal(r.status, 200);
    const j = await r.json();
    assert.deepEqual([j.apt, j.residentId, j.sender, j.tracking, j.description, j.doubtful], ['102', ana, 'Correios', 'BR123456789BR', 'Envelope', ['tracking']]);
  } finally { globalThis.fetch = real; delete process.env.ANTHROPIC_API_KEY; }
});
test('fluxo: fila do WhatsApp real (reserve/ack) e reenvio', flow, async () => {
  const b = { Authorization: 'Bearer segredo-de-teste-123' };
  await post('/api/parcels/register', { requestId: crypto.randomUUID(), residentId: ids.res, apt: '101', type: 'Encomenda', description: 'Pacote', sender: 'ML', tracking: '', notes: '', photo: '' }, as('p'));
  const r = await (await post('/api/public/whatsapp/queue/reserve', { batch_size: 5, lease_seconds: 60 }, b)).json();
  assert.ok(r.items.length >= 1 && r.items[0].phone);
  const it = r.items[0];
  const fail = await post('/api/public/whatsapp/queue/ack', { id: it.id, lease_token: it.lease_token, status: 'failed', error_code: 'X', error_message: 'falhou' }, b);
  assert.equal(fail.status, 200);
  const pend = (await (await post('/api/parcels/page', { status: 'pending' }, as('p'))).json()).rows[0];
  assert.equal(pend.notification, 'falhou');
  assert.equal((await post('/api/parcels/resend', { id: pend.id }, as('p'))).status, 200);
  assert.equal((await post('/api/parcels/resend', { id: pend.id }, as('p'))).status, 400, 'já voltou para a fila');
});
test('fluxo: trocar a própria senha encerra as outras sessões; busca trata % como texto', flow, async () => {
  await login('m2', 'eric', 'senha-forte-1');
  assert.equal((await post('/api/auth/password', { current: 'senha-forte-1', next: 'senha-forte-2' }, as('m'))).status, 200);
  assert.equal((await fetch(base + '/api/residents', { headers: as('m') })).status, 200, 'sessão atual continua');
  assert.equal((await fetch(base + '/api/residents', { headers: as('m2') })).status, 401, 'outra sessão encerrada');
  assert.equal((await post('/api/auth/password', { current: 'senha-forte-2', next: 'senha-forte-1' }, as('m'))).status, 200);
  const todos = (await (await post('/api/parcels/page', { search: '' }, as('m'))).json()).count;
  assert.ok(todos > 0);
  assert.equal((await (await post('/api/parcels/page', { search: '%' }, as('m'))).json()).count, 0, '% não vira curinga');
});

test('fluxo: troca de senha, redefinição pelo admin e logout derrubam sessão', flow, async () => {
  assert.equal((await post('/api/auth/password', { current: 'errada', next: 'nova-senha-1' }, as('p'))).status, 403);
  assert.equal((await post('/api/auth/password', { current: 'porteiro-123', next: 'nova-senha-1' }, as('p'))).status, 200);
  assert.equal((await login('p', 'luiz', 'porteiro-123')).status, 401);
  assert.equal((await login('p', 'luiz', 'nova-senha-1')).status, 200);
  const luiz = (await (await fetch(base + '/api/users', { headers: as('s') })).json())[0];
  assert.equal((await post('/api/users/save', { id: luiz.id, name: 'Luiz', username: 'luiz', role: 'porteiro', active: true, password: 'reset-12345' }, as('s'))).status, 200);
  assert.equal((await fetch(base + '/api/residents', { headers: as('p') })).status, 401, 'sessão antiga encerrada');
  assert.equal((await login('p', 'luiz', 'reset-12345')).status, 200);
  await post('/api/auth/logout', {}, as('p'));
  assert.equal((await fetch(base + '/api/residents', { headers: as('p') })).status, 401);
  assert.equal((await post('/api/users/save', { id: luiz.id, name: 'Luiz', username: 'luiz', role: 'porteiro', active: false }, as('s'))).status, 200);
  assert.equal((await login('p', 'luiz', 'reset-12345')).status, 401, 'inativo não entra');
  assert.equal((await post('/api/building/signature', { value: 'x' }, as('s'))).status, 403);
  assert.equal((await post('/api/building/signature', { value: 'by: efcsys' }, as('m'))).status, 200);
});
