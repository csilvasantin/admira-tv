// Renderizador 480x800 PNG indexado (4 colores BWRY: negro, blanco, rojo, amarillo)
// para la pantalla de tinta electrónica SY11-ab de admira.tv.
import { FONTS } from './_font.js';

export const WIDTH = 480;
export const HEIGHT = 800;

export const BLACK = 0;
export const WHITE = 1;
export const RED = 2;
export const YELLOW = 3;

const PALETTE_RGB = [
  [0, 0, 0],
  [255, 255, 255],
  [255, 0, 0],
  [255, 255, 0],
];

const glyphCache = new WeakMap();

function decodeGlyph(font, ch) {
  let map = glyphCache.get(font);
  if (!map) { map = new Map(); glyphCache.set(font, map); }
  if (map.has(ch)) return map.get(ch);
  const raw = font.glyphs[ch] || font.glyphs['?'] || font.glyphs[' '];
  const [adv, ox, oy, w, h, b64] = raw;
  let bytes = null;
  if (b64) {
    const bin = atob(b64);
    bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  }
  const decoded = { adv, ox, oy, w, h, bytes };
  map.set(ch, decoded);
  return decoded;
}

export class Canvas {
  constructor(w = WIDTH, h = HEIGHT, bg = WHITE) {
    this.w = w;
    this.h = h;
    this.px = new Uint8Array(w * h);
    this.px.fill(bg);
  }

  set(x, y, c) {
    x = x | 0; y = y | 0;
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    this.px[y * this.w + x] = c;
  }

  rect(x, y, w, h, c) {
    const x0 = Math.max(0, x | 0), y0 = Math.max(0, y | 0);
    const x1 = Math.min(this.w, (x + w) | 0), y1 = Math.min(this.h, (y + h) | 0);
    for (let yy = y0; yy < y1; yy++) {
      this.px.fill(c, yy * this.w + x0, yy * this.w + x1);
    }
  }

  strokeRect(x, y, w, h, t, c) {
    this.rect(x, y, w, t, c);
    this.rect(x, y + h - t, w, t, c);
    this.rect(x, y, t, h, c);
    this.rect(x + w - t, y, t, h, c);
  }

  roundRect(x, y, w, h, r, fill, stroke = null, strokeW = 2) {
    const rr = Math.min(r, w / 2, h / 2);
    for (let yy = 0; yy < h; yy++) {
      for (let xx = 0; xx < w; xx++) {
        let dx = 0, dy = 0;
        if (xx < rr && yy < rr) { dx = rr - xx - 0.5; dy = rr - yy - 0.5; }
        else if (xx >= w - rr && yy < rr) { dx = xx - (w - rr) + 0.5; dy = rr - yy - 0.5; }
        else if (xx < rr && yy >= h - rr) { dx = rr - xx - 0.5; dy = yy - (h - rr) + 0.5; }
        else if (xx >= w - rr && yy >= h - rr) { dx = xx - (w - rr) + 0.5; dy = yy - (h - rr) + 0.5; }
        const d = Math.hypot(dx, dy);
        if (d <= rr) {
          if (stroke !== null) {
            const onEdge = (dx === 0 && dy === 0)
              ? (xx < strokeW || xx >= w - strokeW || yy < strokeW || yy >= h - strokeW)
              : (d >= rr - strokeW);
            this.set(x + xx, y + yy, onEdge ? stroke : fill);
          } else {
            this.set(x + xx, y + yy, fill);
          }
        }
      }
    }
  }

  circle(cx, cy, r, c) {
    const r2 = r * r;
    const x0 = Math.max(0, Math.floor(cx - r)), x1 = Math.min(this.w - 1, Math.ceil(cx + r));
    const y0 = Math.max(0, Math.floor(cy - r)), y1 = Math.min(this.h - 1, Math.ceil(cy + r));
    for (let y = y0; y <= y1; y++) {
      const dy = y - cy;
      for (let x = x0; x <= x1; x++) {
        const dx = x - cx;
        if (dx * dx + dy * dy <= r2) this.px[y * this.w + x] = c;
      }
    }
  }

  line(x0, y0, x1, y1, c, thickness = 2) {
    const steps = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
    const rad = thickness / 2;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const x = x0 + (x1 - x0) * t;
      const y = y0 + (y1 - y0) * t;
      if (thickness <= 1) this.set(Math.round(x), Math.round(y), c);
      else this.circle(x, y, rad, c);
    }
  }

  dots(x, y, w, h, step, c) {
    for (let yy = y; yy < y + h; yy += step) {
      for (let xx = x + ((yy / step) % 2 ? Math.floor(step / 2) : 0); xx < x + w; xx += step) {
        this.set(xx, yy, c);
        this.set(xx + 1, yy, c);
        this.set(xx, yy + 1, c);
        this.set(xx + 1, yy + 1, c);
      }
    }
  }

  measureText(text, fontName) {
    const font = FONTS[fontName];
    let w = 0;
    for (const ch of String(text || '')) {
      w += decodeGlyph(font, ch).adv;
    }
    return w;
  }

  drawText(text, x, y, fontName, color) {
    const font = FONTS[fontName];
    let cx = x | 0;
    for (const ch of String(text || '')) {
      const g = decodeGlyph(font, ch);
      if (g.bytes) {
        const gx0 = cx + g.ox;
        const gy0 = y + g.oy;
        let bitIdx = 0;
        for (let yy = 0; yy < g.h; yy++) {
          const py = gy0 + yy;
          for (let xx = 0; xx < g.w; xx++) {
            const byte = g.bytes[bitIdx >> 3];
            const bit = (byte >> (7 - (bitIdx & 7))) & 1;
            if (bit) this.set(gx0 + xx, py, color);
            bitIdx++;
          }
        }
      }
      cx += g.adv;
    }
    return cx - x;
  }

  /**
   * Envuelve texto en líneas sin cortar jamás una palabra por la mitad.
   * Si el texto excede maxLines, recorta en límite de palabra y añade '...'.
   */
  wrapText(text, fontName, maxWidth, maxLines = 6) {
    const words = String(text || '').trim().split(/\s+/).filter(Boolean);
    if (!words.length) return { lines: [], truncated: false };
    const lines = [];
    let cur = '';
    let idx = 0;
    for (; idx < words.length; idx++) {
      const word = words[idx];
      const candidate = cur ? cur + ' ' + word : word;
      if (this.measureText(candidate, fontName) <= maxWidth) {
        cur = candidate;
      } else {
        if (cur) {
          lines.push(cur);
          if (lines.length >= maxLines) break;
          cur = word;
        } else {
          lines.push(word);
          if (lines.length >= maxLines) { idx++; break; }
          cur = '';
        }
      }
    }
    let truncated = idx < words.length;
    if (!truncated && cur) {
      if (lines.length < maxLines) lines.push(cur);
      else truncated = true;
    }
    if (truncated && lines.length > 0) {
      const lastWords = lines[lines.length - 1].split(' ').filter(Boolean);
      while (lastWords.length > 1 && this.measureText(lastWords.join(' ').replace(/[,;:\-–—]+$/, '') + '...', fontName) > maxWidth) {
        lastWords.pop();
      }
      let last = lastWords.join(' ').replace(/[,;:\-–—]+$/, '').trim();
      // Solo si una única palabra larguísima excede el ancho total
      while (last.length > 3 && this.measureText(last + '...', fontName) > maxWidth) {
        last = last.slice(0, -1).trimEnd();
      }
      lines[lines.length - 1] = last + '...';
    }
    return { lines, truncated };
  }

  /**
   * Intenta ajustar el texto en la primera fuente donde quepa sin truncar;
   * si en todas excede, usa la más compacta recortada en límite de palabra.
   */
  fitText(text, candidates, maxWidth) {
    let best = null;
    for (const c of candidates) {
      const res = this.wrapText(text, c.font, maxWidth, c.maxLines);
      best = { ...res, font: c.font, lineStep: c.lineStep };
      if (!res.truncated) return best;
    }
    return best;
  }
}

function drawAdmirito(cv, cx, cy) {
  cv.circle(cx, cy + 4, 58, YELLOW);
  const puffs = [
    [cx - 30, cy + 12, 23],
    [cx + 30, cy + 12, 23],
    [cx - 18, cy - 10, 25],
    [cx + 18, cy - 10, 25],
    [cx, cy - 18, 26],
    [cx, cy + 15, 25],
  ];
  for (const [px, py, r] of puffs) cv.circle(px, py, r + 4, BLACK);
  cv.rect(cx - 30, cy + 10, 60, 28, BLACK);
  for (const [px, py, r] of puffs) cv.circle(px, py, r, WHITE);
  cv.rect(cx - 30, cy + 8, 60, 25, WHITE);
  cv.rect(cx - 26, cy + 25, 52, 6, YELLOW);
  cv.circle(cx - 14, cy + 2, 6, BLACK);
  cv.circle(cx + 14, cy + 2, 6, BLACK);
  cv.circle(cx - 12, cy, 2, WHITE);
  cv.circle(cx + 16, cy, 2, WHITE);
  cv.circle(cx - 25, cy + 11, 4, RED);
  cv.circle(cx + 25, cy + 11, 4, RED);
  for (let a = 20; a <= 160; a += 5) {
    const rad = (a * Math.PI) / 180;
    cv.circle(cx + Math.cos(rad) * 12, cy + 10 + Math.sin(rad) * 9, 2, BLACK);
  }
  const bx = cx + 34, by = cy - 38;
  cv.circle(bx, by, 13, BLACK);
  cv.circle(bx, by, 10, RED);
  cv.circle(bx - 3, by - 3, 3, YELLOW);
  cv.rect(bx - 4, by + 10, 8, 5, BLACK);
  cv.line(bx, by - 16, bx, by - 23, BLACK, 2.5);
  cv.line(bx + 15, by - 8, bx + 22, by - 12, BLACK, 2.5);
  cv.line(bx - 14, by - 10, bx - 20, by - 15, BLACK, 2.5);
}

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(bytes) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const out = new Uint8Array(12 + data.length);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, data.length, false);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(data, 8);
  dv.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)), false);
  return out;
}

async function deflateZlib(raw) {
  const cs = new CompressionStream('deflate');
  const writer = cs.writable.getWriter();
  writer.write(raw);
  writer.close();
  const chunks = [];
  const reader = cs.readable.getReader();
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    total += value.byteLength;
  }
  const res = new Uint8Array(total);
  let off = 0;
  for (const ch of chunks) { res.set(ch, off); off += ch.byteLength; }
  return res;
}

async function encodeIndexedPng(px, w = WIDTH, h = HEIGHT) {
  const rowBytes = Math.ceil((w * 2) / 8);
  const raw = new Uint8Array((rowBytes + 1) * h);
  for (let y = 0; y < h; y++) {
    const rowOff = y * (rowBytes + 1);
    raw[rowOff] = 0;
    const srcOff = y * w;
    for (let x = 0; x < w; x += 4) {
      const p0 = px[srcOff + x] & 3;
      const p1 = (x + 1 < w ? px[srcOff + x + 1] : 0) & 3;
      const p2 = (x + 2 < w ? px[srcOff + x + 2] : 0) & 3;
      const p3 = (x + 3 < w ? px[srcOff + x + 3] : 0) & 3;
      raw[rowOff + 1 + (x >> 2)] = (p0 << 6) | (p1 << 4) | (p2 << 2) | p3;
    }
  }
  const ihdr = new Uint8Array(13);
  const idv = new DataView(ihdr.buffer);
  idv.setUint32(0, w, false);
  idv.setUint32(4, h, false);
  ihdr[8] = 2; ihdr[9] = 3; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  const plte = new Uint8Array(PALETTE_RGB.length * 3);
  for (let i = 0; i < PALETTE_RGB.length; i++) {
    plte[i * 3] = PALETTE_RGB[i][0];
    plte[i * 3 + 1] = PALETTE_RGB[i][1];
    plte[i * 3 + 2] = PALETTE_RGB[i][2];
  }
  const compressed = await deflateZlib(raw);
  const sig = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
  const parts = [sig, pngChunk('IHDR', ihdr), pngChunk('PLTE', plte), pngChunk('IDAT', compressed), pngChunk('IEND', new Uint8Array(0))];
  const out = new Uint8Array(parts.reduce((acc, p) => acc + p.length, 0));
  let o = 0;
  for (const part of parts) { out.set(part, o); o += part.length; }
  return out;
}

export const SAMSUNG_WIDTH = 1200;
export const SAMSUNG_HEIGHT = 1600;

// Escala entera 2× del cartel 480×800 y lo centra en la Samsung EM13DX 1200×1600 (bandas blancas de 120 px).
export function escalaSamsung(px, srcW = WIDTH, srcH = HEIGHT, factor = 2) {
  const dw = SAMSUNG_WIDTH, dh = SAMSUNG_HEIGHT;
  const out = new Uint8Array(dw * dh);
  out.fill(WHITE);
  const sw = srcW * factor, sh = srcH * factor;
  const ox = Math.floor((dw - sw) / 2), oy = Math.floor((dh - sh) / 2);
  for (let y = 0; y < sh; y++) {
    const sy = Math.floor(y / factor);
    for (let x = 0; x < sw; x++) {
      const sx = Math.floor(x / factor);
      const dx = ox + x, dy = oy + y;
      if (dx < 0 || dy < 0 || dx >= dw || dy >= dh) continue;
      out[dy * dw + dx] = px[sy * srcW + sx];
    }
  }
  return out;
}

export async function renderIdeaPng(idea, opts = {}) {
  const cv = new Canvas(WIDTH, HEIGHT, WHITE);

  // Marco editorial exterior
  cv.strokeRect(10, 10, WIDTH - 20, HEIGHT - 20, 4, BLACK);

  // Cabecera negra superior
  cv.rect(14, 14, WIDTH - 28, 66, BLACK);
  cv.drawText('ADMIRITO', 28, 28, 'sub', YELLOW);
  const wAdm = cv.measureText('ADMIRITO', 'sub');
  cv.drawText(' · CREATIVO', 28 + wAdm, 28, 'sub', WHITE);

  const firmaEstilo = idea.consejero && idea.consejero.apellido
    ? ('estilo ' + idea.consejero.apellido + ' · v' + (idea.consejero.versionEstilo || 1))
    : 'TINTA ELECTRÓNICA · ~90 S';
  cv.drawText(firmaEstilo, 28, 56, 'meta', YELLOW);

  // Etiqueta roja de número de idea en cabecera
  const numTag = '#' + String(idea.numero || 1).padStart(3, '0');
  const numW = Math.max(76, cv.measureText(numTag, 'sub') + 22);
  cv.roundRect(WIDTH - 24 - numW, 24, numW, 46, 10, RED, WHITE, 2);
  const numTxtW = cv.measureText(numTag, 'sub');
  cv.drawText(numTag, WIDTH - 24 - numW + Math.floor((numW - numTxtW) / 2), 34, 'sub', WHITE);

  // Zona superior de mascota + metadatos
  cv.dots(18, 84, WIDTH - 36, 150, 10, YELLOW);
  cv.rect(164, 92, WIDTH - 186, 134, WHITE);
  cv.strokeRect(164, 92, WIDTH - 186, 134, 2, BLACK);
  drawAdmirito(cv, 92, 164);

  // Píldora roja de categoría
  const cat = String(idea.categoria || 'IDEA CREATIVA').toUpperCase().slice(0, 22);
  const catW = Math.min(WIDTH - 206, cv.measureText(cat, 'meta') + 20);
  cv.roundRect(176, 104, catW, 28, 6, RED);
  cv.drawText(cat, 186, 110, 'meta', WHITE);

  // Cliente / sector sugerido (ajusta fuente si hace falta)
  cv.drawText('PARA:', 176, 144, 'meta', RED);
  const clienteFit = cv.fitText(
    idea.cliente || 'Retail y espacios Admira',
    [{ font: 'sub', maxLines: 2, lineStep: 26 }, { font: 'meta', maxLines: 3, lineStep: 20 }],
    WIDTH - 208
  );
  let cy = 164;
  for (const line of clienteFit.lines) {
    cv.drawText(line, 176, cy, clienteFit.font, BLACK);
    cy += clienteFit.lineStep;
  }

  // Doble línea divisoria
  cv.rect(24, 244, WIDTH - 48, 4, BLACK);
  cv.rect(24, 251, WIDTH - 48, 3, RED);

  // Título grande con barra amarilla lateral (baja a 'sub' si excede 3 líneas)
  const titleFit = cv.fitText(
    idea.titulo || 'Idea creativa de Admirito',
    [{ font: 'title', maxLines: 3, lineStep: 40 }, { font: 'sub', maxLines: 3, lineStep: 28 }],
    WIDTH - 72
  );
  const titleBlockH = titleFit.lines.length * titleFit.lineStep + 8;
  cv.rect(24, 268, 10, titleBlockH, YELLOW);
  cv.strokeRect(24, 268, 10, titleBlockH, 2, BLACK);
  let ty = 270;
  for (const line of titleFit.lines) {
    cv.drawText(line, 46, ty, titleFit.font, BLACK);
    ty += titleFit.lineStep;
  }

  // Cuerpo de la idea: intenta 'body' (hasta 6 líneas); si no cabe entero, baja a 'meta' (hasta 9 líneas)
  const bodyTop = Math.max(366, ty + 16);
  const availH = 612 - bodyTop;
  const maxBodyLines = Math.max(4, Math.min(7, Math.floor(availH / 29)));
  const maxMetaLines = Math.max(6, Math.min(10, Math.floor(availH / 22)));
  const bodyFit = cv.fitText(
    idea.idea || '',
    [
      { font: 'body', maxLines: maxBodyLines, lineStep: 29 },
      { font: 'meta', maxLines: maxMetaLines, lineStep: 22 },
    ],
    WIDTH - 56
  );
  let by = bodyTop;
  for (const line of bodyFit.lines) {
    cv.drawText(line, 28, by, bodyFit.font, BLACK);
    by += bodyFit.lineStep;
  }

  // Caja de impacto / formato en pantalla
  const boxY = Math.min(630, Math.max(602, by + 18));
  const boxH = 92;
  cv.roundRect(24, boxY, WIDTH - 48, boxH, 10, YELLOW, BLACK, 3);
  cv.roundRect(34, boxY - 12, 152, 24, 6, BLACK);
  cv.drawText('EN PANTALLA', 46, boxY - 8, 'meta', YELLOW);

  const impFit = cv.fitText(
    idea.impacto || 'Experiencia interactiva lista para activar en admira.tv.',
    [{ font: 'sub', maxLines: 2, lineStep: 28 }, { font: 'meta', maxLines: 3, lineStep: 21 }],
    WIDTH - 76
  );
  let iy = boxY + 20;
  for (const line of impFit.lines) {
    cv.drawText(line, 38, iy, impFit.font, BLACK);
    iy += impFit.lineStep;
  }

  // Pie de página con hora Madrid y firma
  cv.rect(24, 734, WIDTH - 48, 3, BLACK);
  const tz = idea.zonaMadrid || 'CET';
  const fechaCorta = String(idea.fechaMadrid || '').replace(/^(\d{2}\/\d{2})\/\d{2}(\d{2})$/, '$1/$2');
  const hora = (idea.horaMadrid || '--:--') + ' ' + tz + ' · ' + fechaCorta;
  cv.drawText(hora, 24, 752, 'meta', BLACK);
  const horaW = cv.measureText(hora, 'meta');
  const fuenteTag = idea.fuente === 'grok' ? 'GROK' : 'BANCO';
  const fw = cv.measureText(fuenteTag, 'meta') + 10;
  cv.roundRect(24 + horaW + 8, 749, fw, 20, 4, RED);
  cv.drawText(fuenteTag, 24 + horaW + 13, 752, 'meta', WHITE);

  const firma = '#admirito · admira.tv';
  const firmaW = cv.measureText(firma, 'meta');
  cv.drawText(firma, WIDTH - 24 - firmaW, 752, 'meta', BLACK);

  if (opts && opts.pantalla === 'samsung') {
    return encodeIndexedPng(escalaSamsung(cv.px), SAMSUNG_WIDTH, SAMSUNG_HEIGHT);
  }
  return encodeIndexedPng(cv.px, WIDTH, HEIGHT);
}
