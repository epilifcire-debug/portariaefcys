export const UNITS = Array.from({ length: 12 }, (_, f) => [1, 2, 3, 4].map((p) => String((f + 1) * 100 + p))).flat();
export const ROLE_LABEL = { porteiro: 'Porteiro', sindico: 'Síndico', admin_master: 'Administrador Master' };
export const SEM_EMAIL = '@sem-email.efcsys.com';
export const fmtDate = (d) => new Date(d).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' });
export const newId = () => crypto.randomUUID();
export const wait = (ms) => new Promise((r) => setTimeout(r, ms));

export function phoneMask(v) {
  let d = String(v || '').replace(/\D/g, '');
  if (d.startsWith('55') && d.length > 11) d = d.slice(2); // valor salvo vem com DDI
  d = d.slice(0, 11);
  if (d.length <= 2) return d ? `(${d}` : '';
  if (d.length <= 6) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
  if (d.length <= 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
}
export const phoneValid = (v) => !v || [10, 11].includes(v.replace(/\D/g, '').length);

export const STATUS = {
  pending: { label: 'Aguardando retirada', cls: 'warn' },
  done: { label: 'Retirado', cls: 'ok' },
  cancelled: { label: 'Cancelado', cls: 'err' },
};
export function notifInfo(p) {
  if (p.notification === 'enviado') return { label: 'Aviso enviado', cls: 'ok' };
  if (!p.phone) return { label: 'Sem WhatsApp', cls: '' };
  if (p.status === 'cancelled') return { label: 'Aviso cancelado', cls: '' };
  if (p.notification === 'falhou') return { label: 'Aviso falhou', cls: 'err' };
  if (p.notification === 'processando') return { label: 'Enviando aviso', cls: 'warn' };
  return { label: 'Aviso pendente', cls: 'warn' };
}
export function mensagemAviso(type, name, apt) {
  const quem = type === 'Encomenda' ? 'Uma encomenda para você chegou à portaria do prédio' : 'Um item foi deixado para você na portaria do prédio';
  return `📦 Olá, ${name}! ${quem}, para o apartamento ${apt}, e está aguardando retirada.`;
}
