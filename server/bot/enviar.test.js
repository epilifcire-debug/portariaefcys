import test from 'node:test';
import assert from 'node:assert/strict';
import { processarFila } from './enviar.js';

const base = (itens) => {
  const log = { acks: [], enviados: [] };
  return { log, args: {
    reservar: async () => itens, pausa: async () => {},
    confirmar: async (b) => { log.acks.push(b); },
    existe: async (p) => p !== '5500000000000',
    enviar: async (p, t) => { if (t === 'BOOM') throw new Error('socket fechado'); log.enviados.push([p, t]); return `ID-${log.enviados.length}`; },
  } };
};
const it = (id, phone, message) => ({ id, lease_token: `L${id}`, phone, message });

test('envia, confirma sent com o id da mensagem', async () => {
  const { log, args } = base([it(1, '5579999990000', 'Olá')]);
  assert.deepEqual(await processarFila(args), { reservados: 1, enviados: 1 });
  assert.deepEqual(log.enviados, [['5579999990000', 'Olá']]);
  assert.deepEqual(log.acks[0], { id: 1, lease_token: 'L1', status: 'sent', external_message_id: 'ID-1' });
});
test('número sem WhatsApp, sem dados e erro de envio viram failed sem derrubar o lote', async () => {
  const { log, args } = base([it(1, '5500000000000', 'a'), it(2, null, 'b'), it(3, '5579999990000', 'BOOM'), it(4, '5579999990000', 'ok')]);
  assert.deepEqual(await processarFila(args), { reservados: 4, enviados: 1 });
  assert.deepEqual(log.acks.map((a) => [a.id, a.status, a.error_code]), [[1, 'failed', 'NAO_TEM_WHATSAPP'], [2, 'failed', 'SEM_DADOS'], [3, 'failed', 'ERRO_ENVIO'], [4, 'sent', undefined]]);
});
test('fila vazia não faz nada; pausa só entre mensagens', async () => {
  let pausas = 0;
  const { args } = base([it(1, '5579999990000', 'a'), it(2, '5579999990000', 'b')]);
  await processarFila({ ...args, pausa: async () => { pausas++; } });
  assert.equal(pausas, 1);
  assert.deepEqual(await processarFila({ ...args, reservar: async () => [] }), { reservados: 0, enviados: 0 });
});
