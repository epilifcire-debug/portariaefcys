import { randomUUID } from 'node:crypto';
import { PNG_OK } from './png.js';
import { tx } from './db.js';

const isPng = (b) => b.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
const RULES = {
  'parcel-photos': { max: 5 * 1024 * 1024, mimes: { 'image/jpeg': (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff, 'image/png': isPng, 'image/webp': (b) => b.subarray(0, 4).toString() === 'RIFF' && b.subarray(8, 12).toString() === 'WEBP' } },
  'receipt-signatures': { max: 1024 * 1024, mimes: { 'image/png': PNG_OK } },
};
const EXT = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
export const BUCKETS = Object.keys(RULES);
// Tipo real da imagem pelos bytes (o cabeçalho Content-Type não é confiável); '' se não for JPEG/PNG/WebP.
export const tipoImagem = (b) => Object.entries(RULES['parcel-photos'].mimes).find(([, ok]) => ok(b))?.[0] ?? '';

// Confere tamanho e assinatura binária do arquivo e guarda no banco; devolve o path para as funções SQL finalizarem.
export async function saveUpload(userId, bucket, mime, buf) {
  const rule = RULES[bucket];
  if (!rule || !Buffer.isBuffer(buf) || !buf.length) return [400, { error: 'Arquivo inválido.' }];
  const base = (mime ?? '').split(';')[0].trim();
  if (buf.length > rule.max) return [413, { error: 'Arquivo grande demais.' }];
  if (!rule.mimes[base]?.(buf)) return [422, { error: bucket === 'receipt-signatures' ? 'A assinatura está vazia ou inválida. Assine de novo.' : 'A imagem não é válida. Escolha outra foto.' }];
  const path = `${userId}/${randomUUID()}.${EXT[base]}`;
  await tx(userId, async (c) => {
    await c.query('INSERT INTO stored_files(path,bucket,mime,bytes) VALUES($1,$2,$3,$4)', [path, bucket, base, buf]);
    await c.query('INSERT INTO private_uploads(path,bucket,owner_id,verified) VALUES($1,$2,$3,true)', [path, bucket, userId]);
  });
  return [200, { path }];
}
