// Parpadeo de las luces de los ventiladores al cambiar de consejero (Carlos, 18-dic-2026):
// «vamos a hacer que el blinkeo sea siempre en el [ventilador] 1 y en paralelo se iluminen los videos de cada
//  ventilador con la luz blanca con un segundo de delay del 2 al 7».
//
// El Win95 (Demo Ventiladores › Entreno y Universidad › Entrenos › Consejero <Nombre>) manda POST /demo
// { accion:'activar', escena, parpadeo:{ veces:5, ventilador:1, olaBlanca:{ desde:2, hasta:7, delayMs:1000 } } }
// (o simplemente parpadeo:5, que aplica el mismo patrón por defecto).
// El Worker guarda en lo deseado parpadeo = { id, veces, ms, ventilador:1, olaBlanca:{ desde:2, hasta:7, delayMs:1000 }, at }
// con un id nuevo y sube la revisión, así tanto el puente (cada 3 s) como el gemelo digital (ainimation.studio) lo reproducen
// sin tocar estado.json ni cambiar la luz base.
export const PARPADEO_MAX = 10;
export const PARPADEO_FASE_MS = 350;          // cada fase (apagado / encendido) del ventilador 1
export const PARPADEO_CADUCA_MS = 60000;      // un aviso más viejo (puente reiniciado, sin red) no se reproduce
export const PARPADEO_VENTILADOR_DEFECTO = 1; // el parpadeo va siempre al ventilador 1
export const OLA_BLANCA_DESDE = 2;
export const OLA_BLANCA_HASTA = 7;
export const OLA_BLANCA_DELAY_MS = 1000;      // 1 s de delay del 2 al 7
export const LUZ_BLANCA = Object.freeze({ efecto: 'fijo', brillo: 4, velocidad: 2, colores: [[255, 255, 255]] });

// Lo que pide el Win95: 5, true o { veces, ventilador?, olaBlanca? }. Devuelve el número de parpadeos (0 = no parpadear).
export function vecesPedidas(v) {
  if (v === true) return 5;
  const n = typeof v === 'object' && v ? Number(v.veces) : Number(v);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.min(PARPADEO_MAX, Math.round(n));
}

export function normalizarOlaBlanca(v) {
  if (v === false) return null;
  const o = v && typeof v === 'object' ? v : {};
  const desde = Math.min(7, Math.max(2, Math.round(Number(o.desde) || OLA_BLANCA_DESDE)));
  const hasta = Math.min(7, Math.max(desde, Math.round(Number(o.hasta) || OLA_BLANCA_HASTA)));
  const delayMs = Math.min(5000, Math.max(100, Math.round(Number(o.delayMs) || OLA_BLANCA_DELAY_MS)));
  return { desde, hasta, delayMs };
}

export function pasosOlaBlanca(ola) {
  if (!ola) return [];
  const o = normalizarOlaBlanca(ola);
  if (!o) return [];
  const out = [];
  for (let n = o.desde; n <= o.hasta; n++) out.push(n);
  return out;
}

// Aviso nuevo en lo deseado. id único y creciente.
export function nuevoParpadeo(peticion, ahora = Date.now(), id = ahora) {
  const obj = peticion && typeof peticion === 'object' ? peticion : null;
  const veces = vecesPedidas(peticion) || 5;
  const ms = obj && Number.isFinite(Number(obj.ms))
    ? Math.min(1000, Math.max(150, Math.round(Number(obj.ms))))
    : PARPADEO_FASE_MS;
  const olaBlanca = obj && 'olaBlanca' in obj ? normalizarOlaBlanca(obj.olaBlanca) : normalizarOlaBlanca(null);
  return {
    id: Number(id) || ahora,
    veces: Math.min(PARPADEO_MAX, Math.max(1, Math.round(veces) || 5)),
    ms,
    ventilador: PARPADEO_VENTILADOR_DEFECTO,
    olaBlanca,
    at: ahora,
  };
}

// ¿El puente o el gemelo tiene que reproducir este aviso? Solo si es nuevo (id distinto del último visto) y reciente.
export function debeParpadear(p, ultimoId, ahora = Date.now()) {
  if (!p || typeof p !== 'object') return false;
  const id = Number(p.id);
  if (!Number.isFinite(id) || id <= 0 || id === Number(ultimoId)) return false;
  const at = Number(p.at) || id;
  return ahora - at < PARPADEO_CADUCA_MS && at - ahora < PARPADEO_CADUCA_MS;
}

const apagada = l => !l || l.efecto === 'apagado' || Number(l.brillo) === 0;

// Fase «apagado» de un ventilador: su luz, a oscuras.
export function faseApagada(l) {
  return { efecto: 'fijo', brillo: 0, velocidad: 2, colores: (l && l.colores) || [[255, 255, 255]] };
}
// Fase «encendido»: su propia luz si estaba encendida; si estaba apagada (01), blanco a tope.
export function faseEncendida(l) {
  if (apagada(l)) return { efecto: 'fijo', brillo: 4, velocidad: 2, colores: [[255, 255, 255]] };
  return { ...l, efecto: l.efecto === 'respirar' ? 'fijo' : l.efecto };
}

// Las fases de un parpadeo: [apagado, encendido] × veces, mirando si la luz de partida estaba encendida o apagada.
// Si estaba encendida empieza apagándose; si estaba apagada empieza encendiéndose. Acaba siempre en la de partida.
export function fasesParpadeo(l, veces = 5) {
  const n = Math.min(PARPADEO_MAX, Math.max(1, Math.round(veces) || 5));
  const orden = apagada(l) ? ['on', 'off'] : ['off', 'on'];
  const out = [];
  for (let i = 0; i < n; i++) out.push(...orden);
  return out;
}
