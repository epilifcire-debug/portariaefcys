import { timingSafeEqual } from 'node:crypto';
import { handleDryRun } from './dry-run.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const str = (v, max) => typeof v === 'string' && v.trim().length > 0 && v.length <= max;

function authorized(req) {
  const given = /^Bearer (.+)$/.exec(req.get('authorization') ?? '')?.[1];
  const secret = process.env.WHATSAPP_BOT_TOKEN;
  if (!given) return [401, { success: false, error: 'unauthorized' }];
  if (!secret) return [503, { success: false, error: 'integration_unavailable' }];
  const a = Buffer.from(secret), b = Buffer.from(given);
  return a.length === b.length && timingSafeEqual(a, b) ? null : [401, { success: false, error: 'unauthorized' }];
}

export const botQueue = (admin, action) => async (req, res) => {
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
      const { data, error } = await admin().rpc('reserve_notification_batch', { _batch_size: n, _lease_seconds: s, _test_only: req.get('x-queue-test-mode') === 'true' });
      if (error) return send([503, { success: false, error: 'queue_unavailable' }]);
      return send([200, { success: true, reserved_until: data?.[0]?.lease_until ?? null, items: (data ?? []).map((q) => ({ id: q.id, lease_token: q.lease_token, reserved_until: q.lease_until, phone: q.phone, message: q.message, dedup_key: q.dedup_key, attempts: q.attempts, is_test: q.is_test })) }]);
    }
    if (!UUID.test(b.id) || !UUID.test(b.lease_token)) return send([400, { success: false, error: 'invalid_request' }]);
    const sent = b.status === 'sent' && str(b.external_message_id, 250);
    const failed = b.status === 'failed' && str(b.error_code, 100) && str(b.error_message, 900);
    if (!sent && !failed) return send([400, { success: false, error: 'invalid_request' }]);
    const { data, error } = await admin().rpc('ack_notification', { _id: b.id, _lease_token: b.lease_token, _status: b.status, _external_message_id: sent ? b.external_message_id : '', _error_code: failed ? b.error_code : '', _error_message: failed ? b.error_message : '' });
    if (error) return send([503, { success: false, error: 'queue_unavailable' }]);
    return send([data?.success ? 200 : 409, data]);
  } catch { return send([503, { success: false, error: 'queue_unavailable' }]); }
};
