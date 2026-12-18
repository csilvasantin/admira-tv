// Parpadeo de las luces de los ventiladores al cambiar de consejero (Carlos, 18-dic-2026):
// «cuando cambiamos el consejero en los ventiladores tienen que blinkear 5 veces las luces de los ventiladores
//  para darnos el feedback de que ha habido un cambio».
//
// El Win95 (Demo Ventiladores › Entreno y Universidad › Entrenos › Consejero <Nombre>) manda POST /demo
// { accion:'activar', escena, parpadeo:5 }. El Worker guarda en lo deseado `parpadeo: { id, veces, ms }` con un id nuevo
// y sube la revisión, así el puente lo recibe en su siguiente POST /maquina (cada 3 s). El puente hace los 5 parpadeos
// ÉL MISMO, en local (por eso se ven nítidos aunque la nube solo se consulte cada 3 s), y al acabar vuelve a poner la luz
// que tuviera cada ventilador: apagada en el 01, blanco/rojo fijo en el 05… No escribe estado.json ni cambia la escena.
// Un puente sin este código ignora el campo: no pasa nada.
export const PARPADEO_MAX = 10;
export const PARPADEO_FASE_MS = 350;          // cada fase (apagado / encendido) dura esto
export const PARPADEO_CADUCA_MS = 60000;      // un aviso más viejo (puente reiniciado, sin red) no se reproduce

// Lo que pide el Win95: 5, true o { veces }. Devuelve el número de parpadeos (0 = no parpadear).
export function vecesPedidas(v) {
  if (v === true) return 5;
  const n = typeof v === 'object' && v ? Number(v.veces) : Number(v);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.min(PARPADEO_MAX, Math.round(n));
}

// Aviso nuevo en lo deseado. `id` único y creciente.
export function nuevoParpadeo(veces, ahora = Date.now(), id = ahora) {
  return { id: Number(id) || ahora, veces: Math.min(PARPADEO_MAX, Math.max(1, Math.round(veces) || 5)), ms: PARPADEO_FASE_MS, at: ahora };
}

// ¿El puente tiene que reproducir este aviso? Solo si es nuevo (id distinto del último visto) y reciente.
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
