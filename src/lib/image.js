// Reduz fotos de celular antes do envio (limite do servidor: 5 MiB).
export async function shrink(file, max = 1600, quality = 0.82) {
  if (!file.type.startsWith('image/')) throw new Error('Escolha uma imagem (PNG, JPEG ou WebP).');
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  return new Promise((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error('Não foi possível ler a imagem.'))), 'image/jpeg', quality));
}
