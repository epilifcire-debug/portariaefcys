import { BufferJSON, initAuthCreds, proto } from '@whiskeysockets/baileys';
import { q } from '../db.js';

// Sessão do Baileys no Postgres (sobrevive a deploy e reinício, sem precisar de disco).
const ler = async (key) => { const { rows } = await q('SELECT value FROM whatsapp_auth WHERE key=$1', [key]); return rows[0] ? JSON.parse(rows[0].value, BufferJSON.reviver) : null; };
const gravar = (key, v) => q('INSERT INTO whatsapp_auth(key,value) VALUES($1,$2) ON CONFLICT(key) DO UPDATE SET value=excluded.value, updated_at=now()', [key, JSON.stringify(v, BufferJSON.replacer)]);
const apagar = (key) => q('DELETE FROM whatsapp_auth WHERE key=$1', [key]);
export const limparSessao = () => q('DELETE FROM whatsapp_auth');

export async function usePgAuthState() {
  const creds = (await ler('creds')) ?? initAuthCreds();
  return {
    state: {
      creds,
      keys: {
        get: async (type, ids) => {
          const out = {};
          await Promise.all(ids.map(async (id) => {
            let v = await ler(`${type}-${id}`);
            if (type === 'app-state-sync-key' && v) v = proto.Message.AppStateSyncKeyData.fromObject(v);
            out[id] = v;
          }));
          return out;
        },
        set: async (data) => {
          for (const type of Object.keys(data)) for (const id of Object.keys(data[type])) {
            const v = data[type][id];
            await (v ? gravar(`${type}-${id}`, v) : apagar(`${type}-${id}`));
          }
        },
      },
    },
    saveCreds: () => gravar('creds', creds),
  };
}
