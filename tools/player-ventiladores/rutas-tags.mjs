// Ventiladores por tags de AdmiraStudio (Carlos, 1-dic-2026 · t148u). Lógica pura (sin APIs de Node ni de
// Cloudflare): la usa la nube de AdmiraNeXT05 (nube-pc-cocina/worker.mjs) y se prueba en rutas-tags.test.mjs.
//
//  · DIRECTO: toda pieza visual del Stock con #AdmiraMediaPlayer entra en la rotación de los ventiladores
//    (modo independiente: cada ventilador recorre la lista empezando en un punto distinto).
//  · SUPERDIRECTO: #AdmiraNeXT05 + #ventilador<N> (también #ventilador-3, #ventilador_3 o #ventilador #3) fija esa
//    pieza en el ventilador N al momento. Se queda fija hasta que llegue otra para ese ventilador (Carlos, 1-dic).
//  · Mayúsculas y tildes dan igual. Solo vídeo e imagen (las pantallas redondas no reproducen audio).
//  · Al encender el automático no se dispara nada de lo que ya existía: solo lo que llega o se etiqueta después.
export const TAG_DIRECTO = 'admiramediaplayer';
export const TAG_MAQUINA = 'admiranext05';
export const MAX_IDS = 12;
const VISUALES = new Set(['video', 'image', 'imagen']);
const ID = /^[A-Za-z0-9-]{1,80}$/;

export const clave = t => String(t ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .toLowerCase().replace(/^#+/, '').trim().replace(/\s+/g, ' ');

/** Etiquetas de una pieza: sus tags más los hashtags del comentario («#ventilador 3» → ventilador3). */
export function tagsDePieza(p) {
  const out = [];
  for (const t of Array.isArray(p?.tags) ? p.tags : []) {
    const s = String(t ?? '');
    if (s.includes('#')) for (const m of s.matchAll(/#\s*([\p{L}\p{N}_.-]+(?:\s+\d{1,2}\b)?)/gu)) out.push(clave(m[1]));
    else out.push(clave(s));
  }
  for (const m of String(p?.comment ?? '').matchAll(/#\s*([\p{L}\p{N}_.-]+(?:\s+#?\d{1,2}\b)?)/gu)) out.push(clave(m[1].replace('#', '')));
  return [...new Set(out.filter(Boolean))];
}

/** Número de ventilador pedido: N (1..fans), 0 si no pide ninguno, -1 si es ambiguo (pide dos distintos). */
export function ventiladorDe(tags, fans = 7) {
  const pedidos = new Set();
  let suelto = false;
  const numeros = new Set();
  for (const t of tags) {
    const m = /^ventilador(?:[\s_-]*#?(\d{1,2}))?$/.exec(t);
    if (m) { if (m[1]) pedidos.add(Number(m[1])); else suelto = true; continue; }
    if (/^\d{1,2}$/.test(t)) numeros.add(Number(t));
  }
  if (suelto && !pedidos.size) for (const n of numeros) if (n >= 1 && n <= fans) pedidos.add(n);
  const validos = [...pedidos].filter(n => n >= 1 && n <= fans);
  if (validos.length > 1) return -1;
  return validos[0] || 0;
}

export const esVisual = p => !!p && !p.oculto && VISUALES.has(String(p.type ?? '').toLowerCase())
  && /^https:\/\//.test(String(p.url ?? '')) && ID.test(String(p.id ?? ''));
const momento = p => Date.parse(p?.createdAt ?? '') || Number(p?.createdAt) || 0;

/** Reparte el índice del Stock: directo (ids, más nuevo primero), superdirecto ({id, fan, at}) y ambiguas. */
export function clasificar(items, { fans = 7, maquina = TAG_MAQUINA, directo = TAG_DIRECTO } = {}) {
  const dir = [], sup = [], ambiguas = [];
  for (const p of Array.isArray(items) ? items : []) {
    if (!esVisual(p)) continue;
    const tags = tagsDePieza(p);
    if (tags.includes(directo)) dir.push(p);
    if (tags.includes(maquina)) {
      const fan = ventiladorDe(tags, fans);
      if (fan > 0) sup.push({ id: String(p.id), fan, at: momento(p) });
      else if (fan < 0) ambiguas.push(String(p.id));
    }
  }
  dir.sort((a, b) => momento(b) - momento(a));
  sup.sort((a, b) => a.at - b.at);
  return { directo: dir.map(p => String(p.id)), superdirecto: sup, ambiguas };
}

const girar = (lista, k) => lista.length ? lista.slice(k % lista.length).concat(lista.slice(0, k % lista.length)) : [];

/** Lo que cada ventilador tenía antes, para conservarlo si no hay directo ni pieza fija. */
function base(escena, fans, fuera = new Set()) {
  const out = {};
  for (let n = 1; n <= fans; n++) {
    const ids = escena?.modo === 'independiente' ? escena?.ids?.[n] ?? escena?.ids?.[String(n)] : null;
    const piezas = Array.isArray(escena?.piezas) && escena.piezas.length ? escena.piezas : null;
    const v = (Array.isArray(ids) && ids.length ? ids : piezas || []).filter(id => ID.test(String(id)) && !fuera.has(String(id)));
    if (v.length) out[n] = v.slice(0, MAX_IDS).map(String);
  }
  return out;
}

/**
 * Un paso del automático. `estado` = lo guardado la vez anterior (null la primera vez), `escena` = la deseada ahora.
 * Devuelve { estado, escena }: escena es null si no hay que cambiar nada (el gemelo y el Win95 mandan igual que antes).
 */
export function planificar(estado, escena, items, { fans = 7, ahora = Date.now() } = {}) {
  const c = clasificar(items, { fans });
  const firma = c.directo.join(',');
  const vigentes = new Set((Array.isArray(items) ? items : []).filter(esVisual).map(p => String(p.id)));
  if (!estado || !estado.iniciado) {
    // Primera vez: lo que ya estaba etiquetado no se dispara. El directo solo se aplica si ya hay piezas.
    const vistos = Object.fromEntries(c.superdirecto.map(s => [s.id, s.fan]));
    const nuevo = { iniciado: ahora, vistos, fijos: {}, firma, cambios: 0, ultimo: null, ambiguas: c.ambiguas.slice(0, 20) };
    if (!c.directo.length) return { estado: nuevo, escena: null };
    const antes = base(escena, fans), nueva = construir(escena, c.directo, {}, fans, new Set(), antes);
    return { estado: { ...nuevo, base: antes, puesta: JSON.stringify(nueva.ids), cambios: 1, ultimo: { at: ahora, motivo: 'directo' } }, escena: nueva };
  }
  const vistos = { ...(estado.vistos || {}) }, fijos = { ...(estado.fijos || {}) };
  // Si la escena actual no es la última que puso el automático, alguien la cambió a mano (gemelo, Win95):
  // eso pasa a ser lo que cada ventilador «tenía» y vuelve a verse cuando una fija se retira.
  const firmaEscena = JSON.stringify(escena?.modo === 'independiente' ? escena.ids || {} : [escena?.modo, escena?.piezas]);
  const manual = !estado.puesta || estado.puesta !== firmaEscena;
  const antes = manual || !estado.base ? base(escena, fans) : estado.base;
  const llegadas = [];
  for (const s of c.superdirecto) {
    if (vistos[s.id] === s.fan) continue;
    vistos[s.id] = s.fan; fijos[s.fan] = s.id; llegadas.push(s);
  }
  // Una pieza fija que ya no está en el Stock (borrada u oculta) suelta su ventilador.
  const fuera = new Set();
  for (const [n, id] of Object.entries(fijos)) if (!vigentes.has(String(id))) { delete fijos[n]; fuera.add(String(id)); }
  const soltadas = fuera.size;
  for (const id of Object.keys(vistos)) if (!vigentes.has(id)) delete vistos[id];
  const cambioDirecto = firma !== estado.firma;
  const sigue = { ...estado, vistos, fijos, firma, base: antes, ambiguas: c.ambiguas.slice(0, 20) };
  if (!llegadas.length && !cambioDirecto && !soltadas) return { estado: sigue, escena: null };
  const motivo = llegadas.length ? 'superdirecto ' + llegadas.map(s => `${s.fan}:${s.id}`).join(' ') : cambioDirecto ? 'directo' : 'fija retirada';
  const nueva = construir(escena, c.directo, fijos, fans, fuera, antes);
  return { estado: { ...sigue, puesta: JSON.stringify(nueva.ids), cambios: (estado.cambios || 0) + 1, ultimo: { at: ahora, motivo: motivo.slice(0, 300) } },
    escena: nueva };
}

/** Escena independiente: fija > directo (girado por ventilador) > lo que tenía antes del automático. Conserva el audio. */
export function construir(escena, directo, fijos, fans = 7, fuera = new Set(), antes = null) {
  const previo = antes || base(escena, fans, fuera), ids = {};
  for (let n = 1; n <= fans; n++) {
    const v = fijos[n] ? [String(fijos[n])] : directo.length ? girar(directo, n - 1).slice(0, MAX_IDS)
      : (previo[n] || []).filter(id => !fuera.has(String(id)));
    if (v && v.length) ids[String(n)] = v;
  }
  return { modo: 'independiente', ids, ...(escena?.audio ? { audio: escena.audio } : {}) };
}
