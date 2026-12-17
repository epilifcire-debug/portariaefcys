// Dados DEMONSTRATIVOS, só para revisar layout e fluxos. Nada é enviado nem gravado fora desta aba.
import { UNITS, mensagemAviso, newId, wait } from '../lib/format.js';

const h = (n) => new Date(Date.now() - n * 36e5).toISOString();
const rabisco = 'data:image/svg+xml;utf8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="800" height="240"><rect width="800" height="240" fill="#fff"/><path d="M90 150 C 140 40, 190 60, 200 130 S 280 190, 330 90 S 420 60, 470 140 S 560 170, 700 80" fill="none" stroke="#302A26" stroke-width="5" stroke-linecap="round"/></svg>');

export function createDemo() {
  let me = null;
  const residents = [
    { id: 'r1', name: 'Marina Souza (demo)', apt: '101', phone: '5579988881111', active: true },
    { id: 'r2', name: 'Carlos Souza (demo)', apt: '101', phone: '5579988882222', active: true },
    { id: 'r3', name: 'Ana Lima (demo)', apt: '202', phone: '5579977773333', active: true },
    { id: 'r4', name: 'João Pereira (demo)', apt: '303', phone: '', active: true },
    { id: 'r5', name: 'Paula Reis (demo)', apt: '804', phone: '5579955555555', active: true },
    { id: 'r6', name: 'Rui Alves (demo)', apt: '1201', phone: '5579944446666', active: false },
  ];
  const users = [
    { id: 'u1', name: 'Eric Filipe', username: 'eric', email: 'eric@exemplo.com', role: 'admin_master', active: true },
    { id: 'u2', name: 'Roberto (demo)', username: 'roberto', email: 'sindico@exemplo.com', role: 'sindico', active: true },
    { id: 'u3', name: 'Luiz (demo)', username: 'luiz', email: '', role: 'porteiro', active: true },
    { id: 'u4', name: 'Edson (demo)', username: 'edson', email: '', role: 'porteiro', active: true },
  ];
  const mk = (n, p) => ({ id: 'p' + n, protocol: 'PSJ-' + String(n).padStart(8, '0'), notes: '', tracking: '', photo: '', cancellationReason: '', receiptId: null, status: 'pending', notification: 'enviado', ...p });
  const parcels = [
    mk(1, { type: 'Encomenda', description: 'Caixa média — Mercado Livre', sender: 'Mercado Livre', residentId: 'r1', name: 'Marina Souza (demo)', apt: '101', phone: '5579988881111', createdAt: h(2), officer: 'Luiz (demo)', tracking: 'BR123456789', notification: 'enviado' }),
    mk(2, { type: 'Item deixado por morador', description: 'Chave reserva', sender: 'Ana Lima', residentId: 'r3', name: 'Ana Lima (demo)', apt: '202', phone: '5579977773333', createdAt: h(5), officer: 'Luiz (demo)', notification: 'falhou' }),
    mk(3, { type: 'Encomenda', description: 'Envelope — Correios', sender: 'Correios', residentId: 'r4', name: 'João Pereira (demo)', apt: '303', phone: '', createdAt: h(1), officer: 'Edson (demo)', notification: 'pendente' }),
    mk(4, { type: 'Encomenda', description: 'Pacote Shopee', sender: 'Shopee', residentId: 'r5', name: 'Paula Reis (demo)', apt: '804', phone: '5579955555555', createdAt: h(30), officer: 'Luiz (demo)', status: 'done', receiptId: 'w1' }),
    mk(5, { type: 'Encomenda', description: 'Caixa pequena — Amazon', sender: 'Amazon', residentId: 'r5', name: 'Paula Reis (demo)', apt: '804', phone: '5579955555555', createdAt: h(30), officer: 'Luiz (demo)', status: 'done', receiptId: 'w1' }),
    mk(6, { type: 'Encomenda', description: 'Pacote sem identificação', sender: 'Desconhecido', residentId: 'r2', name: 'Carlos Souza (demo)', apt: '101', phone: '5579988882222', createdAt: h(50), officer: 'Edson (demo)', status: 'cancelled', cancellationReason: 'Entregue no prédio errado', notification: 'falhou' }),
  ];
  const receipts = { w1: { id: 'w1', apt: '804', receiver: 'Paula Reis (demo)', third: false, authorization: '', signature: rabisco, date: h(26), officer: 'Luiz (demo)', items: [parcels[3], parcels[4]].map((p) => ({ id: p.id, protocol: p.protocol, description: p.description })) } };
  const building = { name: 'Port Saint John', signature: 'by: efcsys' };
  const needRole = (...r) => { if (!me || !r.includes(me.role)) throw new Error('Você não tem permissão para esta ação.'); };
  const today = (iso) => new Date(iso).toDateString() === new Date().toDateString();

  return {
    demo: true,
    async session() { return me; },
    onSignedOut() { return () => {}; },
    async login() { throw new Error('No preview, use os botões de perfil.'); },
    async demoLogin(role) { me = users.find((u) => u.role === role); return me; },
    async logout() { me = null; },
    async whatsapp() { await wait(300); return { status: 'aguardando_qr', phone: '', qr: '', fila: { pendente: 1, falhou: 1, enviado: 1 } }; },
    async changePassword() { await wait(300); },
    async units() { return UNITS; },
    async residents() { await wait(250); return residents.map((r) => ({ ...r })); },
    async stats() {
      return { pending: parcels.filter((p) => p.status === 'pending').length, receivedToday: parcels.filter((p) => today(p.createdAt)).length, withdrawnToday: parcels.filter((p) => p.status === 'done' && today(receipts[p.receiptId]?.date)).length };
    },
    async pendingByUnit() { const m = {}; parcels.filter((p) => p.status === 'pending').forEach((p) => { m[p.apt] = (m[p.apt] || 0) + 1; }); return m; },
    async parcelPage({ offset = 0, limit = 20, search = '', status = 'all', type = 'all', apt = '', start = '', end = '', history = false }) {
      await wait(300);
      const q = search.toLowerCase();
      const dia = (iso) => new Date(iso).toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });
      const f = parcels.filter((p) =>
        (!q || [p.name, p.apt, p.protocol].some((x) => x.toLowerCase().includes(q))) &&
        (status === 'all' || p.status === status) && (type === 'all' || p.type === type) && (!apt || p.apt === apt) &&
        (!start || dia(p.createdAt) >= start) && (!end || dia(p.createdAt) <= end) && (!history || p.status !== 'pending'));
      f.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      const c = (s) => f.filter((p) => p.status === s).length;
      return { rows: f.slice(offset, offset + limit).map((p) => ({ ...p, message: mensagemAviso(p.type, p.name, p.apt) })), count: f.length, summary: { pending: c('pending'), done: c('done'), cancelled: c('cancelled') } };
    },
    async registerParcel(d) {
      needRole('porteiro', 'admin_master'); await wait(400);
      const r = residents.find((x) => x.id === d.residentId && x.active && x.apt === d.apt);
      if (!r) throw new Error('Morador ou apartamento inválido');
      if (d.tracking && parcels.some((p) => p.tracking && p.tracking.toLowerCase() === d.tracking.trim().toLowerCase())) throw new Error('Este rastreamento já foi cadastrado.');
      const n = parcels.length + 1, p = mk(n, { type: d.type, description: d.description, sender: d.sender, residentId: r.id, name: r.name, apt: r.apt, phone: r.phone, tracking: d.tracking.trim(), notes: d.notes, photo: d.photoFile ? URL.createObjectURL(d.photoFile) : '', createdAt: new Date().toISOString(), officer: me.name, notification: r.phone ? (Math.random() > 0.25 ? 'enviado' : 'falhou') : 'pendente' });
      parcels.push(p);
      return { protocol: p.protocol, notification: p.notification };
    },
    async cancelParcel(id, reason) {
      needRole('porteiro', 'admin_master'); await wait(250);
      const p = parcels.find((x) => x.id === id);
      if (!p || p.status !== 'pending') throw new Error('Item não está pendente');
      if (!reason.trim()) throw new Error('Informe o motivo');
      p.status = 'cancelled'; p.cancellationReason = reason.trim();
    },
    async resendNotification(id) {
      needRole('porteiro', 'admin_master'); await wait(250);
      const p = parcels.find((x) => x.id === id);
      if (!p || p.notification !== 'falhou' || !p.phone) throw new Error('Aviso não pode ser reenviado');
      p.notification = 'pendente'; setTimeout(() => { p.notification = 'enviado'; }, 1500); // simulado: nenhuma mensagem real
    },
    async completeWithdrawal({ ids, receiver, third, authorization, signature }) {
      needRole('porteiro', 'admin_master'); await wait(450);
      const sel = ids.map((i) => parcels.find((p) => p.id === i));
      if (sel.some((p) => !p || p.status !== 'pending') || new Set(sel.map((p) => p.apt)).size !== 1) throw new Error('Itens já retirados, cancelados ou de unidades diferentes');
      const id = 'w' + (Object.keys(receipts).length + 1);
      receipts[id] = { id, apt: sel[0].apt, receiver: receiver.trim(), third, authorization: authorization.trim(), signature, date: new Date().toISOString(), officer: me.name, items: sel.map((p) => ({ id: p.id, protocol: p.protocol, description: p.description })) };
      sel.forEach((p) => { p.status = 'done'; p.receiptId = id; });
      return id;
    },
    async getReceipt(id) { await wait(200); return receipts[id]; },
    async saveResident(d) {
      needRole('sindico', 'admin_master'); await wait(250);
      const row = { id: d.id || newId(), name: d.name.trim(), apt: d.apt, phone: d.phone.replace(/\D/g, '') ? '55' + d.phone.replace(/\D/g, '') : '', active: d.active };
      const i = residents.findIndex((r) => r.id === row.id); if (i >= 0) residents[i] = row; else residents.push(row);
    },
    async users() { needRole('sindico', 'admin_master'); await wait(250); return users.filter((u) => me.role === 'admin_master' || u.role === 'porteiro').map((u) => ({ ...u })); },
    async saveUser(d) {
      needRole('sindico', 'admin_master'); await wait(300);
      if (me.role === 'sindico' && d.role !== 'porteiro') throw new Error('O síndico só pode gerenciar porteiros.');
      if (users.some((u) => u.username === d.username && u.id !== d.id)) throw new Error('Este nome de usuário já está em uso.');
      const row = { id: d.id || newId(), name: d.name.trim(), username: d.username, email: d.email, role: d.role, active: d.active };
      const i = users.findIndex((u) => u.id === row.id); if (i >= 0) users[i] = row; else users.push(row);
    },
    async building() { return { ...building }; },
    async saveSignature(v) { needRole('admin_master'); await wait(200); building.signature = v.trim(); },
    async extractLabel() { // simulação para o preview: no app real a IA lê a foto
      await wait(900);
      const m = residents.find((r) => r.apt === '303');
      return { legivel: true, simulado: true, recipient: 'Joao Pereira', apt: '303', residentId: m.id, sender: 'Mercado Livre', tracking: 'ML123456789BR', description: 'Caixa média', doubtful: ['tracking'] };
    },
  };
}
