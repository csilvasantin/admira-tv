// Cola de comandos del Stream Deck XL (encargo #8378, 23-dic-2026): el gemelo con login pulsa una tecla y el
// puente de AdmiraNeXT01 la ejecuta. Sin 127.0.0.1 ni relays: el gemelo escribe aquí a través de la función de
// Pages de admira.store (X-Proxy-Key tras comprobar la sesión o el pase), y el puente, que solo puede llamar hacia
// fuera, pregunta cada ~1 s con la clave Bearer de la máquina y acusa el resultado.
// Entrega como mucho una vez: al leerla el puente, la orden pasa a «entregado» y no se repite. Una orden que nadie
// recoge en CADUCA_MS caduca y ya no se ejecuta (una pulsación de hace un minuto no debe dispararse de golpe).
export const MAX_COLA = 40;
export const CADUCA_MS = 20000;
export const ACCIONES = ['pulsar', 'despertar', 'carpeta', 'volver'];
export const ESTADOS_FINALES = ['executed', 'failed', 'blocked', 'caducado'];

const texto = (v, n) => String(v ?? '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, n);

// Valida lo que manda el gemelo. Devuelve {orden} o {error}.
export function validarOrden(b) {
  if (!b || typeof b !== 'object' || Array.isArray(b)) return { error: 'cuerpo' };
  const accion = b.accion == null ? 'pulsar' : String(b.accion);
  if (!ACCIONES.includes(accion)) return { error: 'accion' };
  const orden = { accion, pagina: texto(b.pagina, 60), confirmar: b.confirmar === true };
  if (accion === 'pulsar' || accion === 'carpeta') {
    const col = Number(b.col), fila = Number(b.fila);
    if (!Number.isInteger(col) || col < 0 || col > 7) return { error: 'col' };
    if (!Number.isInteger(fila) || fila < 0 || fila > 3) return { error: 'fila' };
    Object.assign(orden, { col, fila });
  }
  return { orden };
}

async function leer(storage, ahora) {
  const cola = (await storage.get('sdcola')) || [];
  let cambio = false;
  for (const o of cola) if (o.estado === 'pendiente' && ahora - o.ts > CADUCA_MS) { o.estado = 'caducado'; o.fin = ahora; cambio = true; }
  return { cola, cambio };
}

export async function encolar(storage, cuerpo, usuario, ahora = Date.now()) {
  const v = validarOrden(cuerpo);
  if (v.error) return { status: 400, cuerpo: { ok: false, error: v.error } };
  const { cola } = await leer(storage, ahora);
  const id = ahora.toString(36) + '-' + Math.random().toString(36).slice(2, 8);
  const orden = { id, ts: ahora, estado: 'pendiente', usuario: texto(usuario, 80), ...v.orden };
  cola.push(orden);
  await storage.put('sdcola', cola.slice(-MAX_COLA));
  return { status: 202, cuerpo: { ok: true, id, estado: 'pendiente' } };
}

// El puente recoge lo pendiente (sin el usuario: el PC no necesita saber quién pulsó).
export async function recoger(storage, ahora = Date.now()) {
  const { cola, cambio } = await leer(storage, ahora);
  const listas = cola.filter(o => o.estado === 'pendiente');
  for (const o of listas) { o.estado = 'entregado'; o.entregado = ahora; }
  if (listas.length || cambio) await storage.put('sdcola', cola);
  return { status: 200, cuerpo: { ok: true, ordenes: listas.map(({ usuario, ...o }) => o) } };
}

export async function acusar(storage, b, ahora = Date.now()) {
  if (!b || typeof b !== 'object') return { status: 400, cuerpo: { ok: false, error: 'cuerpo' } };
  const estado = String(b.estado || '');
  if (!['executed', 'failed', 'blocked'].includes(estado)) return { status: 400, cuerpo: { ok: false, error: 'estado' } };
  const { cola } = await leer(storage, ahora);
  const o = cola.find(x => x.id === String(b.id || ''));
  if (!o) return { status: 404, cuerpo: { ok: false, error: 'no_existe' } };
  if (ESTADOS_FINALES.includes(o.estado)) return { status: 409, cuerpo: { ok: false, error: 'ya_acusada', estado: o.estado } };
  Object.assign(o, { estado, fin: ahora, detalle: texto(b.detalle, 160) });
  await storage.put('sdcola', cola);
  return { status: 200, cuerpo: { ok: true } };
}

export async function consultar(storage, id, ahora = Date.now()) {
  const { cola, cambio } = await leer(storage, ahora);
  if (cambio) await storage.put('sdcola', cola);
  const o = cola.find(x => x.id === String(id || ''));
  if (!o) return { status: 404, cuerpo: { ok: false, error: 'no_existe' } };
  const { usuario, ...publica } = o;
  return { status: 200, cuerpo: { ok: true, orden: publica } };
}
