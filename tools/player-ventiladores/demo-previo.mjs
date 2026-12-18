// Demo Ventiladores del Win95 (Carlos, 2-dic-2026 · t155u): «siempre al desactivarlos volvemos a la playlist anterior».
// La instantánea de lo que sonaba antes se guarda en el Durable Object de cada superordenador (no en el navegador),
// así Desactivar la devuelve desde cualquier ordenador. Lógica pura: los dos Workers (AdmiraNeXT01 y AdmiraNeXT05) la
// comparten y la prueba la cubre sin red.
//   estado guardado ('demo'): { activa:true, desde, previo:<escena|null>, demo:<escena>, por }
export const DEMO_PAUSA_AUTOMATICO_MS = 12 * 3600 * 1000;   // una demo olvidada no frena el automático por tags para siempre

// ¿Es `escena` la propia escena de la demo? (mismo modo y mismas piezas por ventilador)
export function mismaEscena(a, b) {
  if (!a || !b || a.modo !== b.modo) return false;
  const ia = a.ids || {}, ib = b.ids || {};
  const claves = new Set([...Object.keys(ia), ...Object.keys(ib)]);
  for (const k of claves) {
    const x = ia[k] || [], y = ib[k] || [];
    if (x.length !== y.length || x.some((v, i) => v !== y[i])) return false;
  }
  return true;
}

// Activar: guarda lo anterior solo si aún no había instantánea (idempotente: activar dos veces no la pisa con la demo).
// `actual` = escena deseada ahora (o null); `demo` = escena de la demo ya normalizada; `guardado` = lo que hubiera en 'demo'.
export function activar({ actual, demo, guardado, ahora, por }) {
  if (guardado?.activa) {
    // 14-dic-2026 (Entreno de consejero, Carlos): si la demo se activó antes de existir la instantánea (AdmiraNeXT01,
    // conPrevio=false) y ahora se cambia a OTRA escena de demo (p. ej. el entreno de Jobs), lo que se ve ahora pasa a ser
    // «lo de antes», para que Desactivar siempre devuelva la playlist anterior. Si ya había instantánea, no se toca.
    const previo = !guardado.previo && actual && !mismaEscena(actual, demo) ? actual : guardado.previo;
    return { guardar: { ...guardado, previo, demo, por, repetida: (guardado.repetida || 0) + 1 }, aplicar: demo, resultado: 'ya_activa' };
  }
  // Si lo que hay ya es la demo y no hay instantánea (activada con la versión anterior), no se puede saber lo de antes:
  // no se guarda la demo como «previo».
  const previo = actual && !mismaEscena(actual, demo) ? actual : null;
  return { guardar: { activa: true, desde: ahora, previo, demo, por }, aplicar: demo, resultado: previo ? 'activada' : 'activada_sin_previo' };
}

// Desactivar: devuelve la instantánea del servidor. Sin ella (demo activada con la versión anterior) vale la que mande el
// navegador, pero SOLO si ahora mismo los ventiladores muestran la escena de la demo (`demoCliente`): un «previo» viejo
// en el navegador nunca pisa una playlist que alguien puso después. Si tampoco, no toca nada.
export function desactivar({ guardado, previoCliente, demoCliente, actual }) {
  if (guardado?.previo) return { borrar: true, aplicar: guardado.previo, resultado: 'restaurada' };
  const sigueLaDemo = !!previoCliente && !!demoCliente && mismaEscena(actual, demoCliente);
  if (guardado?.activa) return { borrar: true, aplicar: sigueLaDemo ? previoCliente : null, resultado: sigueLaDemo ? 'restaurada_cliente' : 'sin_previo' };
  if (sigueLaDemo) return { borrar: false, aplicar: previoCliente, resultado: 'restaurada_cliente' };
  return { borrar: false, aplicar: null, resultado: 'no_activa' };
}

// Lo que el estado público enseña de la demo: nunca el correo de quien la activó ni la escena guardada.
export function resumenDemo(guardado) {
  return guardado?.activa ? { activa: true, desde: guardado.desde || 0, conPrevio: !!guardado.previo } : { activa: false };
}

export const pausaAutomatico = (guardado, ahora) => !!guardado?.activa && ahora - (guardado.desde || 0) < DEMO_PAUSA_AUTOMATICO_MS;

import { vecesPedidas, nuevoParpadeo } from './parpadeo-consejero.mjs';

// POST /demo del Worker (lo llama la función de admira.store solo con el pase «consejo»; ver admira-store).
//   { accion:'activar', escena:{…} }          → guarda la escena de ahora (si no hay instantánea) y pone la de la demo
//   { accion:'desactivar', previo?, demo? }   → vuelve a la escena guardada (previo/demo = lo del navegador, solo si el servidor no tiene y siguen en la demo)
// `storage` es el del Durable Object; `normalizarEscena` se inyecta para que esto no dependa de escena.mjs.
export async function rutaDemo(storage, body, { normalizarEscena, informe, usuario, ahora = Date.now() }) {
  const accion = body?.accion;
  if (accion !== 'activar' && accion !== 'desactivar') return { status: 400, cuerpo: { ok: false, error: 'accion' } };
  const actual = (await storage.get('deseado')) || {};
  const guardado = (await storage.get('demo')) || null;
  const poner = async escena => {
    const revision = Math.max(ahora, (Number(actual.revision) || 0) + 1, (Number(informe?.revision) || 0) + 1);
    const deseado = { ...actual, escena: { ...normalizarEscena(escena, 7), epoch: 0 }, revision, por: usuario, at: ahora };
    await storage.put('deseado', deseado);
    return deseado;
  };
  if (accion === 'activar') {
    if (!body.escena || typeof body.escena !== 'object') return { status: 400, cuerpo: { ok: false, error: 'escena' } };
    const demo = { ...normalizarEscena(body.escena, 7), epoch: 0 };
    const p = activar({ actual: actual.escena || null, demo, guardado, ahora, por: usuario });
    await storage.put('demo', p.guardar);
    let deseado = mismaEscena(actual.escena, demo) ? actual : await poner(p.aplicar);
    // 18-dic-2026 (Carlos): al cambiar de consejero, 5 parpadeos de las luces. Solo si el Win95 lo pide (parpadeo:5);
    // la rotación y lo que aprende el consejero no lo mandan. Si la escena ya era esa, se sube la revisión igualmente
    // para que el puente reciba el aviso (misma escena: no reinicia vídeos). La luz deseada no se toca.
    const veces = vecesPedidas(body.parpadeo);
    if (veces) {
      const parpadeo = nuevoParpadeo(body.parpadeo, ahora);
      if (deseado === actual) {
        const revision = Math.max(ahora, (Number(actual.revision) || 0) + 1, (Number(informe?.revision) || 0) + 1);
        deseado = { ...actual, revision };
      }
      deseado = { ...deseado, parpadeo };
      await storage.put('deseado', deseado);
    }
    return { status: 200, cuerpo: { ok: true, resultado: p.resultado, demo: resumenDemo(p.guardar), deseado } };
  }
  const previoCliente = body.previo && typeof body.previo === 'object' ? body.previo : null;
  const demoCliente = body.demo && typeof body.demo === 'object' ? { ...normalizarEscena(body.demo, 7), epoch: 0 } : null;
  const p = desactivar({ guardado, previoCliente, demoCliente, actual: actual.escena || null });
  const deseado = p.aplicar ? await poner(p.aplicar) : actual;
  if (p.borrar) await storage.delete('demo');
  return { status: 200, cuerpo: { ok: true, resultado: p.resultado, demo: resumenDemo(p.borrar ? null : guardado), deseado } };
}
