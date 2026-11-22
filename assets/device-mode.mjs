// Modo APARATO del player web (Samsung Galaxy Fold y cualquier Android/Chrome; misión «Apple Watch Ultra Digital Twin»,
// DeepAgent Neo, 22-nov-2026). La página fold.html?device=1 instalada como web app ES el player físico:
//   · late cada 10 s en /api/device-state?screen=… (→ /signage/now, la flota) con la misma telemetría que las apps
//     nativas del reloj y del iPhone, y obedece las órdenes del gemelo (toggle/next/prev) con eco (ack);
//   · gestos táctiles como en el iPhone: toque = pausa/reanuda, deslizar a la derecha = siguiente, a la izquierda = anterior;
//   · pseudostreaming: el service worker (fold-sw.js) baja cada pieza de la playlist al disco del teléfono y las sirve
//     desde ahí (con rangos); sin internet arranca igual con el shell y la playlist guardados;
//   · pantalla siempre encendida (Wake Lock) y sin nada encima, como una pantalla de cartelería.
import { DEVICES } from './apple-watch-sync.mjs';
import { swipeAction, telemetry } from './device-logic.mjs';

const API = /^https:\/\/(www\.)?admira\.tv$/.test(location.origin) ? '' : 'https://admira.tv';
const BEAT_MS = 10000, COMMAND_MS = 2000;

export function start({ screen, size, face, transport, snapshot, tracks, setSound = () => {} }) {
  const device = DEVICES[screen];
  const stateApi = API + '/api/device-state?screen=' + screen;
  let lastAck = null;
  let cache = { local: 0, pending: 0, keys: new Set() };
  let battery = null;
  navigator.getBattery?.().then(b => { battery = b; }).catch(() => {});

  // ── Latido y órdenes ──
  async function beat() {
    const body = telemetry({ screen, device, snapshot: snapshot(), ack: lastAck, battery: battery ? { level: battery.level, charging: battery.charging } : null,
      cache: { local: cache.local, pending: cache.pending, playingLocal: cache.keys.has(snapshot().onAir?.url || '') }, display: { width: face.width, height: face.height, dpr: devicePixelRatio, innerWidth, innerHeight } });
    try {
      const response = await fetch(stateApi, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(8000) });
      if (!response.ok) return;
      const reply = await response.json();
      obey(reply.command);
    } catch { /* sin red: se emite igual */ }
  }
  async function receive() {
    try {
      const reply = await fetch(stateApi, { cache: 'no-store', signal: AbortSignal.timeout(5000) }).then(r => r.ok ? r.json() : null);
      obey(reply?.command);
    } catch { /* sin red */ }
  }
  function obey(command) {
    if (!command || command.nonce === lastAck || !(Number(command.expires) > Date.now())) return;
    lastAck = command.nonce;
    if (transport(command.action)) { flash('Desde el gemelo'); void beat(); }
  }
  setInterval(beat, BEAT_MS);
  setInterval(receive, COMMAND_MS);
  void beat();

  // ── Pantalla completa de Android (sin barra de estado ni barra de tareas), como los otros players ──
  // Instalada como app, el manifiesto ya la abre a pantalla completa; abierta desde Chrome o un acceso directo, se pide
  // al primer toque (el navegador exige un gesto), y ese primer toque no cuenta como pausa (Carlos, 22-nov-2026).
  const fullscreenMode = () => matchMedia('(display-mode: fullscreen)').matches || Boolean(document.fullscreenElement);
  async function enterFullscreen() {
    if (fullscreenMode()) return false;
    try { await document.documentElement.requestFullscreen({ navigationUI: 'hide' }); return true; } catch { return false; }
  }
  void enterFullscreen();

  // ── Gestos: toque = pausa; deslizar a la derecha = siguiente, a la izquierda = anterior ──
  let press = null;
  const target = document.body;
  target.addEventListener('pointerdown', event => { if (event.isPrimary) press = { x: event.clientX, y: event.clientY, id: event.pointerId }; });
  target.addEventListener('pointerup', async event => {
    const down = press; press = null;
    if (!down || event.pointerId !== down.id) return;
    const dx = event.clientX - down.x, dy = event.clientY - down.y;
    setSound(true); // cualquier gesto desbloquea el sonido si el navegador lo tenía vetado al arrancar
    if (Math.hypot(dx, dy) < 12 && await enterFullscreen()) return; // el toque que pone la pantalla completa no pausa
    const action = Math.hypot(dx, dy) < 12 ? 'toggle' : swipeAction(dx, dy);
    if (action && transport(action)) { flash(action === 'toggle' ? 'Toque' : action === 'next' ? 'Siguiente' : 'Anterior'); void beat(); }
  });
  target.addEventListener('pointercancel', () => { press = null; });

  // ── Pantalla encendida (cartelería) ──
  let wakeLock = null;
  async function keepAwake() {
    try { if (!wakeLock && document.visibilityState === 'visible') wakeLock = await navigator.wakeLock?.request('screen'); wakeLock?.addEventListener('release', () => { wakeLock = null; }); } catch { /* el navegador no lo da sin gesto */ }
  }
  document.addEventListener('visibilitychange', keepAwake);
  target.addEventListener('pointerup', keepAwake, { once: true });
  void keepAwake();

  // ── Pseudostreaming: el service worker baja la playlist al disco y la sirve desde ahí ──
  let worker = null;
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.addEventListener('message', event => {
      if (event.data?.type !== 'admira:cache') return;
      cache = { local: Number(event.data.local) || 0, pending: Number(event.data.pending) || 0, keys: new Set(event.data.keys || []) };
      paintCache();
    });
    navigator.serviceWorker.register('/fold-sw.js', { scope: '/fold' }).catch(() => flash('Sin service worker: se emite desde la red'));
    // La lista se manda cuando el service worker ya está activo (el registro resuelve antes) y se repite cada minuto:
    // así entran las piezas nuevas de la playlist y se reintenta lo que falló sin red.
    navigator.serviceWorker.ready.then(registration => { worker = registration.active; prefetch(tracks()); });
    setInterval(() => prefetch(tracks()), 60000);
  }
  function prefetch(list) {
    const urls = list.map(track => track.url).filter(url => /^https:\/\//.test(url));
    (worker || navigator.serviceWorker?.controller)?.postMessage({ type: 'admira:prefetch', urls });
  }

  // Sin nada encima (Carlos, 22-nov-2026): como en el iPhone y el reloj, la pantalla es sólo la pieza (y el símbolo de
  // pausa que pinta el player). La caché y las órdenes se ven en la telemetría, no en la pantalla.
  function flash() {}
  function paintCache() {}

  return {
    playlistChanged(list) { prefetch(list); },
  };
}
