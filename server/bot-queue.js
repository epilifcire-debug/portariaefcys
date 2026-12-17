import { createHash, timingSafeEqual } from 'node:crypto';
import { handleDryRun } from './dry-run.js';
import { q } from './db.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const str = (v, max) => typeof v === 'string' && v.trim().length > 0 && v.length <= max;

function authorized(req) {
  const given = /^Bearer (.+)$/.exec(req.get('authorization') ?? '')?.[1];
  const secret = process.env.WHATSAPP_BOT_TOKEN;
  if (!given) return [401, { success: false, error: 'unauthorized' }];
  if (!secret) return [503, { success: false, error: 'integration_unavailable' }];
  const h = (v) => createHash('sha256').update(v).digest(); // mesmo tamanho sempre: não revela o tamanho do token
  return timingSafeEqual(h(secret), h(given)) ? null : [401, { success: false, error: 'unauthorized' }];
}

export const botQueue = (action) => async (req, res) => {
  res.set('Cache-Control', 'no-store');
  const send = ([code, body]) => res.status(code).json(body);
  const denied = authorized(req);
  if (denied) return send(denied);
  const b = req.body ?? {};
  if (req.get('x-queue-dry-run') === 'true') return send(handleDryRun(action, b, process.env.WHATSAPP_BOT_TOKEN));
  try {
    if (action === 'reserve') {
      const { batch_size: n, lease_seconds: s } = b;
      if (!Number.isInteger(n) || n < 1 || n > 20 || !Number.isInteger(s) || s < 30 || s > 600) return send([400, { success: false, error: 'invalid_request' }]);
      const { rows } = await q('SELECT * FROM portaria.reserve_notification_batch($1,$2,$3)', [n, s, req.get('x-queue-test-mode') === 'true']);
      return send([200, { success: true, reserved_until: rows[0]?.lease_until ?? null, items: rows.map((r) => ({ id: r.id, lease_token: r.lease_token, reserved_until: r.lease_until, phone: r.phone, message: r.message, dedup_key: r.dedup_key, attempts: r.attempts, is_test: r.is_test })) }]);
    }
    if (!UUID.test(b.id) || !UUID.test(b.lease_token)) return send([400, { success: false, error: 'invalid_request' }]);
    const sent = b.status === 'sent' && str(b.external_message_id, 250);
    const failed = b.status === 'failed' && str(b.error_code, 100) && str(b.error_message, 900);
    if (!sent && !failed) return send([400, { success: false, error: 'invalid_request' }]);
    const { rows } = await q('SELECT portaria.ack_notification($1,$2,$3,$4,$5,$6) AS r', [b.id, b.lease_token, b.status, sent ? b.external_message_id : '', failed ? b.error_code : '', failed ? b.error_message : '']);
    return send([rows[0].r?.success ? 200 : 409, rows[0].r]);
  } catch (e) { console.error('fila:', e.message); return send([503, { success: false, error: 'queue_unavailable' }]); }
};
