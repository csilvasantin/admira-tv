// Decodificador GIF mínimo para el gemelo de la taza (fotogramas 32×16).
// Devuelve cada fotograma ya compuesto sobre el lienzo lógico, en RGBA.
export function decodeGif(input) {
  const d = input instanceof Uint8Array ? input : new Uint8Array(input);
  if (d.length < 13 || String.fromCharCode(...d.subarray(0, 3)) !== 'GIF') throw new Error('No es un GIF');
  const width = d[6] | d[7] << 8, height = d[8] | d[9] << 8;
  if (!width || !height || width > 256 || height > 256) throw new Error('Tamaño de GIF no admitido');
  let p = 13, globalTable = null;
  if (d[10] & 0x80) { const n = 3 << ((d[10] & 7) + 1); globalTable = d.subarray(p, p + n); p += n; }
  const frames = [], canvas = new Uint8ClampedArray(width * height * 4);
  let delay = 100, transparent = -1, disposal = 0;
  const blocks = () => { const parts = []; let total = 0; for (;;) { const n = d[p++]; if (!n || p > d.length) break; parts.push(d.subarray(p, p + n)); total += n; p += n; } const out = new Uint8Array(total); let o = 0; for (const part of parts) { out.set(part, o); o += part.length; } return out; };
  while (p < d.length && frames.length < 400) {
    const kind = d[p++];
    if (kind === 0x3b) break;
    if (kind === 0x21) {
      const label = d[p++];
      if (label === 0xf9) { const flags = d[p + 1]; disposal = flags >> 2 & 7; delay = (d[p + 2] | d[p + 3] << 8) * 10; transparent = flags & 1 ? d[p + 4] : -1; }
      blocks();
      continue;
    }
    if (kind !== 0x2c) break;
    const x = d[p] | d[p + 1] << 8, y = d[p + 2] | d[p + 3] << 8, w = d[p + 4] | d[p + 5] << 8, h = d[p + 6] | d[p + 7] << 8, flags = d[p + 8];
    p += 9;
    let table = globalTable;
    if (flags & 0x80) { const n = 3 << ((flags & 7) + 1); table = d.subarray(p, p + n); p += n; }
    const minCode = d[p++], pixels = lzw(minCode, blocks(), w * h), before = disposal === 3 ? canvas.slice() : null;
    const rows = flags & 0x40 ? interlaced(h) : null;
    for (let j = 0; j < h; j++) {
      const row = rows ? rows[j] : j;
      for (let i = 0; i < w; i++) {
        const index = pixels[j * w + i];
        if (index === transparent || !table) continue;
        const px = x + i, py = y + row;
        if (px >= width || py >= height) continue;
        const o = (py * width + px) * 4;
        canvas[o] = table[index * 3]; canvas[o + 1] = table[index * 3 + 1]; canvas[o + 2] = table[index * 3 + 2]; canvas[o + 3] = 255;
      }
    }
    frames.push({ rgba: canvas.slice(), delay: Math.max(40, delay || 100) });
    if (disposal === 2) for (let j = y; j < Math.min(height, y + h); j++) canvas.fill(0, (j * width + x) * 4, (j * width + Math.min(width, x + w)) * 4);
    else if (before) canvas.set(before);
    delay = 100; transparent = -1; disposal = 0;
  }
  if (!frames.length) throw new Error('GIF sin fotogramas');
  return { width, height, frames };
}

function interlaced(h) {
  const rows = [];
  for (const [start, step] of [[0, 8], [4, 8], [2, 4], [1, 2]]) for (let r = start; r < h; r += step) rows.push(r);
  return rows;
}

function lzw(minCode, data, size) {
  const out = new Uint8Array(size), clear = 1 << minCode, end = clear + 1;
  const prefix = new Int16Array(4096), suffix = new Uint8Array(4096), stack = new Uint8Array(4097);
  let codeSize = minCode + 1, mask = (1 << codeSize) - 1, next = end + 1, old = -1, first = 0, bits = 0, buffer = 0, o = 0, top = 0;
  for (let i = 0; i < clear; i++) suffix[i] = i;
  for (let i = 0; i < data.length && o < size;) {
    while (bits < codeSize && i < data.length) { buffer |= data[i++] << bits; bits += 8; }
    if (bits < codeSize) break;
    let code = buffer & mask; buffer >>= codeSize; bits -= codeSize;
    if (code === clear) { codeSize = minCode + 1; mask = (1 << codeSize) - 1; next = end + 1; old = -1; continue; }
    if (code === end) break;
    if (old === -1) { out[o++] = suffix[code]; old = code; first = code; continue; }
    const incoming = code;
    if (code >= next) { stack[top++] = first; code = old; }
    while (code >= clear) { stack[top++] = suffix[code]; code = prefix[code]; }
    first = suffix[code]; stack[top++] = first;
    while (top && o < size) out[o++] = stack[--top];
    top = 0;
    if (next < 4096) { prefix[next] = old; suffix[next] = first; next++; if ((next & mask) === 0 && next < 4096) { codeSize++; mask = (1 << codeSize) - 1; } }
    old = incoming;
  }
  return out;
}
