import { decode } from 'fast-png';

// Assinatura: PNG RGBA 800x240 com ao menos um pixel de tinta (alfa > 0).
export function PNG_OK(buf) {
  try {
    const img = decode(buf);
    if (img.width !== 800 || img.height !== 240 || img.channels !== 4 || img.depth !== 8) return false;
    for (let i = 3; i < img.data.length; i += 4) if (img.data[i] > 0) return true;
    return false;
  } catch { return false; }
}
