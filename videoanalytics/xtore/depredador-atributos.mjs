// Atributos estimados de la presa del Modo Depredador (Carlos, 16-12-2026, t218u):
// «en Persona (hombre o mujer) (joven, adulto o senior) (distraido o con prisa) en coches (color,
// antiguedad (por la matricula) o modelo e igual en las motos y en las bicis (electrica o clásica)».
// Todo se calcula en este navegador sobre recortes de la escena que ya se está viendo. No hay segundo
// analizador, nada se envía ni se guarda. De la matrícula solo sale un año aproximado: el texto leído se
// descarta dentro de plateYearFromText y nunca se devuelve, registra ni muestra.

export const CONSONANTS = 'BCDFGHJKLMNPRSTVWXYZ';
// Última serie asignada al final de cada año (sistema nacional 0000 BBB desde septiembre de 2000).
// Fuente: tablas públicas de series por mes (DGT / siago.org), diciembre de cada año; 2026 hasta noviembre.
export const PLATE_YEAR_END = [
  [2000, 'BDR'], [2001, 'BRT'], [2002, 'CDC'], [2003, 'CRC'], [2004, 'DFF'], [2005, 'DVB'], [2006, 'FKC'],
  [2007, 'FYY'], [2008, 'GKH'], [2009, 'GSR'], [2010, 'HBG'], [2011, 'HHT'], [2012, 'HNK'], [2013, 'HVF'],
  [2014, 'JBY'], [2015, 'JKZ'], [2016, 'JVZ'], [2017, 'KGN'], [2018, 'KSS'], [2019, 'LDR'], [2020, 'LMC'],
  [2021, 'LVV'], [2022, 'MDD'], [2023, 'MMN'], [2024, 'MXP'], [2025, 'NJS'], [2026, 'NVR'],
];
function seriesIndex(letters) {
  if (typeof letters !== 'string' || letters.length !== 3) return -1;
  let n = 0;
  for (const ch of letters) { const i = CONSONANTS.indexOf(ch); if (i < 0) return -1; n = n * 20 + i; }
  return n;
}
const LAST_INDEX = seriesIndex(PLATE_YEAR_END[PLATE_YEAR_END.length - 1][1]);
export function plateLettersToYear(letters) {
  const n = seriesIndex(letters);
  if (n < 0 || n > LAST_INDEX + 60) return null; // fuera de la secuencia real: lectura dudosa
  for (const [year, end] of PLATE_YEAR_END) if (n <= seriesIndex(end)) return year;
  return PLATE_YEAR_END[PLATE_YEAR_END.length - 1][0];
}
// Recibe el texto del OCR y devuelve solo el año estimado (o null). El texto no sale de aquí.
export function plateYearFromText(text) {
  if (typeof text !== 'string' || !text) return null;
  const clean = text.toUpperCase().replace(/[^0-9A-Z]/g, '');
  const m = clean.match(/(\d{4})([BCDFGHJKLMNPRSTVWXYZ]{3})/);
  return m ? plateLettersToYear(m[2]) : null;
}
export function ageBucket(year, now = new Date().getFullYear()) {
  if (!Number.isFinite(year)) return null;
  const a = now - year;
  return a <= 5 ? 'nuevo' : a <= 10 ? 'medio' : 'antiguo';
}

// Color dominante de un recorte (RGBA). Los colores con tono pesan más que grises de cristales y asfalto.
export const COLORS = {blanco: 'Blanco', negro: 'Negro', gris: 'Gris/plata', rojo: 'Rojo', naranja: 'Naranja', amarillo: 'Amarillo', verde: 'Verde', azul: 'Azul', marron: 'Marrón/beige'};
export function pixelColor(r, g, b) {
  const max = Math.max(r, g, b), min = Math.min(r, g, b), v = max / 255, s = max ? (max - min) / max : 0;
  if (v < 0.2) return 'negro';
  if (s < 0.2) return v > 0.78 ? 'blanco' : v < 0.33 ? 'negro' : 'gris';
  let h;
  const d = max - min;
  if (max === r) h = ((g - b) / d) % 6; else if (max === g) h = (b - r) / d + 2; else h = (r - g) / d + 4;
  h = (h * 60 + 360) % 360;
  if (h < 15 || h >= 340) return v < 0.45 && s < 0.6 ? 'marron' : 'rojo';
  if (h < 40) return v < 0.6 || s < 0.45 ? 'marron' : 'naranja';
  if (h < 68) return v < 0.5 ? 'marron' : 'amarillo';
  if (h < 165) return 'verde';
  if (h < 260) return 'azul';
  return 'rojo';
}
export function dominantColor(data) {
  const count = {};
  let total = 0;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 128) continue;
    const c = pixelColor(data[i], data[i + 1], data[i + 2]);
    count[c] = (count[c] || 0) + 1; total++;
  }
  if (!total) return null;
  let best = null, bestScore = 0;
  for (const [c, n] of Object.entries(count)) {
    const score = n * (c === 'gris' || c === 'negro' || c === 'blanco' ? 1 : 1.6);
    if (score > bestScore) { bestScore = score; best = c; }
  }
  return bestScore / total >= 0.18 ? best : null;
}

// Velocidad de un objeto en «alturas (o anchos) de su caja por segundo», a partir del historial
// [{t (ms), cx, cy, w, h}] en fracciones de la escena 16:9.
export function speedOf(hist, ref = 'h', windowMs = 1200) {
  if (!Array.isArray(hist) || hist.length < 2) return null;
  const last = hist[hist.length - 1];
  let first = null;
  for (const p of hist) if (last.t - p.t <= windowMs) { first = p; break; }
  if (!first || last.t - first.t < 500) return null;
  const dx = (last.cx - first.cx) * 16, dy = (last.cy - first.cy) * 9;
  const size = ref === 'w' ? ((last.w + first.w) / 2) * 16 : ((last.h + first.h) / 2) * 9;
  if (!(size > 0)) return null;
  return Math.hypot(dx, dy) / size / ((last.t - first.t) / 1000);
}
export const PRISA_MIN = 1.0, DISTRAIDO_MAX = 0.25, EBIKE_MIN = 3.0;
export function attitudeFromSpeed(v) {
  if (!Number.isFinite(v)) return null;
  return v >= PRISA_MIN ? 'prisa' : v <= DISTRAIDO_MAX ? 'distraido' : 'normal';
}
export function bikeTypeFromSpeed(v) {
  if (!Number.isFinite(v)) return null;
  return v >= EBIKE_MIN ? 'electrica' : 'clasica';
}
export function ageBand(age) {
  if (!Number.isFinite(age)) return null;
  return age < 30 ? 'joven' : age < 60 ? 'adulto' : 'senior';
}

// Filtros de la ventana avanzada del Depredador. «any» = cualquiera.
export const FILTERS = {
  person: [
    {key: 'sexo', label: 'Sexo', options: {hombre: 'Hombre', mujer: 'Mujer'}},
    {key: 'edad', label: 'Edad', options: {joven: 'Joven (<30)', adulto: 'Adulto (30–59)', senior: 'Senior (60+)'}},
    {key: 'actitud', label: 'Actitud', options: {distraido: 'Distraído (lento o parado)', prisa: 'Con prisa'}},
  ],
  car: [
    {key: 'color', label: 'Color', options: COLORS},
    {key: 'antiguedad', label: 'Antigüedad', options: {nuevo: '≤ 5 años', medio: '6–10 años', antiguo: '> 10 años'}},
    {key: 'modelo', label: 'Modelo', options: {}},
  ],
  bicycle: [
    {key: 'tipo', label: 'Tipo', options: {electrica: 'Eléctrica', clasica: 'Clásica'}},
  ],
};
FILTERS.motorcycle = FILTERS.car;

export function matches(kind, attrs, filters) {
  for (const f of FILTERS[kind] || []) {
    const want = filters?.[f.key];
    if (!want || want === 'any') continue;
    const have = f.key === 'antiguedad' ? ageBucket(attrs?.year) : attrs?.[f.key];
    if (have !== want) return false;
  }
  return true;
}

const SEXO = {hombre: 'hombre', mujer: 'mujer'};
const EDAD = {joven: 'joven', adulto: 'adulto', senior: 'senior'};
const ACTITUD = {prisa: 'con prisa', distraido: 'distraído', normal: 'paso normal'};
export function describe(kind, a = {}) {
  const parts = [];
  if (kind === 'person') {
    if (a.face === 'pending') parts.push('cara…');
    else if (a.sexo || a.edad) parts.push([SEXO[a.sexo] || 'sexo sin dato', a.edad ? EDAD[a.edad] + (Number.isFinite(a.age) ? ' ~' + Math.round(a.age) : '') : 'edad sin dato'].join(' · '));
    else if (a.face === 'none') parts.push('sin cara visible: sexo/edad sin dato');
    parts.push(a.actitud ? ACTITUD[a.actitud] : 'actitud sin dato');
  } else if (kind === 'car' || kind === 'motorcycle') {
    parts.push(a.color ? COLORS[a.color].toLowerCase() : 'color sin dato');
    parts.push(Number.isFinite(a.year) ? 'matr. ' + a.year : a.plate === 'pending' ? 'matrícula…' : 'año sin dato');
    parts.push('modelo sin dato');
  } else if (kind === 'bicycle') {
    parts.push(a.tipo ? (a.tipo === 'electrica' ? 'eléctrica' : 'clásica') : 'tipo sin dato');
  }
  return '≈ ' + parts.join(' · ');
}

// Busca la placa dentro del recorte: franja clara y poco saturada, más ancha que alta (2:1 a 8:1).
// Devuelve {x, y, w, h} en píxeles del recorte, o null. Solo geometría: no lee nada.
export function findPlateRegion(img) {
  const {data, width: W, height: H} = img || {};
  if (!data || !(W > 10 && H > 6)) return null;
  const white = new Uint8Array(W * H);
  for (let i = 0, p = 0; p < W * H; i += 4, p++) {
    const r = data[i], g = data[i + 1], b = data[i + 2], max = Math.max(r, g, b), min = Math.min(r, g, b);
    white[p] = max > 175 && (max - min) < 60 ? 1 : 0;
  }
  const rows = new Array(H).fill(0);
  for (let y = 0; y < H; y++) { let n = 0; for (let x = 0; x < W; x++) n += white[y * W + x]; rows[y] = n; }
  let best = null;
  for (let y = 0; y < H;) {
    if (rows[y] < W * 0.08) { y++; continue; }
    let y1 = y, gap = 0;
    while (y1 + 1 < H && (rows[y1 + 1] >= W * 0.08 || (++gap <= 1))) { if (rows[y1 + 1] >= W * 0.08) gap = 0; y1++; }
    const bh = y1 - y + 1;
    if (bh >= Math.max(4, H * 0.06) && bh <= H * 0.6) {
      const cols = new Array(W).fill(0);
      for (let x = 0; x < W; x++) { let n = 0; for (let yy = y; yy <= y1; yy++) n += white[yy * W + x]; cols[x] = n; }
      for (let x = 0; x < W;) {
        if (cols[x] < bh * 0.3) { x++; continue; }
        let x1 = x, g = 0;
        while (x1 + 1 < W && (cols[x1 + 1] >= bh * 0.3 || (++g <= Math.max(2, W * 0.02)))) { if (cols[x1 + 1] >= bh * 0.3) g = 0; x1++; }
        const bw = x1 - x + 1, ratio = bw / bh;
        if (ratio >= 2 && ratio <= 8 && bw >= W * 0.08) {
          const score = bw * bh;
          if (!best || score > best.score) best = {x, y, w: bw, h: bh, score};
        }
        x = x1 + 1;
      }
    }
    y = y1 + 1;
  }
  return best ? {x: best.x, y: best.y, w: best.w, h: best.h} : null;
}
