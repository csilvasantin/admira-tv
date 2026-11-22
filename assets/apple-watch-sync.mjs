// Apple Watch Ultra · lógica pura del player y del gemelo (DeepAgent Neo, 22-nov-2026).
// La pantalla real es de 410 × 502 px (Ultra, 49 mm) con esquinas redondeadas. El reloj físico y el virtual
// emiten la misma playlist anclada al reloj del servidor; lo que se cruza entre ellos son órdenes (gemelo → reloj)
// y telemetría (reloj → gemelo), nunca fotogramas.
export const WATCH_SCREEN = Object.freeze({ width: 410, height: 502, radius: 92 });
export const WATCH_ACTIONS = Object.freeze(['toggle', 'next', 'prev']);
/** Aparatos con gemelo y app nativa (misma mecánica que el reloj): pantalla del player, rol del latido y nombre de la ficha. */
export const DEVICES = Object.freeze({
  'apple-watch-ultra': Object.freeze({ role: 'apple-watch', label: 'Reloj físico', width: 410, height: 502, radius: 92, island: false, producer: 'apple-watch-native' }),
  'iphone-pro-max': Object.freeze({ role: 'iphone', label: 'iPhone físico', width: 440, height: 956, radius: 110, island: true, producer: 'iphone-native' }),
  // Samsung Galaxy Fold abierto (pantalla interior casi cuadrada): la web app instalada en el teléfono (fold.html?device=1).
  'samsung-fold': Object.freeze({ role: 'android', label: 'Fold físico', width: 1080, height: 960, radius: 40, island: false, producer: 'fold-pwa' }),
});
export const DEVICE_IDS = Object.freeze(Object.keys(DEVICES));
/** La pantalla (anchura, altura, radio de esquina) de un aparato del catálogo; el reloj si no se dice. */
export function deviceScreen(screen = 'apple-watch-ultra') {
  const device = DEVICES[screen] || DEVICES['apple-watch-ultra'];
  return { width: device.width, height: device.height, radius: device.radius, island: device.island };
}
export const PHYSICAL_TTL_MS = 30000;
export const COMMAND_TTL_MS = 30000;

/** Pista que va en la esfera: la vertical si el turno la tiene, si no la horizontal (contain). */
export function pickTrack(slot) {
  if (!slot || typeof slot !== 'object') return null;
  return slot.portrait || slot.landscape || null;
}

/** El reloj físico está en línea si su telemetría tiene menos de PHYSICAL_TTL_MS. */
export function physicalOnline(state, now = Date.now()) {
  return Boolean(state && Number.isFinite(Number(state.received)) && now - Number(state.received) < PHYSICAL_TTL_MS);
}

/**
 * Fase de una orden del gemelo: idle (sin orden), pending (enviada, sin eco), confirmed (el reloj la ha aplicado:
 * su telemetría trae ack = nonce) o failed (caducó sin eco).
 */
export function controlPhase(pending, state, now = Date.now()) {
  if (!pending?.nonce) return 'idle';
  if (state?.ack === pending.nonce) return 'confirmed';
  if (Number.isFinite(Number(pending.expires)) && now >= Number(pending.expires)) return 'failed';
  return 'pending';
}

/**
 * Qué hace el player virtual para seguir al reloj físico (real → virtual). No se sigue nada mientras hay una orden
 * del gemelo sin eco (virtual → real): el estado antiguo del reloj la desharía. Devuelve una lista de acciones.
 */
export function mirrorDecision({ local, physical, pending, now = Date.now() }) {
  const actions = [];
  if (!physicalOnline(physical, now)) return actions;
  if (pending && controlPhase(pending, physical, now) === 'pending') return actions;
  if (!local || local.source !== 'playlist') return actions;
  if (typeof physical.paused === 'boolean' && physical.paused !== Boolean(local.paused)) actions.push(physical.paused ? 'pause' : 'resume');
  if (Number.isInteger(physical.index) && Number.isInteger(local.total) && physical.index >= 0 && physical.index < local.total
      && physical.index !== local.index && physical.id && physical.id === local.ids?.[physical.index]) actions.push(['jump', physical.index]);
  return actions;
}

/** Texto de la ficha «Reloj físico» (o «iPhone físico») del gemelo. */
export function physicalSummary(state, now = Date.now(), label = 'Reloj físico') {
  if (!state || !Number.isFinite(Number(state.received))) return label + ': sin latido todavía';
  const age = Math.max(0, Math.round((now - Number(state.received)) / 1000));
  if (age >= PHYSICAL_TTL_MS / 1000) return label + ': sin señal desde hace ' + (age < 3600 ? age + ' s' : Math.round(age / 3600) + ' h');
  const piece = state.title ? ' · ' + String(state.title).slice(0, 60) : '';
  const position = Number.isInteger(state.index) && Number.isInteger(state.total) && state.total > 0 ? ' (' + (state.index + 1) + '/' + state.total + ')' : '';
  return label + ': ' + (state.paused ? 'en pausa' : 'en antena') + (state.battery != null ? ' · batería ' + Math.round(Number(state.battery) * 100) + ' %' : '') + piece + position;
}

/** Orden válida del gemelo para el reloj: {action} ∈ WATCH_ACTIONS. */
export function validCommand(body) {
  return Boolean(body && typeof body === 'object' && WATCH_ACTIONS.includes(body.action));
}

/** Telemetría válida del aparato físico (lo que guarda /api/device-state y refleja el gemelo): su screen y el rol que le toca. */
export function telemetryOf(body, received = Date.now(), screen = 'apple-watch-ultra') {
  if (!body || typeof body !== 'object' || body.screen !== screen || body.role !== DEVICES[screen]?.role) return null;
  const playback = body.item?.playback;
  if (playback && (typeof playback.paused !== 'boolean' || !Number.isSafeInteger(playback.at) || Math.abs(received - playback.at) > 60000)) return null;
  const playlist = body.item?.playlist;
  return {
    received,
    at: playback?.at ?? received,
    id: String(body.item?.id || '').slice(0, 120),
    title: String(body.item?.title || '').slice(0, 160),
    index: Number.isInteger(playlist?.index) ? playlist.index - 1 : -1,
    total: Number.isInteger(playlist?.total) ? playlist.total : 0,
    paused: Boolean(playback?.paused),
    ack: typeof body.ack === 'string' ? body.ack.slice(0, 80) : null,
    battery: Number.isFinite(Number(body.device?.battery?.level)) ? Math.min(1, Math.max(0, Number(body.device.battery.level))) : null,
    version: String(body.version || '').slice(0, 40),
  };
}
