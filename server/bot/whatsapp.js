import makeWASocket, { DisconnectReason, fetchLatestBaileysVersion } from '@whiskeysockets/baileys';
import pino from 'pino';
import { q } from '../db.js';
import { limparSessao, usePgAuthState } from './auth-state.js';
import { processarFila } from './enviar.js';

const estado = (status, qr = null, phone = null) => q('UPDATE whatsapp_state SET status=$1, qr=$2, phone=$3, updated_at=now() WHERE id=1', [status, qr, phone]).catch(() => {});
const dorme = (ms) => new Promise((r) => setTimeout(r, ms));
const sorteio = (a, b) => a + Math.random() * (b - a);

// Envio só liga com SEND_ENABLED=true; sem isso o bot apenas mantém a conexão (para ler o QR) e não toca na fila.
export async function startBot() {
  const enviarLigado = process.env.SEND_ENABLED === 'true';
  let sock, timer, parando = false;

  async function conectar() {
    const { state, saveCreds } = await usePgAuthState();
    const { version } = await fetchLatestBaileysVersion().catch(() => ({ version: undefined }));
    sock = makeWASocket({ version, auth: state, logger: pino({ level: 'silent' }), printQRInTerminal: false, markOnlineOnConnect: false, syncFullHistory: false });
    sock.ev.on('creds.update', saveCreds);
    sock.ev.on('connection.update', async ({ connection, qr, lastDisconnect }) => {
      if (qr) await estado('aguardando_qr', qr);
      if (connection === 'open') { await estado('conectado', null, sock.user?.id?.split(':')[0]?.split('@')[0] ?? null); console.log('WhatsApp conectado'); }
      if (connection === 'close') {
        clearInterval(timer);
        const code = lastDisconnect?.error?.output?.statusCode;
        await estado('desconectado');
        if (parando) return;
        if (code === DisconnectReason.loggedOut) { await limparSessao(); console.log('Sessão encerrada pelo celular; gerando novo QR'); }
        setTimeout(() => conectar().catch((e) => console.error('reconexão:', e.message)), 5000);
      }
    });
    if (enviarLigado) timer = setInterval(ciclo, 10_000);
  }

  let rodando = false;
  async function ciclo() {
    if (rodando || sock?.ws?.isOpen === false) return;
    rodando = true;
    try {
      await processarFila({
        reservar: async (n, s) => (await q('SELECT * FROM public.reserve_notification_batch($1,$2,false)', [n, s])).rows,
        confirmar: (b) => q('SELECT public.ack_notification($1,$2,$3,$4,$5,$6)', [b.id, b.lease_token, b.status, b.external_message_id ?? '', b.error_code ?? '', b.error_message ?? '']),
        existe: async (phone) => (await sock.onWhatsApp(`${phone}@s.whatsapp.net`))?.[0]?.exists === true,
        enviar: async (phone, text) => (await sock.sendMessage(`${phone}@s.whatsapp.net`, { text })).key.id,
        pausa: () => dorme(sorteio(3000, 7000)),
      });
    } catch (e) { console.error('ciclo da fila:', e.message); } finally { rodando = false; }
  }

  await conectar();
  console.log(`Bot WhatsApp iniciado (envio ${enviarLigado ? 'LIGADO' : 'desligado'})`);
  return () => { parando = true; clearInterval(timer); sock?.end?.(undefined); };
}
