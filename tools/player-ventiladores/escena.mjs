// Escena de la Supercomputer: qué pinta cada ventilador y cómo se ilumina.
// Lo usan el puente (Node), la página de render (navegador) y el gemelo, así que aquí no
// puede haber APIs de Node: solo lógica pura.

// Modos (en castellano y en inglés):
//  · independiente  — cada ventilador es su propio player con su pieza (independent, autónomo)
//  · repetir        — la misma pieza en los 7, al mismo tiempo (repeat, espejo)
//  · extender       — una pieza estirada sobre los 7 como un mural (extend, adaptar, adapt)
//  · sincro         — la pieza pasa de un ventilador al siguiente sin perder el hilo (sync, relevo)
//  · secuencia      — la pieza entera en un ventilador, luego entera en el siguiente, del 1 al 7, y vuelta a
//                     empezar; solo se enciende el que la tiene (sequence, secuencial · AdmiraNeXT05, 6-nov-2026)
const ALIAS_MODO = {
  secuencia: 'secuencia', sequence: 'secuencia', secuencial: 'secuencia', sequential: 'secuencia', cadena: 'secuencia', chain: 'secuencia',
  independiente: 'independiente', independent: 'independiente', autonomo: 'independiente', 'autónomo': 'independiente', autonomous: 'independiente',
  repetir: 'repetir', repeat: 'repetir', repeticion: 'repetir', 'repetición': 'repetir', espejo: 'repetir', mirror: 'repetir',
  extender: 'extender', extend: 'extender', extendido: 'extender', extended: 'extender', adaptar: 'extender', adapt: 'extender', estirar: 'extender', stretch: 'extender',
  sincro: 'sincro', sync: 'sincro', sincronizar: 'sincro', synchronized: 'sincro', relevo: 'sincro',
  identificar: 'identificar', identify: 'identificar', numeros: 'identificar', 'números': 'identificar',
  inquilinos: 'inquilinos', tenants: 'inquilinos', ocupacion: 'inquilinos', 'ocupación': 'inquilinos', occupancy: 'inquilinos', pan: 'inquilinos'
};
//  · inquilinos     — cada ventilador es la casa de una figura (PortAventuraNeXT, Carlos 10-nov-2026): enseña su
//                     inquilino o se queda vacío según una línea de tiempo en ms del PC; la luz va ROJA si está
//                     ocupado y BLANCA si está vacío (tenants · la manda el player del show por POST /pan)
//  · identificar    — cada pantalla enseña su número, puerto y posición (para ubicarlos en el gemelo)
export const MODOS = ['independiente', 'repetir', 'extender', 'sincro', 'secuencia', 'identificar', 'inquilinos'];
export const modoCanonico = m => ALIAS_MODO[String(m ?? '').toLowerCase().trim()] || null;

const ALIAS_AJUSTE = { cubrir: 'cubrir', cover: 'cubrir', estirar: 'estirar', stretch: 'estirar', fill: 'estirar', contener: 'contener', contain: 'contener' };
const ID = /^[A-Za-z0-9-]{1,80}$/;
const lista = v => [].concat(v ?? []).map(String).filter(id => ID.test(id));
const entero = (v, min, max, def) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : def; };

export function normalizarEscena(raw = {}, fans = 7) {
  const modo = modoCanonico(raw.modo ?? raw.mode);
  if (!modo) throw new Error(`modo desconocido: ${raw.modo ?? raw.mode}`);
  const todos = Array.from({ length: fans }, (_, i) => i + 1);
  const orden = lista(raw.orden).map(Number).filter((n, i, a) => n >= 1 && n <= fans && a.indexOf(n) === i);
  const ids = Object.fromEntries(Object.entries(raw.ids || {}).map(([k, v]) => [String(k), lista(v).slice(0, 12)]).filter(([, v]) => v.length));
  const piezas = lista(raw.piezas ?? raw.pieza).slice(0, fans);
  const columnas = entero(raw.columnas, 1, fans, fans);
  const extra = modo === 'inquilinos' ? normalizarInquilinos(raw, fans) : {};
  return {
    modo, ids, piezas, ...extra,
    paso: entero(raw.paso, 1, 120, 4),                       // sincro: segundos en cada ventilador
    orden: orden.length === fans ? orden : todos,            // recorrido de extender y sincro
    columnas, filas: entero(raw.filas, 1, fans, Math.ceil(fans / columnas)),
    ajuste: ALIAS_AJUSTE[String(raw.ajuste ?? '').toLowerCase()] || 'cubrir',
    epoch: Number(raw.epoch) > 0 ? Number(raw.epoch) : 0,    // origen del reloj común (ms)
    // secuencia: duración de la pieza en segundos. La mide la página de escena al cargar el vídeo y se la pasa
    // al puente; mientras no se sepa (0), o si es una imagen, cada ventilador la tiene SECUENCIA_SIN_FIN s.
    duracion: Number(raw.duracion) > 0 ? Math.min(3600, Number(raw.duracion)) : 0,
    // secuencia: segundos en cada ventilador (Carlos, 6-nov-2026). 0 = al acabar la pieza (lo de siempre).
    cada: entero(raw.cada ?? raw.every, 0, 3600, 0),
    audio: normalizarAudio(raw.audio, fans),
    revision: Number(raw.revision) || 0
  };
}

// Inquilinos: { inquilinos: { "2": [[ms, "once"], [ms, null], …] }, encendidos: [1], nombres: { once: "Eleven" },
// colores: { ocupado, vacio }, caduca: ms, caidos: { "3": [[ms, "will"]] } }. Los instantes son Date.now() del PC (el
// player del show los pasa a su reloj). Cacería en la sala (Carlos, 11-nov-2026): `caidos` = cuándo abatieron en la
// pared a la figura que venía a ese ventilador → el anillo parpadea en ROJO STROBE_MS y luego queda BLANCO con «DOWN».
export const STROBE_MS = 2000, STROBE_FASE_MS = 250;
const FIGURA = /^[a-z0-9-]{1,40}$/;
export const COLORES_INQUILINOS = { ocupado: [255, 0, 0], vacio: [255, 255, 255] };
export function normalizarInquilinos(raw = {}, fans = 7) {
  const inquilinos = {};
  for (const [k, v] of Object.entries(raw.inquilinos || raw.fans || {})) {
    const n = Number(k);
    if (!Number.isInteger(n) || n < 1 || n > fans || !Array.isArray(v)) continue;
    const pts = v.slice(0, 64).map(p => [Number(Array.isArray(p) ? p[0] : NaN), Array.isArray(p) && FIGURA.test(String(p[1] ?? '')) ? String(p[1]) : null])
      .filter(([t]) => Number.isFinite(t) && t >= 0).sort((a, b) => a[0] - b[0]);
    if (pts.length) inquilinos[String(n)] = pts;
  }
  const caidos = {};
  for (const [k, v] of Object.entries(raw.caidos || {})) {
    const n = Number(k);
    if (!Number.isInteger(n) || n < 1 || n > fans || !Array.isArray(v)) continue;
    const pts = v.slice(0, 16).map(p => [Number(Array.isArray(p) ? p[0] : NaN), Array.isArray(p) && FIGURA.test(String(p[1] ?? '')) ? String(p[1]) : null])
      .filter(([t, w]) => Number.isFinite(t) && t >= 0 && w).sort((a, b) => a[0] - b[0]);
    if (pts.length) caidos[String(n)] = pts;
  }
  const encendidos = lista(raw.encendidos).map(Number).filter((n, i, a) => n >= 1 && n <= fans && a.indexOf(n) === i);
  const nombres = Object.fromEntries(Object.entries(raw.nombres || {}).filter(([k]) => FIGURA.test(k)).slice(0, 32)
    .map(([k, v]) => [k, String(v ?? '').replace(/[\u0000-\u001f<>]/g, '').slice(0, 40)]));
  const c = raw.colores || {};
  return {
    inquilinos, caidos, encendidos, nombres,
    colores: { ocupado: c.ocupado ? colorRgb(c.ocupado) : COLORES_INQUILINOS.ocupado, vacio: c.vacio ? colorRgb(c.vacio) : COLORES_INQUILINOS.vacio },
    caduca: Number(raw.caduca) > 0 ? Number(raw.caduca) : 0
  };
}
/** Inquilino del ventilador `fan` en `ahora` (ms del PC): el id de la figura o null (vacío). */
export function inquilinoEn(escena, fan, ahora = Date.now()) {
  const pts = escena?.inquilinos?.[String(fan)] || [];
  let who = null;
  for (const [t, w] of pts) { if (t <= ahora) who = w; else break; }
  return who;
}

/** Figura abatida camino de `fan` y desde cuándo ({figura, t}), si el ventilador sigue vacío; si no, null. */
export function caidoEn(escena, fan, ahora = Date.now()) {
  if (inquilinoEn(escena, fan, ahora)) return null;
  let out = null;
  for (const [t, w] of escena?.caidos?.[String(fan)] || []) { if (t <= ahora) out = { figura: w, t }; else break; }
  return out;
}

// ¿Cambia el contenido? Lo que llega de la nube trae la escena con el reloj a cero (epoch 0) aunque solo cambie la luz;
// si modo, piezas, orden, paso, cada… son los mismos, no es una escena nueva y el reloj sigue (Carlos, 6-nov-2026: «los
// cambios en la iluminación no tienen que afectar a la reproducción»). Tampoco cuentan el audio ni la duración medida.
export function mismoContenido(a, b) {
  if (!a || !b) return false;
  const clave = e => JSON.stringify({ ...e, epoch: 0, revision: 0, duracion: 0, audio: null });
  return clave(a) === clave(b);
}

// Audio (AdmiraNeXT05, 6-nov-2026): como mucho suena un ventilador, para que no se oigan siete pistas a la vez.
//  · ventilador: el que suena (1..fans); 0 = ninguno. En repetir hay un solo canal: cualquier número = con sonido.
//  · salida: nombre del dispositivo de salida de Windows (el que enseña Chrome); vacío = el predeterminado del PC.
//  · volumen: 0–1.
export function normalizarAudio(raw, fans = 7) {
  const a = raw && typeof raw === 'object' ? raw : {};
  const v = Number(a.volumen ?? a.volume);
  return {
    ventilador: entero(a.ventilador ?? a.fan ?? 0, 0, fans, 0),
    salida: String(a.salida ?? a.output ?? '').replace(/[\u0000-\u001f]/g, '').trim().slice(0, 160),
    volumen: Number.isFinite(v) ? Math.round(Math.max(0, Math.min(1, v)) * 100) / 100 : 1
  };
}

// Secuencia: qué ventilador tiene la pieza en el instante t (s desde epoch) y por qué segundo va. Cada ventilador
// la tiene `cada` segundos si se pidió (y la empieza desde el principio: si dura más, se corta; si dura menos, vuelve a
// empezar); si no, lo que dura la pieza; y una imagen (sin duración) SECUENCIA_SIN_FIN segundos.
export const SECUENCIA_SIN_FIN = 10;
export function turnoSecuencia(escena, t) {
  const d = escena.cada > 0 ? escena.cada : (escena.duracion > 0 ? escena.duracion : SECUENCIA_SIN_FIN);
  const vuelta = Math.floor(Math.max(0, t) / d);
  return { fan: escena.orden[vuelta % escena.orden.length], t: Math.max(0, t) - vuelta * d, d };
}

// Pseudostreaming (Carlos, 16-dic-2026: «es muy importante que todo sea pseudostreaming, es decir que se descargue antes
// de reproducirlo en los ventiladores, y que si no hay internet funcione igual»). Independiente y repetir con piezas
// fijadas (lo que mandan las demos de Win95: Entreno, Consejo, «Consejero Jobs»…) ya no tiran del canal de admira.tv en
// directo: cada pieza se baja entera a disco (medios.mjs) antes de cambiar de escena y la pinta escena.html desde
// 127.0.0.1, así que sin red siguen sonando. Sin piezas fijadas (la playlist del propio canal) siguen con el canal.

// Lista de un ventilador que se pinta desde disco, o null si ese ventilador va con el canal.
export function listaLocal(escena, fan) {
  if (escena?.modo === 'repetir') return escena.piezas?.length ? escena.piezas : null;
  if (escena?.modo === 'independiente') { const l = escena.ids?.[String(fan)]; return l?.length ? l : null; }
  return null;
}

// Todas las piezas que la escena pinta desde disco: las que hay que bajar antes de cambiar.
export function piezasLocales(escena) {
  const ids = escena?.modo === 'independiente' ? Object.values(escena.ids || {}).flat() : [];
  return [...new Set([...(escena?.piezas || []), ...ids])];
}

// En una lista: la pieza que va después de `actual` (o la primera si `actual` no está), saltando las que aún no están
// en disco. Con una sola disponible, ella misma; sin ninguna, null.
export function siguienteEnLista(piezas, actual, disponible = () => true) {
  const n = piezas.length, i = piezas.indexOf(actual);
  for (let k = 1; k <= n; k++) { const id = piezas[(i + k) % n]; if (disponible(id)) return id; }
  return null;
}

// Qué pinta el ventilador `fan` (número físico 1..7) en el instante `ahora` (ms).
//  extender → una tesela de la rejilla; sincro → la pieza que le toca en este paso o negro.
// El reloj de vídeo es común: t = (ahora − epoch) / 1000, así el relevo no reinicia la pieza.
export function asignacion(escena, fan, ahora = Date.now()) {
  if (escena.modo === 'identificar') return { tipo: 'numero', fan };
  if (escena.modo === 'inquilinos') {
    const figura = inquilinoEn(escena, fan, ahora);
    if (figura) return { tipo: 'inquilino', figura, nombre: escena.nombres?.[figura] || figura };
    const caido = caidoEn(escena, fan, ahora);
    return caido ? { tipo: 'caido', figura: caido.figura, nombre: escena.nombres?.[caido.figura] || caido.figura } : { tipo: 'vacio' };
  }
  if (escena.modo === 'independiente' || escena.modo === 'repetir') {
    const piezas = listaLocal(escena, fan);                    // pseudostreaming: su lista, desde disco
    return piezas ? { tipo: 'lista', piezas } : { tipo: 'canal' };
  }
  const pos = escena.orden.indexOf(fan);
  if (pos < 0) return { tipo: 'negro' };
  const t = Math.max(0, (ahora - escena.epoch) / 1000);
  if (escena.modo === 'extender') {
    if (!escena.piezas.length) return { tipo: 'negro' };
    return { tipo: 'tesela', pieza: escena.piezas[0], t, ajuste: escena.ajuste,
      col: pos % escena.columnas, fila: Math.floor(pos / escena.columnas), columnas: escena.columnas, filas: escena.filas };
  }
  if (escena.modo === 'sincro') {
    const n = escena.orden.length, paso = Math.floor(t / escena.paso);
    const k = (((pos - paso) % n) + n) % n;                  // la pieza k avanza un ventilador por paso
    return k < escena.piezas.length ? { tipo: 'pieza', pieza: escena.piezas[k], t, k } : { tipo: 'negro' };
  }
  if (escena.modo === 'secuencia') {
    // Una sola pieza (la primera): entera en cada ventilador, en el orden de `orden`. Los demás, en negro.
    if (!escena.piezas.length) return { tipo: 'negro' };
    const turno = turnoSecuencia(escena, t);
    return turno.fan === fan ? { tipo: 'pieza', pieza: escena.piezas[0], t: turno.t } : { tipo: 'negro' };
  }
  return { tipo: 'negro' };
}

// ── Iluminación ────────────────────────────────────────────────────────────────
// Efectos del controlador UNI FAN TL (byte de modo). «respirar» solo existe como efecto de grupo.
const EFECTOS = {
  apagado: 0, fijo: 3, arcoiris: 1, respirar: 4, ciclo: 7, meteoro: 6, pista: 5, ola: 21, carrera: 22
};
const ALIAS_EFECTO = {
  apagado: 'apagado', off: 'apagado', fijo: 'fijo', static: 'fijo', estatico: 'fijo', 'estático': 'fijo', color: 'fijo',
  arcoiris: 'arcoiris', 'arcoíris': 'arcoiris', rainbow: 'arcoiris', respirar: 'respirar', breathing: 'respirar', breathe: 'respirar',
  ciclo: 'ciclo', cycle: 'ciclo', colorcycle: 'ciclo', meteoro: 'meteoro', meteor: 'meteoro', pista: 'pista', runway: 'pista',
  ola: 'ola', wave: 'ola', carrera: 'carrera', racing: 'carrera'
};
export const EFECTOS_LUZ = Object.keys(EFECTOS);
export const efectoCanonico = e => ALIAS_EFECTO[String(e ?? '').toLowerCase().trim()] || null;

export function colorRgb(v) {
  if (Array.isArray(v) && v.length === 3) return v.map(c => entero(c, 0, 255, 0));
  const m = /^#?([0-9a-f]{6})$/i.exec(String(v ?? ''));
  if (!m) return [255, 255, 255];
  const n = parseInt(m[1], 16);
  return [n >> 16, (n >> 8) & 255, n & 255];
}

function luzSimple(raw = {}, base = {}) {
  const efecto = efectoCanonico(raw.efecto ?? raw.modo ?? raw.mode) || base.efecto || 'fijo';
  // brillo: 0–4 del firmware o 0–100 (porcentaje); velocidad 0–4.
  const b = Number(raw.brillo ?? raw.brightness);
  const brillo = Number.isFinite(b) ? (b > 4 ? Math.round(Math.min(100, b) / 25) : entero(b, 0, 4, 4)) : (base.brillo ?? 4);
  const colores = [].concat(raw.colores ?? raw.color ?? base.colores ?? ['#ffffff']).slice(0, 4).map(colorRgb);
  return { efecto, brillo, velocidad: entero(raw.velocidad ?? raw.speed, 0, 4, base.velocidad ?? 2), colores };
}

// Otras luces de la caja (AdmiraNeXT05, 6-nov-2026): los dos cables Strimer Plus (el de la gráfica y el de 24 pines
// de la placa), los ventiladores de arriba (los del radiador, sin pantalla) y la bomba de la AIO Galahad II Trinity,
// y la memoria. Como los ventiladores, sin luz propia siguen a la general.
const ALIAS_DISPOSITIVO = {
  grafica: 'grafica', 'gráfica': 'grafica', gpu: 'grafica', pcie: 'grafica', strimergpu: 'grafica',
  placa: 'placa', atx: 'placa', '24pin': 'placa', '24pines': 'placa', motherboard: 'placa', strimeratx: 'placa',
  superiores: 'superiores', arriba: 'superiores', radiador: 'superiores', techo: 'superiores', top: 'superiores', radiator: 'superiores',
  bomba: 'bomba', pump: 'bomba', aio: 'bomba',
  memoria: 'memoria', ram: 'memoria', dram: 'memoria', memory: 'memoria'
};
export const DISPOSITIVOS_LUZ = ['grafica', 'placa', 'superiores', 'bomba', 'memoria'];
export const dispositivoCanonico = d => ALIAS_DISPOSITIVO[String(d ?? '').toLowerCase().replace(/[\s_-]/g, '')] || null;

// { efecto, color|colores, brillo, velocidad, ventiladores: { "3": {…} }, dispositivos: { grafica: {…} }, sigueVideo }
// Ecualizador (AdmiraNeXT05, 1-dic-2026): los cables Strimer hacen de vúmetro del sonido de la pieza, una banda de
// frecuencia por tira. Solo existe en los dos cables; en cualquier otra luz el efecto se ignora.
export const CABLES_ECUALIZADOR = ['grafica', 'placa'];
export const BANDAS_ECUALIZADOR = 6;
const esEcualizador = e => ['ecualizador', 'equalizer', 'eq', 'vumetro', 'vúmetro', 'vu'].includes(String(e ?? '').toLowerCase().trim());
export const cablesEcualizador = luz => CABLES_ECUALIZADOR.filter(c => luz?.dispositivos?.[c]?.efecto === 'ecualizador');
// Niveles que manda la página: BANDAS_ECUALIZADOR valores 0..1 (lo que falte o no sea número, 0).
export const nivelesEcualizador = raw => Array.from({ length: BANDAS_ECUALIZADOR }, (_, i) => {
  const v = Number(Array.isArray(raw) ? raw[i] : 0);
  return Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 0;
});
export function normalizarLuz(raw = {}) {
  const general = luzSimple(raw);
  const ventiladores = Object.fromEntries(Object.entries(raw.ventiladores || {})
    .filter(([k]) => /^[1-9]$/.test(k)).map(([k, v]) => [k, luzSimple(v, general)]));
  const dispositivos = {};
  for (const [k, v] of Object.entries(raw.dispositivos || {})) {
    const c = dispositivoCanonico(k);
    if (c && v && typeof v === 'object') {
      dispositivos[c] = luzSimple(v, general);
      if (CABLES_ECUALIZADOR.includes(c) && esEcualizador(v.efecto ?? v.modo ?? v.mode)) dispositivos[c].efecto = 'ecualizador';
    }
  }
  return { ...general, ventiladores, dispositivos, sigueVideo: !!raw.sigueVideo, revision: Number(raw.revision) || 0 };
}

// Luz efectiva de un dispositivo: la suya o la general (sin el relevo de sincro/secuencia, que es de los ventiladores).
export function luzDispositivo(luz, clave) {
  const propia = luz?.dispositivos?.[clave];
  if (propia) return propia;
  return { efecto: luz.efecto, brillo: luz.brillo, velocidad: luz.velocidad, colores: luz.colores };
}

// Strimer Plus (USB 0CF2:A200): modo, velocidad y brillo del firmware y los colores en el orden que espera (R, B, G).
// Velocidad y brillo van al revés que en el controlador TL (0 = el más rápido / el más brillante).
// Referencia: sgtaziz/lian-li-linux (MIT), crates/lianli-devices/src/strimer_plus.rs.
const MODO_STRIMER = { apagado: 0, fijo: 1, respirar: 2, ciclo: 4, arcoiris: 5, ola: 24, carrera: 27, pista: 28, meteoro: 32 };
const ARCOIRIS_STRIMER = [[255, 0, 0], [255, 105, 0], [255, 215, 0], [0, 255, 0], [0, 0, 255], [170, 0, 255]];
export const LEDS_STRIMER = 27;

// Galahad II Trinity (USB 0416:7373): luz de los ventiladores del radiador (orden 0x85) y de la bomba (0x83).
// Carga de 20 bytes (radiador) o 19 (bomba, con el ámbito delante: 2 = los dos aros): modo, brillo 0–4, velocidad 0–4,
// 4 colores RGB, dirección, apagado, origen (0 = el propio controlador, no la placa) y, en el radiador, sincronía con
// la bomba (no) y nº de LED (24). Referencia: sgtaziz/lian-li-linux (MIT), galahad2_trinity.rs y lianli-shared/rgb.rs.
const MODO_GALAHAD = { fijo: 3, arcoiris: 1, ciclo: 2, respirar: 4, pista: 5, meteoro: 6, ola: 7, carrera: 8 };
export function cargaGalahad(luz, que = 'superiores') {
  const apagado = luz.efecto === 'apagado';
  const colores = [0, 1, 2, 3].flatMap(i => luz.colores[i] || luz.colores[0] || [255, 255, 255]);
  const comun = [apagado ? MODO_GALAHAD.fijo : (MODO_GALAHAD[luz.efecto] ?? MODO_GALAHAD.fijo),
    apagado ? 0 : Math.min(4, luz.brillo), Math.min(4, luz.velocidad), ...colores, 0, apagado ? 1 : 0, 0];
  return que === 'bomba' ? [2, ...comun] : [...comun, 0, 24];
}
export function cargaStrimer(luz) {
  const colores = luz.efecto === 'apagado' ? []
    : ['arcoiris', 'ciclo'].includes(luz.efecto) ? ARCOIRIS_STRIMER
      : ['fijo', 'respirar'].includes(luz.efecto) ? Array(LEDS_STRIMER).fill(luz.colores[0])
        : luz.colores;
  return {
    modo: MODO_STRIMER[luz.efecto] ?? MODO_STRIMER.fijo,
    velocidad: [2, 1, 0, 255, 254][luz.velocidad] ?? 0,
    brillo: [4, 3, 2, 1, 0][luz.brillo] ?? 0,
    colores: colores.flatMap(c => [c[0], c[2], c[1]])
  };
}

// Carga de 20 bytes de SetFanLight (0xA3) / SetFanGroupLight (0xB0):
// [0..1] destino · [2] efecto · [3] brillo 0–4 · [4] velocidad 0–4 · [5..16] 4 colores RGB ·
// [17] dirección · [18] apagado · [19] nº de colores.
export function cargaLuz(destino, luz) {
  const p = new Uint8Array(20);
  p[0] = destino[0]; p[1] = destino[1];
  p[2] = luz.efecto === 'apagado' ? EFECTOS.fijo : EFECTOS[luz.efecto];
  p[3] = luz.efecto === 'apagado' ? 0 : luz.brillo;
  p[4] = luz.velocidad;
  luz.colores.forEach((c, i) => { p[5 + i * 3] = c[0]; p[6 + i * 3] = c[1]; p[7 + i * 3] = c[2]; });
  p[18] = luz.efecto === 'apagado' ? 1 : 0;
  p[19] = luz.colores.length;
  return p;
}

// Luz efectiva de cada ventilador. Con sigueVideo en sincro, el ventilador que tiene la pieza
// se enciende con la luz general y los demás quedan a brillo mínimo.
// En secuencia la luz acompaña siempre al vídeo (sin casilla): solo brilla el ventilador activo, y si la
// luz general está apagada se enciende en fijo con su color para que se vea el relevo.
export function luzDe(luz, fan, escena, ahora = Date.now()) {
  if (escena?.modo === 'inquilinos') {
    // Ocupado (o encendido siempre, como el ventilador 1 del show) = ROJO; vacío = BLANCO. Fijo, brillo máximo.
    const ocupado = (escena.encendidos || []).includes(fan) || !!inquilinoEn(escena, fan, ahora);
    const c = escena.colores || COLORES_INQUILINOS;
    // Recién abatida la figura que venía: estroboscópico ROJO (fases de STROBE_FASE_MS, el ritmo del bucle de luz).
    const caido = !ocupado && caidoEn(escena, fan, ahora);
    if (caido && ahora - caido.t < STROBE_MS) {
      const on = Math.floor((ahora - caido.t) / STROBE_FASE_MS) % 2 === 0;
      return { efecto: 'fijo', brillo: on ? 4 : 0, velocidad: 2, colores: [c.ocupado] };
    }
    return { efecto: 'fijo', brillo: 4, velocidad: 2, colores: [ocupado ? c.ocupado : c.vacio] };
  }
  luz = luz || { efecto: 'fijo', brillo: 4, velocidad: 2, colores: [[255, 255, 255]], ventiladores: {} };
  const propia = luz.ventiladores[String(fan)] || luz;
  const sigue = escena?.modo === 'secuencia' || (luz.sigueVideo && escena?.modo === 'sincro');
  if (sigue && asignacion(escena, fan, ahora).tipo === 'negro') {
    return { ...propia, efecto: 'fijo', brillo: 0 };
  }
  // «respirar» es de grupo (todo el puerto): en secuencia se cambia por fijo para no encender a los vecinos.
  if (escena?.modo === 'secuencia' && ['apagado', 'respirar'].includes(propia.efecto)) return { ...propia, efecto: 'fijo', brillo: propia.brillo || 4 };
  return propia;
}
