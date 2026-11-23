// Player del Apple Watch Ultra y, con la misma mecánica, del iPhone Pro Max (misión «Apple Watch Ultra Digital Twin»,
// DeepAgent Neo, 22-nov-2026). La pantalla la dice el lienzo (data-screen) o ?screen=; su tamaño, DEVICES (apple-watch-sync).
// Pinta la esfera (410 × 502; en el iPhone 440 × 956) con la señal de la flota para esa pantalla:
//   · playout (/api/playout): Custom · Dual H·V o extendido mandan, como en cualquier pantalla;
//   · autónomo: la playlist propia del reloj (/api/playlist?screen=…), la de las piezas etiquetadas en el Stock y
//     las dirigidas por la API, emparejada H·V y anclada al reloj del servidor (assets/galleon-schedule.mjs);
//     en la esfera va la versión vertical.
// El gemelo 3D de ainimation.studio se suscribe por postMessage (subscribe/control → frame). Una orden del gemelo
// (pausa, siguiente, anterior) se aplica aquí al instante y se manda al reloj físico por /api/apple-watch-state;
// la telemetría del reloj físico (app watchOS, tools/apple-watch-player) vuelve por la misma ruta y este player la
// sigue (pausa y pieza) cuando no hay una orden pendiente. Aquí no hay latido: late el reloj de verdad.
import { containFrame } from './galleon-layout.mjs';
import { composeMirrorSlots, jumpOffsetMs, pairPlaylist, rebaseMs, slotAt, taggedForScreen, trackOf } from './galleon-schedule.mjs';
import { paintWatch } from './apple-watch-layout.mjs';
import { COMMAND_TTL_MS, DEVICES, controlPhase, deviceScreen, mirrorDecision, physicalOnline, pickTrack, validCommand } from './apple-watch-sync.mjs';
import { WALLS, defaultWallMode, sliceFor, validWallMode, wallOf } from './wall.mjs';

const params = new URLSearchParams(location.search);
const face = document.querySelector('#watch-face');
const wanted = face?.dataset.screen || params.get('screen') || '';
const SCREEN = Object.hasOwn(DEVICES, wanted) ? wanted : 'apple-watch-ultra';
let SIZE = deviceScreen(SCREEN);
const API = /^https:\/\/(www\.)?admira\.tv$/.test(location.origin) ? '' : 'https://admira.tv';
const STATE_API = '/api/device-state?screen=' + SCREEN;
// Modo APARATO (?device=1): esta página ES el player físico (web app instalada en el Samsung Fold): late, obedece al
// gemelo, gestos táctiles, pseudostreaming por service worker y arranque sin red (assets/device-mode.mjs). Sin él, es la
// señal del gemelo (iframe en ainimation.studio) y sigue al aparato físico por su telemetría.
const DEVICE_MODE = params.get('device') === '1';
const STORE_KEY = 'admira-device:' + SCREEN;
// Sonido: la señal del gemelo (iframe) va muda; el aparato físico suena como el iPhone y el reloj (Carlos, 22-nov-2026:
// «el botón del volumen no está sonando»). Si el navegador no deja arrancar con sonido sin gesto, se arranca mudo y el
// primer toque lo enciende (device-mode.mjs → setSound).
const sound = { on: DEVICE_MODE };
// Pared (reloj + iPhone + Fold): en «sync» los tres emiten la playlist compartida (anclada al reloj del servidor → al
// fotograma); en «extended», además, cada uno pinta su trozo de la composición (assets/wall.mjs). /api/wall manda.
const WALL_MS = 5000;
const wall = { group: wallOf(SCREEN), mode: defaultWallMode(wallOf(SCREEN)) };
const isMirrorGroup = () => wall.group && wall.mode === 'sync' && WALLS[wall.group];
const effectiveScreen = () => isMirrorGroup() || (wall.group && wall.mode !== 'own' && WALLS[wall.group]) ? WALLS[wall.group].screen : SCREEN;
const leadOrientation = () => {
  const group = WALLS[wall.group], lead = group?.devices?.[group.screen];
  return lead && lead.w >= lead.h ? 'landscape' : 'portrait';
};
// Rendición del turno: la vertical en la esfera; en pared extendida la horizontal, que es la que cubre la pared (288 × 152 mm).
const pickFor = slot => (wall.mode === 'extended' && slot ? slot.landscape || slot.portrait || null : pickTrack(slot));
// En modo aparato el lienzo es la pantalla real del teléfono (sin bandas ni rótulos: pantalla completa y limpia como en el
// iPhone y el reloj; Carlos, 22-nov-2026) y se reajusta al plegar, desplegar o girar.
function fitViewport() {
  if (!DEVICE_MODE) return;
  const scale = Math.min(window.devicePixelRatio || 1, 2);
  const width = Math.max(320, Math.round(window.innerWidth * scale)), height = Math.max(320, Math.round(window.innerHeight * scale));
  if (width === SIZE.width && height === SIZE.height) return;
  SIZE = { width, height, radius: 0, island: false };
}
fitViewport();
window.addEventListener('resize', fitViewport);
const PLAYOUT_MS = 2500, PLAYLIST_MS = 12000, PROGRAM_MS = 500, STOCK_MS = 60000, PHYSICAL_MS = 2500;
const STOCK_INDEX = 'https://stock.admira.store/stock/index.json';

const twinOrigins = new Set(['https://www.ainimation.studio', 'https://ainimation.studio', 'https://admira.store', 'https://www.admira.store', 'http://127.0.0.1:9134', 'http://localhost:9134']);
let twinOrigin = '';
let exporting = false;
let playing = false;
let track = null;
let plan = null;
let clockOffset = 0;
let clock = { rtt: Infinity, at: 0 }; // la muestra de menor latencia manda (a lo NTP): una respuesta lenta desplazaba el reloj ±2 s
function adoptClock(serverNow, rtt) {
  const fresh = Date.now() - clock.at < 600000;
  if (fresh && rtt > clock.rtt * 1.5) return;
  const offset = serverNow + rtt / 2 - Date.now();
  if (!fresh || Math.abs(offset - clockOffset) > 250) clockOffset = offset;
  clock = { rtt, at: Date.now() };
}
let playlist = { rev: null, name: '', slots: [], ids: [] };
let sources = { draft: null, auto: [], tagged: [] };
let onAir = { source: 'none', id: '', title: '', index: -1, total: 0, paired: false };
let jump = { ms: 0, rev: null };
let pausedAt = null;
let physical = null; // última telemetría del reloj físico (apple-watch-sync.telemetryOf)
let pending = null; // orden del gemelo enviada al reloj físico: {nonce, action, expires}
let notice = '', noticeUntil = 0;

// Sin internet (modo aparato): lo último conocido en localStorage: playlist propia, dirigidas, etiquetadas, plan y reloj.
function persist() {
  if (!DEVICE_MODE) return;
  try { localStorage.setItem(STORE_KEY, JSON.stringify({ draft: sources.draft, auto: sources.auto, tagged: sources.tagged, plan, clockOffset, savedAt: Date.now() })); } catch { /* sin sitio: seguimos en memoria */ }
}
function restore() {
  if (!DEVICE_MODE) return;
  try {
    const saved = JSON.parse(localStorage.getItem(STORE_KEY) || 'null');
    if (!saved || typeof saved !== 'object') return;
    clockOffset = Number(saved.clockOffset) || 0;
    sources = { draft: saved.draft || null, auto: Array.isArray(saved.auto) ? saved.auto : [], tagged: Array.isArray(saved.tagged) ? saved.tagged : [] };
    plan = saved.plan && typeof saved.plan === 'object' ? saved.plan : { ok: true };
    composePlaylist();
    program();
  } catch { /* estado corrupto: se ignora */ }
}
let frameCount = 0;
const serverNow = () => Date.now() + clockOffset;

function controlNotice(message) { notice = message; noticeUntil = Date.now() + 7000; }

function makeTrack(item) {
  if (!item?.url) return null;
  const url = new URL(item.url);
  if (url.protocol !== 'https:') return null;
  const video = item.type === 'video' || item.type === 'animation';
  const media = document.createElement(video ? 'video' : 'img');
  if (video) { media.muted = !sound.on; media.playsInline = true; media.loop = true; media.preload = 'auto'; }
  media.crossOrigin = 'anonymous';
  media.src = url.href;
  return { media, url: url.href, video };
}

function setTrack(item) {
  if ((track?.url ?? null) === (item?.url ?? null)) return;
  if (track?.video) { track.media.pause(); track.media.removeAttribute('src'); track.media.load(); }
  track = makeTrack(item);
}

let lastSeekAt = 0;
function syncTrack(positionMs) {
  if (!track?.video) return;
  const media = track.media;
  if (media.paused && pausedAt === null) void media.play().catch(error => {
    // Sin gesto previo el navegador no deja sonido: mudo hasta el primer toque, pero nunca en negro.
    if (sound.on && /NotAllowed/i.test(error?.name || '')) { sound.on = false; media.muted = true; void media.play().catch(() => {}); }
  });
  // Resincronizar sólo con el vídeo en marcha (ni cargando ni buscando), con 1 s de margen y un salto cada 4 s como
  // mucho: cada medio segundo desde el arranque hacía que la pieza pareciera arrancar varias veces (Carlos, 22-nov-2026).
  if (!(Number.isFinite(media.duration) && media.duration > 0) || media.readyState < 3 || media.seeking || media.paused || Date.now() - lastSeekAt < 4000) return;
  const target = (positionMs / 1000) % media.duration;
  if (Math.abs(target - media.currentTime) > 1) { lastSeekAt = Date.now(); media.currentTime = target; }
}

function learnDuration(slot, at) {
  if (!slot?.guessed || !track?.video) return;
  const duration = track.media.duration;
  if (!Number.isFinite(duration) || duration <= 0) return;
  slot.seconds = Math.max(2, Math.ceil(duration));
  slot.guessed = false;
  if (at) jump = { ms: rebaseMs(playlist.slots, at.index, at.offsetMs, serverNow()), rev: playlist.rev };
}

function paintable() {
  if (!track) return null;
  return (track.video ? track.media.readyState >= 2 : track.media.complete && track.media.naturalWidth > 0) ? track.media : null;
}

function clear(source) {
  setTrack(null);
  onAir = { source, id: '', title: '', index: -1, total: 0, paired: false };
}

/** Qué va en la esfera ahora: playout si manda, si no la playlist propia por reloj de servidor (más el salto). */
function program() {
  if (!plan || pausedAt !== null) return;
  if (plan.power === 'off') return clear('off');
  if ((plan.variants || plan.item) && !(isMirrorGroup() && plan.screen && plan.screen !== effectiveScreen())) {
    setTrack(plan.variants?.portrait || plan.variants?.landscape || plan.item);
    const elapsed = serverNow() - Number(plan.updatedAt);
    if (plan.updatedAt && Number.isFinite(elapsed)) syncTrack(Math.max(0, elapsed));
    onAir = { source: 'playout', id: String(plan.item?.id || ''), title: String(plan.item?.title || ''), index: 0, total: 1, paired: Boolean(plan.variants?.landscape && plan.variants?.portrait) };
    return;
  }
  if (jump.rev !== playlist.rev) jump = { ms: 0, rev: playlist.rev };
  const at = slotAt(playlist.slots, serverNow() + jump.ms);
  if (!at) return clear('playlist');
  const piece = trackOf(pickFor(at.slot));
  setTrack(piece);
  syncTrack(at.offsetMs);
  learnDuration(at.slot, at);
  // El rótulo es el de la pieza que va en la esfera (la vertical si la hay), no el del turno (que toma la horizontal).
  onAir = { source: 'playlist', id: String(piece?.id || ''), title: piece?.title || at.slot.title, index: at.index, total: at.total, paired: at.slot.paired };
}

async function refreshPlayout() {
  const start = Date.now();
  try {
    const response = await fetch(API + '/api/playout?screen=' + (isMirrorGroup() ? effectiveScreen() : SCREEN), { cache: 'no-store', signal: AbortSignal.timeout(5000) });
    if (response.ok) {
      const next = await response.json();
      if (next.ok) {
        if (Number.isFinite(Number(next.serverNow))) adoptClock(Number(next.serverNow), Date.now() - start);
        plan = next;
        program();
        persist();
      }
    }
  } catch { if (DEVICE_MODE && !plan) { plan = { ok: true }; program(); } } finally { setTimeout(refreshPlayout, PLAYOUT_MS); } // sin red y sin nada guardado: autónomo
}

async function refreshPlaylist() {
  try { await fetchPlaylist(); } finally { setTimeout(refreshPlaylist, PLAYLIST_MS); }
}
async function fetchPlaylist() {
  try {
    const response = await fetch(API + '/api/playlist?screen=' + effectiveScreen(), { cache: 'no-store', signal: AbortSignal.timeout(8000) });
    if (response.ok) {
      const data = await response.json();
      const draft = data?.draft;
      if (data?.ok && draft && Array.isArray(draft.items)) {
        sources = { ...sources, draft, auto: (Array.isArray(data.auto) ? data.auto : []).map(item => ({ ...item, secondsGuessed: true })) };
        composePlaylist();
      }
    }
  } catch { /* la última playlist buena sigue */ }
}

async function refreshStock() {
  try {
    const response = await fetch(STOCK_INDEX, { cache: 'no-cache', signal: AbortSignal.timeout(20000) });
    if (response.ok) {
      const data = await response.json();
      const tagged = taggedForScreen(Array.isArray(data) ? data : data?.items || data?.assets || [], effectiveScreen());
      if (tagged.map(item => item.stockId).join(',') !== sources.tagged.map(item => item.stockId).join(',')) {
        sources = { ...sources, tagged };
        composePlaylist();
      }
    }
  } catch { /* sin índice siguen las que había */ } finally { setTimeout(refreshStock, STOCK_MS); }
}

function composePlaylist() {
  const draft = sources.draft;
  if (!draft) return;
  const seen = new Set(draft.items.map(item => String(item.stockId || item.id || '')));
  const extra = [];
  for (const item of [...sources.auto, ...sources.tagged]) {
    const id = String(item.stockId || item.id || '');
    if (!id || seen.has(id)) continue;
    seen.add(id);
    extra.push(item);
  }
  const rev = String(draft.rev) + (extra.length ? '+' + extra.map(item => item.stockId || item.id).join(',') : '');
  if (rev === playlist.rev) return;
  const items = [...draft.items, ...extra];
  const mirroring = Boolean(isMirrorGroup());
  const before = onAir.source === 'playlist' && pausedAt === null && !mirroring ? slotAt(playlist.slots, serverNow() + jump.ms) : null;
  const slots = mirroring ? composeMirrorSlots(items, leadOrientation()) : pairPlaylist(items);
  playlist = { rev, name: String(draft.name || ''), slots, ids: slots.map(slot => String(trackOf(pickFor(slot))?.id || '')) };
  const keep = before && onAir.id ? slots.findIndex(slot => String(trackOf(pickFor(slot))?.id || '') === onAir.id) : -1;
  jump = { ms: mirroring ? 0 : (keep >= 0 ? rebaseMs(slots, keep, before.offsetMs, serverNow()) : 0), rev };
  program();
  persist();
  // Pseudostreaming: en una pared se bajan las dos rendiciones (la vertical de la esfera y la horizontal de la pared).
  device?.playlistChanged(slots.flatMap(slot => wall.group ? [trackOf(slot.portrait), trackOf(slot.landscape)] : [trackOf(pickFor(slot))]).filter(Boolean));
}

/** Modo aparato: enciende o apaga el sonido de la pieza en antena y de las siguientes. */
function setSound(on) {
  sound.on = Boolean(on);
  if (track?.video) { track.media.muted = !sound.on; if (sound.on && track.media.paused && pausedAt === null) void track.media.play().catch(() => {}); }
}

// ── Transporte: pausa/reanuda, siguiente, anterior (gemelo, reloj físico) ──
function jumpToSlot(index) {
  if (onAir.source !== 'playlist' || !Number.isInteger(index) || index < 0 || index >= playlist.slots.length) return false;
  if (pausedAt !== null) resume();
  jump = { ms: jumpOffsetMs(playlist.slots, index, serverNow()), rev: playlist.rev };
  program();
  return true;
}
function pause() {
  if (pausedAt !== null) return;
  pausedAt = serverNow();
  if (track?.video) track.media.pause();
}
function resume() {
  if (pausedAt === null) return;
  jump = { ms: jump.ms - (serverNow() - pausedAt), rev: playlist.rev };
  pausedAt = null;
  if (track?.video) void track.media.play().catch(() => {});
  program();
}
function transport(action) {
  if (action === 'toggle') { if (pausedAt === null) pause(); else resume(); return true; }
  if ((action === 'next' || action === 'prev') && onAir.source === 'playlist' && playlist.slots.length) {
    const total = playlist.slots.length;
    return jumpToSlot((((onAir.index + (action === 'next' ? 1 : -1)) % total) + total) % total);
  }
  return false;
}

// ── Pared: modo compartido (own | sync | extended) ──
async function pollWall() {
  try {
    const next = await fetch(API + '/api/wall?screen=' + SCREEN, { cache: 'no-store', signal: AbortSignal.timeout(5000) }).then(r => r.ok ? r.json() : null);
    if (next && next.group && Object.hasOwn(WALLS, next.group) && validWallMode(next.mode) && (next.mode !== wall.mode || next.group !== wall.group)) {
      const before = effectiveScreen();
      wall.group = next.group;
      wall.mode = next.mode;
      if (effectiveScreen() !== before) {
        // Otra playlist: se vacía lo compuesto y se recarga al instante (la etiquetada del Stock entra en su ciclo).
        sources = { draft: null, auto: [], tagged: [] };
        playlist = { rev: null, name: '', slots: [], ids: [] };
        jump = { ms: 0, rev: null };
        if (onAir.source === 'playlist') clear('playlist');
        void fetchPlaylist();
      }
      else { playlist = { ...playlist, rev: null }; composePlaylist(); } // misma playlist, otra rendición (vertical ↔ horizontal)
      controlNotice(wall.mode === 'own' ? 'Cada aparato con su playlist' : wall.mode === 'sync' ? (wall.group === 'iphone-galleon' ? 'Espejo iPhone · Galleon: la misma playlist a la vez' : 'Pared sincronizada: los tres emiten lo mismo') : 'Pared extendida: una composición en las tres pantallas');
    }
  } catch { /* sin red: el modo que había */ } finally { setTimeout(pollWall, WALL_MS); }
}
async function setWallMode(mode) {
  if (!wall.group || !validWallMode(mode)) return;
  try {
    const response = await fetch(API + '/api/wall', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ group: wall.group, mode }), signal: AbortSignal.timeout(6000) });
    if (!response.ok) controlNotice([401, 403].includes(response.status) ? 'Inicia sesión en Admira TV con permiso de reproductor para cambiar la pared' : 'El mando rechazó el modo de pared');
  } catch { controlNotice('Sin respuesta del mando'); }
}

// ── Reloj físico: telemetría (real → virtual) y órdenes (virtual → real) por /api/apple-watch-state ──
async function pollPhysical() {
  if (DEVICE_MODE) return; // el aparato no se sigue a sí mismo: late y obedece (device-mode.mjs)
  try {
    const response = await fetch(API + STATE_API, { cache: 'no-store', signal: AbortSignal.timeout(5000) });
    if (response.ok) {
      const data = await response.json();
      physical = data?.state && typeof data.state === 'object' ? data.state : null;
      if (pending && controlPhase(pending, physical) !== 'pending') {
        controlNotice(controlPhase(pending, physical) === 'confirmed' ? 'El reloj físico ha aplicado la orden' : 'El reloj físico no ha confirmado la orden');
        pending = null;
      }
      for (const action of mirrorDecision({ local: { source: onAir.source, index: onAir.index, total: onAir.total, ids: playlist.ids, paused: pausedAt !== null }, physical, pending })) {
        if (action === 'pause') pause();
        else if (action === 'resume') resume();
        else if (Array.isArray(action) && action[0] === 'jump') jumpToSlot(action[1]);
      }
    }
  } catch { /* la red no interrumpe la emisión */ } finally { setTimeout(pollPhysical, PHYSICAL_MS); }
}

async function sendCommand(action) {
  if (DEVICE_MODE || !physicalOnline(physical)) return; // sin reloj en línea no hay nada que ordenar: el virtual ya ha cambiado
  const body = JSON.stringify({ screen: SCREEN, action });
  try {
    const response = await fetch(API + STATE_API, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body, signal: AbortSignal.timeout(6000) });
    if (!response.ok) {
      controlNotice([401, 403].includes(response.status) ? 'Inicia sesión en Admira TV con permiso de reproductor para mover el reloj físico' : 'El mando rechazó la orden');
      return;
    }
    const result = await response.json();
    pending = { nonce: result.nonce, action, expires: Date.now() + COMMAND_TTL_MS };
    controlNotice('Orden enviada al reloj físico · esperando su eco');
  } catch { controlNotice('Sin respuesta del mando'); }
}

window.addEventListener('message', event => {
  if (event.source !== window.parent || !twinOrigins.has(event.origin)) return;
  if (event.data?.type === 'admira:watch:subscribe') twinOrigin = event.origin;
  if (event.origin !== twinOrigin) return;
  if (event.data?.type === 'admira:watch:wall') { void setWallMode(event.data.mode); return; }
  if (event.data?.type !== 'admira:watch:control' || !validCommand(event.data)) return;
  if (transport(event.data.action)) void sendCommand(event.data.action);
});

async function publishFrame() {
  if (!twinOrigin || exporting) return;
  exporting = true;
  let frame;
  try {
    frame = await createImageBitmap(face);
    const phase = controlPhase(pending, physical);
    window.parent.postMessage({ type: 'admira:watch:frame', frame, playing, paused: pausedAt !== null, onAir,
      screen: SCREEN, width: SIZE.width, height: SIZE.height, wall: wall.group ? { group: wall.group, mode: wall.mode, screen: effectiveScreen() } : null,
      physical: physical ? { ...physical, online: physicalOnline(physical) } : null,
      pending: pending ? { action: pending.action, phase } : null,
      notice: Date.now() < noticeUntil ? notice : null }, twinOrigin, [frame]);
  } catch { frame?.close(); } finally { exporting = false; }
}

function clockText() {
  const now = new Date(serverNow());
  return String(now.getHours()).padStart(2, '0') + ':' + String(now.getMinutes()).padStart(2, '0');
}

setInterval(() => {
  const source = paintable();
  const counter = onAir.source === 'playlist' && onAir.total > 1 ? (onAir.index + 1) + '/' + onAir.total : '';
  const sourceW = source?.videoWidth || source?.naturalWidth || 0, sourceH = source?.videoHeight || source?.naturalHeight || 0;
  const slice = wall.group && wall.mode === 'extended' && source ? sliceFor(WALLS[wall.group], SCREEN, sourceW, sourceH) : null;
  paintWatch(face, source, { paused: pausedAt !== null, counter: DEVICE_MODE ? '' : counter, clock: DEVICE_MODE ? '' : clockText(), screen: SIZE, slice });
  playing = Boolean(source);
  frameCount++;
}, 100);
setInterval(() => void publishFrame(), 200);
setInterval(program, PROGRAM_MS);
let device = null;
restore();
if (DEVICE_MODE) {
  import('./device-mode.mjs').then(module => {
    device = module.start({ screen: SCREEN, size: SIZE, face, transport, setSound,
      snapshot: () => ({ onAir, paused: pausedAt !== null, playlistName: playlist.name, positionMs: track?.video ? Math.round(track.media.currentTime * 1000) : 0, playing, sound: sound.on && !(track?.video && track.media.muted) }),
      tracks: () => playlist.slots.map(slot => trackOf(pickTrack(slot))).filter(Boolean) });
  }).catch(() => controlNotice('No se pudo arrancar el modo aparato'));
}
void refreshPlayout();
void refreshPlaylist();
void pollWall();
void refreshStock();
void pollPhysical();
export { containFrame };
