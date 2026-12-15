import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const sign = (secret, payload) => {
  const key = createHmac('sha256', secret).update('portaria-dry-run-v1').digest();
  return createHmac('sha256', key).update(payload).digest('base64url');
};
const eq = (a, b) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));
export const issueReceipt = (secret, id, lease, exp) => `${exp}.${sign(secret, `${id}.${lease}.${exp}`)}`;

// Dry-run nunca toca o banco: recibos assinados por HMAC derivado do token do bot.
export function handleDryRun(action, body, secret, now = Date.now()) {
  const b = body && typeof body === 'object' ? body : {};
  if (action === 'reserve') {
    const { batch_size: n, lease_seconds: s } = b;
    if (!Number.isInteger(n) || n < 1 || n > 20 || !Number.isInteger(s) || s < 30 || s > 600) return [400, { success: false, error: 'invalid_request' }];
    const id = randomUUID(), lease = randomUUID(), exp = now + s * 1000, until = new Date(exp).toISOString();
    return [200, { success: true, dry_run: true, reserved_until: until, items: [{ id, lease_token: lease, reserved_until: until, is_test: true, phone: null, message: null, attempts: 0, dedup_key: `dry-run:${id}`, test_receipt: issueReceipt(secret, id, lease, exp) }] }];
  }
  const ok = UUID.test(b.id) && UUID.test(b.lease_token) && typeof b.test_receipt === 'string' && b.test_receipt.length >= 10 && b.test_receipt.length <= 500 && b.status === 'failed' && b.error_code === 'TEST_MODE_NO_SEND' && typeof b.error_message === 'string' && b.error_message.trim();
  if (!ok) return [400, { success: false, error: 'dry_run_only_failed_test_mode_no_send' }];
  const [expRaw, sig] = b.test_receipt.split('.');
  const exp = Number(expRaw);
  if (!sig || !Number.isInteger(exp) || !eq(sign(secret, `${b.id}.${b.lease_token}.${exp}`), sig)) return [409, { success: false, error: 'test_receipt_invalid' }];
  if (now > exp) return [409, { success: false, error: 'test_receipt_expired' }];
  return [200, { success: true, dry_run: true, id: b.id, status: 'failed', error_code: 'TEST_MODE_NO_SEND' }];
}
