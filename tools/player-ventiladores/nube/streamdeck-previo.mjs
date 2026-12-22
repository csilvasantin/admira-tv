// Previo EN VIVO de cada pantalla en su tecla del Stream Deck XL (Carlos t1319u, 11-dic-2026):
// «debajo del 01 el contenido que emite la pantalla 01, el 02 la pantalla del pc AdmiraNeXT02…» para
// comprobar en tiempo real que el gemelo digital y el real están sincronizados.
//  · Cada AdmiraNeXT captura la ventana de SU player (PrintWindow, sin ventanas encima) cada ~3 s, la reduce a
//    ~256 px en JPEG y la sube a admira.live (cookie de dispositivo); admira.live la reenvía aquí con X-Previo-Key.
//  · Aquí solo vive el ÚLTIMO fotograma de cada pantalla, en memoria del Durable Object: sin historial, sin KV,
//    sin disco. Si el objeto se duerme se pierde y vuelve con el siguiente envío (3 s).
//  · Nada es público: el Worker exige X-Previo-Key en todas las rutas /streamdeck/previo*.
export const PANTALLAS_PREVIO = Object.freeze(['01', '02', '03', '04', '05', '01V', '05V']);
export const ESTADOS_PREVIO = Object.freeze(['vivo', 'minimizado', 'sin_player', 'sin_captura']);
export const MAX_PREVIO_B64 = 120000;   // ~90 KB de imagen; un previo normal pesa 6–15 KB
export const VIEJO_MS = 15000;          // imagen con más de 15 s: ya no se enseña como «en vivo»
export const FUERA_MS = 60000;          // sin noticias del equipo en 1 min: rojo

const recorta = (v, n) => String(v ?? '').replace(/[\u0000-\u001f]/g, ' ').slice(0, n);

/** Tipo de imagen por sus primeros bytes (base64): solo JPEG o WebP. */
export function tipoImagen(b64) {
  const s = String(b64 || '');
  if (s.startsWith('/9j/')) return 'image/jpeg';
  if (s.startsWith('UklGR') && atob(s.slice(0, 16)).slice(8, 12) === 'WEBP') return 'image/webp';
  return '';
}

/** Valida un envío del capturador. pcPermitido = '01'…'05' (el equipo de la cookie de dispositivo). */
export function normalizarPrevio(body, ahora = Date.now(), pcPermitido = null) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return { ok: false, error: 'cuerpo' };
  const pantalla = String(body.pantalla || '');
  if (!PANTALLAS_PREVIO.includes(pantalla)) return { ok: false, error: 'pantalla' };
  if (pcPermitido && pantalla.slice(0, 2) !== pcPermitido) return { ok: false, error: 'equipo' };
  const estado = String(body.estado || '');
  if (!ESTADOS_PREVIO.includes(estado)) return { ok: false, error: 'estado' };
  const out = { pantalla, estado, at: Number(body.at) || 0, recibido: ahora,
    titulo: recorta(body.titulo, 80), w: Math.max(0, Math.min(4096, Number(body.w) || 0)),
    h: Math.max(0, Math.min(4096, Number(body.h) || 0)), imagen: null };
  const b64 = typeof body.imagenB64 === 'string' ? body.imagenB64 : '';
  if (b64) {
    if (estado !== 'vivo') return { ok: false, error: 'imagen_sin_vivo' };
    if (b64.length > MAX_PREVIO_B64) return { ok: false, error: 'too_large' };
    const tipo = tipoImagen(b64);
    if (!tipo) return { ok: false, error: 'tipo' };
    out.imagen = { b64, tipo };
  } else if (estado === 'vivo') return { ok: false, error: 'vivo_sin_imagen' };
  return { ok: true, previo: out };
}

async function huella(bytes) {
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return [...h.slice(0, 8)].map((x) => x.toString(16).padStart(2, '0')).join('');
}

/** Guarda en el mapa (memoria) lo nuevo. Si el envío no trae imagen, la última se conserva marcada como no viva. */
export async function guardarPrevio(mapa, previo) {
  const antes = mapa.get(previo.pantalla) || null;
  const nuevo = { ...previo, imagen: antes?.imagen || null, imagenRecibida: antes?.imagenRecibida || 0 };
  if (previo.imagen) {
    const bytes = Uint8Array.from(atob(previo.imagen.b64), (c) => c.charCodeAt(0));
    nuevo.imagen = { bytes, tipo: previo.imagen.tipo, hash: await huella(bytes) };
    nuevo.imagenRecibida = previo.recibido;
  }
  mapa.set(previo.pantalla, nuevo);
  return nuevo;
}

/** Semáforo de la tecla, el mismo para el deck físico y los gemelos:
 *  verde = el player emite y la imagen tiene ≤ 15 s · amarillo = el equipo late pero el player no emite
 *  (minimizado, parado o sin captura) o la imagen ya es vieja · rojo = nada del equipo en 1 min. */
export function resumenPrevio(p, ahora = Date.now()) {
  if (!p) return { estado: 'sin_dato', semaforo: 'rojo', edadMs: null, imagen: false };
  const edadMs = Math.max(0, ahora - (p.recibido || 0));
  const edadImagenMs = p.imagen ? Math.max(0, ahora - p.imagenRecibida) : null;
  const fuera = edadMs > FUERA_MS;
  const vivo = !fuera && p.estado === 'vivo' && edadImagenMs !== null && edadImagenMs <= VIEJO_MS;
  return {
    estado: fuera ? 'fuera_de_linea' : vivo ? 'vivo' : p.estado === 'vivo' ? 'imagen_vieja' : p.estado,
    semaforo: fuera ? 'rojo' : vivo ? 'verde' : 'amarillo',
    edadMs, edadImagenMs, imagen: !!p.imagen, vivo, hash: p.imagen?.hash || null,
    titulo: p.titulo || '', w: p.w || 0, h: p.h || 0, at: p.at || 0,
  };
}

export function resumenTodos(mapa, ahora = Date.now()) {
  return Object.fromEntries(PANTALLAS_PREVIO.map((id) => [id, resumenPrevio(mapa.get(id), ahora)]));
}
