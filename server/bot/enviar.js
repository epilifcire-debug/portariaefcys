// Um ciclo da fila: reserva avisos, envia um a um (com pausa entre mensagens) e confirma cada resultado.
// Tudo é injetado para testar sem WhatsApp nem banco.
export async function processarFila({ reservar, confirmar, enviar, existe, pausa, lote = 5, lease = 120 }) {
  const itens = await reservar(lote, lease);
  let enviados = 0;
  for (const [i, it] of itens.entries()) {
    if (i > 0) await pausa();
    try {
      if (!it.phone || !it.message) { await confirmar({ id: it.id, lease_token: it.lease_token, status: 'failed', error_code: 'SEM_DADOS', error_message: 'Aviso sem telefone ou mensagem.' }); continue; }
      if (!(await existe(it.phone))) { await confirmar({ id: it.id, lease_token: it.lease_token, status: 'failed', error_code: 'NAO_TEM_WHATSAPP', error_message: 'O número não tem WhatsApp.' }); continue; }
      const messageId = await enviar(it.phone, it.message);
      await confirmar({ id: it.id, lease_token: it.lease_token, status: 'sent', external_message_id: messageId });
      enviados++;
    } catch (e) {
      await confirmar({ id: it.id, lease_token: it.lease_token, status: 'failed', error_code: 'ERRO_ENVIO', error_message: String(e.message ?? e).slice(0, 800) }).catch(() => {});
    }
  }
  return { reservados: itens.length, enviados };
}
