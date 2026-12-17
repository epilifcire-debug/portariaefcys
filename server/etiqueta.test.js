import test from 'node:test';
import assert from 'node:assert/strict';
import { apartamento, casar, interpretar, lerEtiqueta, rastreio } from './etiqueta.js';

const unidades = new Set(['101', '303', '1204']);
const gente = [
  { id: 'a', name: 'Ana Lima', apt: '101', active: true },
  { id: 'j', name: 'João Pereira', apt: '303', active: true },
  { id: 'j2', name: 'João Pereira Neto', apt: '1204', active: true },
  { id: 'x', name: 'Carlos Souza', apt: '303', active: false },
];

test('apartamento: acha a unidade no texto e ignora número que não existe', () => {
  assert.equal(apartamento('AP. 303 - BL A', unidades), '303');
  assert.equal(apartamento('Apto 1204', unidades), '1204');
  assert.equal(apartamento('CEP 49000-000 / 999', unidades), '');
});
test('rastreio: normaliza e recusa lixo', () => {
  assert.equal(rastreio('br 123456789 br'), 'BR123456789BR');
  assert.equal(rastreio('12'), '');
  assert.equal(rastreio('<script>'), '');
});
test('casar: tolera acento, ordem e um erro de leitura; ambíguo não escolhe', () => {
  assert.equal(casar('JOAO PEREIRA', gente.filter((m) => m.apt === '303')).id, 'j');
  assert.equal(casar('Ana  Lima', gente).id, 'a');
  assert.equal(casar('Joao Perera', gente.filter((m) => m.apt === '303')).id, 'j'); // um erro de leitura (Perera/Pereira)
  assert.equal(casar('Maria Souza', gente), null);
  assert.equal(casar('João Pereira', gente), null); // dois Joões Pereira em unidades diferentes
});
test('interpretar: deduz apartamento pelo nome, sugere o único morador e marca dúvidas', () => {
  const a = interpretar({ legivel: true, destinatario: 'Ana Lima', apartamento: '', remetente: 'Correios', rastreamento: 'BR1234567899BR', duvidosos: ['rastreamento'] }, unidades, gente);
  assert.deepEqual([a.apt, a.residentId, a.sender, a.tracking], ['101', 'a', 'Correios', 'BR1234567899BR']);
  assert.deepEqual(a.doubtful.sort(), ['apt', 'tracking']);
  const b = interpretar({ legivel: true, destinatario: '', apartamento: 'AP 101', duvidosos: [] }, unidades, gente); // nome ilegível, um morador só
  assert.deepEqual([b.apt, b.residentId, b.doubtful], ['101', 'a', ['residentId']]);
  const c = interpretar({ legivel: true, destinatario: 'Fulano', apartamento: '303', duvidosos: [] }, unidades, gente); // 303 tem um ativo e um inativo
  assert.equal(c.recipient, 'Fulano'); assert.equal(c.residentId, 'j');
  assert.equal(interpretar({ legivel: false, duvidosos: [] }, unidades, gente).legivel, false);
});
test('lerEtiqueta: sem chave desativa; com chave manda a foto e devolve a ferramenta', async () => {
  await assert.rejects(lerEtiqueta(Buffer.from('x'), 'image/jpeg', { key: '' }), { code: 'LEITOR_DESATIVADO' });
  let enviado;
  const f = async (url, o) => { enviado = { url, o: JSON.parse(o.body), h: o.headers }; return { ok: true, json: async () => ({ content: [{ type: 'tool_use', input: { legivel: true, duvidosos: [] } }] }) }; };
  assert.deepEqual(await lerEtiqueta(Buffer.from('foto'), 'image/png', { key: 'k', fetch: f }), { legivel: true, duvidosos: [] });
  assert.equal(enviado.url, 'https://api.anthropic.com/v1/messages');
  assert.equal(enviado.h['x-api-key'], 'k');
  assert.equal(enviado.o.messages[0].content[0].source.data, Buffer.from('foto').toString('base64'));
  assert.deepEqual(enviado.o.tool_choice, { type: 'tool', name: 'registrar_etiqueta' });
  await assert.rejects(lerEtiqueta(Buffer.from('x'), 'image/png', { key: 'k', fetch: async () => ({ ok: false, status: 529 }) }), /529/);
});
