import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';

process.env.WHATSAPP_BOT_TOKEN = 'segredo-de-teste-123';
const { app } = await import('./index.js');
const srv = app.listen(0); await once(srv, 'listening');
const base = `http://127.0.0.1:${srv.address().port}`;
const post = (p, body, h = {}) => fetch(base + p, { method: 'POST', headers: { 'Content-Type': 'application/json', ...h }, body: JSON.stringify(body) });
const bot = { Authorization: 'Bearer segredo-de-teste-123', 'X-Queue-Dry-Run': 'true' };
test.after(() => srv.close());

test('health', async () => assert.equal((await fetch(base + '/health')).status, 200));
test('bot sem token -> 401', async () => assert.equal((await post('/api/public/whatsapp/queue/reserve', { batch_size: 1, lease_seconds: 60 })).status, 401));
test('bot token errado -> 401', async () => assert.equal((await post('/api/public/whatsapp/queue/reserve', { batch_size: 1, lease_seconds: 60 }, { Authorization: 'Bearer x' })).status, 401));
test('dry-run reserve -> ack failed ok, sent recusado', async () => {
  const r = await (await post('/api/public/whatsapp/queue/reserve', { batch_size: 1, lease_seconds: 60 }, bot)).json();
  const it = r.items[0];
  assert.equal(it.phone, null);
  const ack = { id: it.id, lease_token: it.lease_token, test_receipt: it.test_receipt, status: 'failed', error_code: 'TEST_MODE_NO_SEND', error_message: 'teste' };
  assert.equal((await post('/api/public/whatsapp/queue/ack', ack, bot)).status, 200);
  assert.equal((await post('/api/public/whatsapp/queue/ack', { ...ack, test_receipt: it.test_receipt + 'x' }, bot)).status, 409);
  assert.equal((await post('/api/public/whatsapp/queue/ack', { ...ack, status: 'sent' }, bot)).status, 400);
});
test('lote inválido -> 400', async () => assert.equal((await post('/api/public/whatsapp/queue/reserve', { batch_size: 99, lease_seconds: 60 }, bot)).status, 400));
test('login sem config -> 503, sem corpo -> 400', async () => {
  assert.equal((await post('/api/auth/login', {})).status, 400);
  assert.equal((await post('/api/auth/login', { identifier: 'eric', password: 'x' })).status, 503);
});
test('rotas protegidas sem token -> 401', async () => assert.equal((await post('/api/uploads/prepare', {})).status, 401));
