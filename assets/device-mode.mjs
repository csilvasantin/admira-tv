// Modo APARATO del player web (Samsung Galaxy Fold y cualquier Android/Chrome; misión «Apple Watch Ultra Digital Twin»,
// DeepAgent Neo, 22-nov-2026). La página fold.html?device=1 instalada como web app ES el player físico:
//   · late cada 10 s en /api/device-state?screen=… (→ /signage/now, la flota) con la misma telemetría que las apps
//     nativas del reloj y del iPhone, y obedece las órdenes del gemelo (toggle/next/prev) con eco (ack);
//   · gestos táctiles como en el iPhone: toque = pausa/reanuda, deslizar a la derecha = siguiente, a la izquierda = anterior;
//   · pseudostreaming: el service worker (fold-sw.js) baja cada pieza de la playlist al disco del teléfono y las sirve
//     desde ahí (con rangos); sin internet arranca igual con el shell y la playlist guardados;
//   · pantalla siempre encendida (Wake Lock), como una pantalla de cartelería.
import { DEVICES } from './apple-watch-sync.mjs';
import { swipeAction, telemetry } from './device-logic.mjs';

const API = /^https:\/\/(www\.)?admira\.tv$/.test(location.origin) ? '' : 'https://admira.tv';
const BEAT_MS = 10000, COMMAND_MS = 2000;

export function start({ screen, size, face, transport, snapshot, tracks }) {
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

  // ── Gestos: toque = pausa; deslizar a la derecha = siguiente, a la izquierda = anterior ──
  let press = null;
  const target = document.body;
  target.addEventListener('pointerdown', event => { if (event.isPrimary) press = { x: event.clientX, y: event.clientY, id: event.pointerId }; });
  target.addEventListener('pointerup', event => {
    const down = press; press = null;
    if (!down || event.pointerId !== down.id) return;
    const dx = event.clientX - down.x, dy = event.clientY - down.y;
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

  // ── Rótulos discretos en la esquina (sobre el lienzo del player) ──
  const hud = document.createElement('div');
  hud.id = 'device-hud';
  hud.style.cssText = 'position:fixed;left:10px;top:8px;font:600 12px/1.3 system-ui,sans-serif;color:#ffbc44;text-shadow:0 1px 2px #000;pointer-events:none;opacity:0;transition:opacity .3s';
  document.body.appendChild(hud);
  let flashTimer = 0;
  function flash(text) { hud.textContent = text; hud.style.opacity = '1'; clearTimeout(flashTimer); flashTimer = setTimeout(() => { hud.style.opacity = '0'; }, 2500); }
  const badge = document.createElement('div');
  badge.id = 'device-cache';
  badge.style.cssText = 'position:fixed;right:10px;top:8px;font:600 11px/1.3 system-ui,sans-serif;color:#9fb5d0;text-shadow:0 1px 2px #000;pointer-events:none';
  document.body.appendChild(badge);
  function paintCache() { badge.textContent = cache.pending ? '⇣ ' + cache.local + ' en disco · ' + cache.pending + ' bajando' : (cache.local ? '' : ''); }

  return {
    playlistChanged(list) { prefetch(list); },
  };
}
