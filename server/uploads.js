import { PNG_OK } from './png.js';

const RULES = {
  'parcel-photos': { max: 5 * 1024 * 1024, mimes: { 'image/jpeg': (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff, 'image/png': (b) => b.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])), 'image/webp': (b) => b.subarray(0, 4).toString() === 'RIFF' && b.subarray(8, 12).toString() === 'WEBP' } },
  'receipt-signatures': { max: 1024 * 1024, mimes: { 'image/png': PNG_OK } },
};
const EXT = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };

// Cria o registro que autoriza o upload do navegador (a policy do Storage exige essa linha).
export async function prepareUpload(admin, user, { bucket, mime, size }) {
  const rule = RULES[bucket];
  if (!rule || !rule.mimes[mime] || !Number.isInteger(size) || size < 1 || size > rule.max) return [400, { error: 'Arquivo inválido ou grande demais.' }];
  const path = `${user.id}/${crypto.randomUUID()}.${EXT[mime]}`;
  const { error } = await admin.from('private_uploads').insert({ path, bucket, owner_id: user.id });
  return error ? [500, { error: 'Não foi possível preparar o envio.' }] : [200, { path }];
}

// Baixa o arquivo enviado, confere assinatura binária e só então marca como verificado.
export async function verifyUpload(admin, user, { path }) {
  if (typeof path !== 'string') return [400, { error: 'Envio inválido.' }];
  const { data: row } = await admin.from('private_uploads').select('bucket,owner_id,verified,finalized').eq('path', path).maybeSingle();
  if (!row || row.owner_id !== user.id || row.finalized) return [404, { error: 'Envio não encontrado.' }];
  const { data: blob, error } = await admin.storage.from(row.bucket).download(path);
  if (error || !blob) return [409, { error: 'O arquivo ainda não chegou ao servidor. Tente de novo.' }];
  const buf = Buffer.from(await blob.arrayBuffer());
  const rule = RULES[row.bucket];
  if (buf.length > rule.max || !Object.values(rule.mimes).some((ok) => ok(buf))) {
    await admin.storage.from(row.bucket).remove([path]);
    return [422, { error: row.bucket === 'receipt-signatures' ? 'A assinatura está vazia ou inválida. Assine de novo.' : 'A imagem não é válida. Escolha outra foto.' }];
  }
  await admin.from('private_uploads').update({ verified: true }).eq('path', path);
  return [200, { ok: true }];
}
