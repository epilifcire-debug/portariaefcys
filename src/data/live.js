// Dados reais: API própria (Express) sobre o Postgres da Shard. Sessão por cookie httpOnly.
import { UNITS } from '../lib/format.js';
import { shrink } from '../lib/image.js';

const friendly = (m = '') => (/Failed to fetch|NetworkError/i.test(m) ? 'Sem conexão com o servidor. Tente novamente.' : m);
let onOut = () => {};

async function req(method, path, body, raw) {
  const headers = { 'X-Portaria': '1' };
  if (!raw) headers['Content-Type'] = 'application/json';
  else headers['Content-Type'] = raw.type; // blob: o tipo vai no cabeçalho
  let r;
  try { r = await fetch(path, { method, headers, credentials: 'same-origin', body: raw ? raw : body === undefined ? undefined : JSON.stringify(body) }); }
  catch { throw new Error(friendly('Failed to fetch')); }
  const j = await r.json().catch(() => ({}));
  if (r.status === 401 && !path.startsWith('/api/auth/')) onOut();
  if (!r.ok) throw Object.assign(new Error(j.error || 'Não foi possível concluir a operação.'), { code: j.code });
  return j;
}
const get = (p) => req('GET', p);
const post = (p, b = {}) => req('POST', p, b);
const upload = async (blob, bucket) => (await req('POST', `/api/uploads/${bucket}`, undefined, blob)).path;

export function createLive() {
  return {
    demo: false,
    async session() { try { return (await get('/api/auth/session')).user; } catch { return null; } },
    onSignedOut(cb) { onOut = cb; return () => { onOut = () => {}; }; },
    onRecovery() { return () => {}; },
    async login(identifier, password) { return (await post('/api/auth/login', { identifier, password })).user; },
    async logout() { await post('/api/auth/logout').catch(() => {}); },
    async changePassword(current, next) { await post('/api/auth/password', { current, next }); },
    async units() { return UNITS; },
    residents: () => get('/api/residents'),
    stats: () => get('/api/stats'),
    pendingByUnit: () => get('/api/pending-by-unit'),
    parcelPage: (f) => post('/api/parcels/page', f),
    async registerParcel(d) {
      const photo = d.photoFile ? await upload(await shrink(d.photoFile), 'parcel-photos') : '';
      return post('/api/parcels/register', { requestId: d.requestId, residentId: d.residentId, apt: d.apt, type: d.type, description: d.description, sender: d.sender, tracking: d.tracking, notes: d.notes, photo });
    },
    cancelParcel: (id, reason) => post('/api/parcels/cancel', { id, reason }),
    resendNotification: (id) => post('/api/parcels/resend', { id }),
    async completeWithdrawal({ requestId, ids, receiver, third, authorization, signature }) {
      const path = await upload(await (await fetch(signature)).blob(), 'receipt-signatures');
      return (await post('/api/withdrawals/complete', { requestId, ids, receiver, third, authorization, signature: path })).id;
    },
    getReceipt: (id) => get(`/api/receipts/${id}`),
    saveResident(d) {
      const digits = d.phone.replace(/\D/g, '');
      return post('/api/residents/save', { id: d.id, name: d.name, apt: d.apt, phone: digits ? '55' + digits : '', active: d.active });
    },
    users: () => get('/api/users'),
    saveUser: (d) => post('/api/users/save', d),
    building: () => get('/api/building'),
    saveSignature: (v) => post('/api/building/signature', { value: v }),
    whatsapp: () => get('/api/whatsapp'),
    async extractLabel(file) { return req('POST', '/api/labels/extract', undefined, await shrink(file, 1568, 0.9)); }, // 1568 px: tamanho em que a IA lê melhor
  };
}
