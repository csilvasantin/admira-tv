import './content-title.js';
import { createMuteInfo, paintMuteInfo, capsuleTags } from './galleon-mute-info.mjs';
const muteInfo = createMuteInfo();
import './import-priorities.js';
// Player del Corsair Galleon 100 SD (encargo #7569). Pinta la LCD superior (16:9) con la señal de la flota y las 12
// teclas como NAVEGADOR de la playlist (Carlos, 16-nov-2026): previo, título y posición de las 6 piezas anteriores
// (dos filas de arriba) y las 6 siguientes (dos de abajo); tocar una tecla salta a esa pieza. Sólo hay una pista de
// vídeo (la horizontal): la vertical ya no se decodifica, y las teclas sólo se repintan al cambiar de pieza.
//   · playout (/api/playout): Custom · Dual H·V o extendido mandan, como en cualquier pantalla (sin saltos);
//   · pared /api/wall (grupo iphone-galleon, modo sync): exactamente la playlist del iPhone Pro Max, y si el latido
//     de iphone-pro-max es reciente (<20 s) el teclado pinta ese mismo turno (rendición landscape si la hay) al mismo
//     segundo; si el líder se cae, vuelve al reloj de servidor (23-nov-2026). Una tecla o la rueda sujetan el salto
//     local 8 s y luego el seguimiento se reanuda;
//   · autónomo: la playlist propia del teclado (/api/playlist?screen=…) emparejada H·V y anclada al reloj del
//     servidor (assets/galleon-schedule.mjs); un salto por tecla desplaza ese reloj hasta la siguiente revisión.
// El gemelo de admira.store se suscribe por postMessage (subscribe/select/live → frame/ended). El adaptador USB
// (tools/galleon-player, en el Mac o PC AdmiraNeXT donde esté enchufado) carga esta página con ?native=1: sólo él late en /signage/now, lee los
// fotogramas con window.admiraGalleonFrames(sinceKeys), salta con window.admiraGalleonJump(tecla) y maneja el
// transporte con window.admiraGalleonTransport('toggle'|'next'|'prev') desde la rueda derecha. Sólo en ese modo
// suena (por los altavoces de ese equipo), con el volumen que el adaptador escribe en window.admiraGalleonOutput desde la rueda
// izquierda; en el gemelo va mudo.
import { paintPlaylistCounter, playlistCounter, paintPlaylistTiming, playlistTiming } from './galleon-counter.mjs';
import { createExclusions } from './galleon-exclusions.mjs';
import { wrapTitle } from './galleon-layout.mjs';
import { paintLcd, paintKeys } from './galleon-layout.mjs';
import { composeMirrorSlots, jumpOffsetMs, navigatorWindow, pairPlaylist, rebaseMs, slotAt, taggedForScreen, trackOf } from './galleon-schedule.mjs';
import { LEAD_OVERRIDE_MS, LEAD_POLL_MS, followingLead, leadIsFresh, leadPositionSeconds, leadTrack, mergeLeadDocs, shouldSeek, slotForLeadItem } from './galleon-lead.mjs';
import { WALLS, defaultWallMode, validWallMode, wallOf } from './wall.mjs';

const params = new URLSearchParams(location.search);
const SCREEN = /^[a-z0-9][a-z0-9-]{1,79}$/.test(params.get('screen') || '') ? params.get('screen') : 'corsair-galleon-100';
const WALL_MS = 5000;
const wall = { group: wallOf(SCREEN), mode: defaultWallMode(wallOf(SCREEN)) };
const isMirrorGroup = () => wall.group && wall.mode === 'sync' && WALLS[wall.group];
const effectiveScreen = () => isMirrorGroup() || (wall.group && wall.mode !== 'own' && WALLS[wall.group]) ? WALLS[wall.group].screen : SCREEN;
const leadOrientation = () => {
  const group = WALLS[wall.group], lead = group?.devices?.[group.screen];
  return lead && lead.w >= lead.h ? 'landscape' : 'portrait';
};
const exclusions = createExclusions({ getItem: key => localStorage.getItem(key), setItem: (key, value) => localStorage.setItem(key, value) }, SCREEN);
const NATIVE = params.get('native') === '1';
const API = /^https:\/\/(www\.)?admira\.tv$/.test(location.origin) ? '' : 'https://admira.tv';
const NOW_API = 'https://api.admira.store/signage/now';
const PLAYOUT_MS = 2500, PLAYLIST_MS = 12000, PROGRAM_MS = 500, BEAT_MS = 10000, STOCK_MS = 60000;
const STOCK_INDEX = 'https://stock.admira.store/stock/index.json';


const lcd = document.querySelector('#galleon-lcd');
const mosaic = document.createElement('canvas');
const keys = Array.from(document.querySelectorAll('#galleon-keys canvas'));
const tracks = { landscape: null };
const twinOrigins = new Set(['https://admira.tv', 'https://www.admira.tv', 'https://admira.store', 'https://www.admira.store', 'https://ainimation.studio', 'https://www.ainimation.studio']);
let twinOrigin = '';
let exporting = false;
let playing = false;
let twinSelection = null;
let plan = null;
let leadNow = null; // latido combinado /signage/now + /api/device-state de la pantalla efectiva
let leadOverrideUntil = 0; // tras una tecla o la rueda, se sujeta el salto local unos segundos
let physical = null;
const requestedWheels = new Map();
let physicalSeen = 0;
let virtualSlot = null;
let virtualMuted = null;
let virtualPaused = false;
const usbStateEndpoint = '/api/galleon-usb-state';
let usbState = null;
function recentUsbState() {
  return usbState && performance.now() - usbState.readAt < 15000 ? usbState : null;
}
async function readUsbState() {
  try {
    if (!twinOrigin) return;
    const response = await fetch(usbStateEndpoint,{cache:'no-store',signal:AbortSignal.timeout(3500)});
    if (!response.ok) return;
    const {state} = await response.json();
    if (!state) { usbState = null; return; }
    if (usbState && state.at < usbState.at) return;
    usbState = {...state,readAt:performance.now()};
    for (const [wheel, wanted] of requestedWheels) {
      if (state.selection === wanted.nonce) requestedWheels.delete(wheel);
    }
    const pending = pendingSelection;
    if (pending?.direction && pending.nonce && state.selection === pending.nonce) {
      finishNavigation(pending,true);
      pendingSelection = null;
      controlNotice('Reproduciendo en el Corsair físico');
    }
    if (pending?.action && pending.nonce && state.selection === pending.nonce) {
      pendingSelection = null;
      const message = pending.action === 'mute' ? (state.muted ? 'Corsair silenciado' : 'Sonido del Corsair activado') :
        (state.paused ? 'Corsair en pausa' : 'Reproducción reanudada');
      controlNotice(message);
      if (pending.afterWheel) void requestPhysicalCommand(pending.afterWheel);
    }
  } catch { /* Keep the last fresh report during a transient fetch failure. */ }
  finally { setTimeout(readUsbState, 800); }
}
const isMirror = () => !NATIVE && twinSelection === null && virtualSlot === null;
async function readPhysical() {
  try {
    const options = {cache:'no-store', signal:AbortSignal.timeout(6000)};
    const [now, fleet] = await Promise.all([
      fetch(NOW_API + '?screen=' + encodeURIComponent(SCREEN), options).then(r => r.ok ? r.json() : null),
      fetch('https://api.admira.store/signage/screens', options).then(r => r.ok ? r.json() : null).catch(() => null)
    ]);
    if (now) {
      physical = now;
      for (const [wheel, request] of requestedWheels) {
        if (now.item?.playlist?.selection === request.nonce || now.item?.playback?.at > request.acceptedAt + 5000) requestedWheels.delete(wheel);
      }
      if (!(pendingSelection?.action && recentUsbState()) && pendingSelection?.nonce && now.item?.playlist?.selection === pendingSelection.nonce && (pendingSelection.action ? (pendingSelection.action === 'mute' ? now.item.playback?.wheelMuted : now.item.playback?.paused) === pendingSelection.active : pendingSelection.direction || now.item.id === pendingSelection.id)) {
        finishNavigation(pendingSelection,true);
        const {action, active, reverseAfterAck, afterWheel} = pendingSelection;
        pendingSelection = null;
        controlNotice(action === 'mute' ? (active ? 'Corsair silenciado' : 'Sonido del Corsair activado') :
          action === 'pause' ? (active ? 'Corsair en pausa' : 'Reproducción reanudada') : 'Reproduciendo en el Corsair físico');
        if (afterWheel) void requestPhysicalCommand(afterWheel);
        else if (action && reverseAfterAck) void requestPhysicalCommand({action, active:!active});
      }
      const age = fleet?.screens?.find(entry => entry.screen === SCREEN)?.age_seconds;
      physicalSeen = Number.isFinite(Number(age)) && age != null ? Date.now() - Number(age) * 1000 : Number(now.lastSeen);
    }
  } catch { /* Let the last report expire if the network goes away. */ }
  finally { setTimeout(readPhysical, 5000); }
}
function followPhysical() {
  const item = physical?.item;
  if (!item?.id || physical.standby || physical.producer !== 'galleon-usb-' + SCREEN ||
      !physicalSeen || Date.now() - physicalSeen > 180000) return clear('offline');
  const id = String(item.id);
  const index = playlist.slots.findIndex(slot => [slot.landscape, slot.portrait].some(t => String(t?.stockId || t?.id || '') === id));
  const slot = playlist.slots[index];
  const track = [slot?.landscape, slot?.portrait].map(trackOf).find(t => t?.id === id) ||
    (plan?.item?.id === id ? plan.item : null) || stockMedia.get(id);
  setTrack('landscape', track);
  const live = recentUsbState();
  const clock = live?.id === id ? live : item.playback;
  const requestedPause = pendingSelection?.action === 'pause' ? pendingSelection.active : requestedWheels.get('pause')?.active;
  const paused = requestedPause ?? live?.paused ?? clock?.paused ?? physical.health?.paused;
  const media = tracks.landscape?.video && tracks.landscape.media;
  if (media) {
    if (requestedPause === undefined && Number.isFinite(clock?.seconds) && Number.isFinite(clock?.at) && Number.isFinite(media.duration)) {
      const seconds = clock.seconds + (paused ? 0 : Math.max(0, Date.now() - clock.at) / 1000);
      const target = Math.min(seconds, media.duration);
      if (Math.abs(media.currentTime - target) > 1) media.currentTime = target;
    }
    if (paused) media.pause();
    else if (media.paused) void media.play().catch(() => {});
  }
  onAir = {id, source:slot ? 'playlist' : 'playout', title:String(item.title || ''), slotIndex:index,
    index:Number.isInteger(item.playlist?.index) ? item.playlist.index - 1 : index,
    total:item.playlist?.total || playlist.slots.length, paired:!!slot?.paired};
  refreshNavigator();
}
const stockMedia = new Map();
let clockOffset = 0; // serverNow − Date.now(), medido en cada sondeo del playout
let playlist = { rev: null, name: '', slots: [], ids: [] };
let priorityState={emergency:null,front:[],tail:[]}, priorityTurn=null;
let lastPriority='';
try {lastPriority=localStorage.getItem('adtv_priority_played:'+SCREEN)||'';} catch {}
let sources = { draft: null, auto: [], tagged: [] }; // lista manual del mando, dirigidas por la API y etiquetadas en el Stock
let onAir = { source: 'none', id: '', title: '', index: -1, total: 0, paired: false };
let jump = { ms: 0, rev: null }; // salto por tecla o rueda: desplaza el reloj; se olvida al cambiar la playlist
let stockTitles = new Map();
let stockTags = new Map();
function contentName(item, fallback) {
  const id = String(item?.stockId || item?.id || '');
  return stockTitles.get(id) || globalThis.AdmiraContentTitle(item || {}) || fallback || '';
}
let pausedAt = null; // reloj del servidor en el que se pausó (rueda derecha); en pausa el programa no toca nada
let keypad = { key: '', map: [], rev: 0, painted: false }; // navegador de teclas: qué turno enseña cada una; rev sube al repintar
let frameCount = 0;
let version = '';
let audio = { muted: true, volume: 0 };
const serverNow = () => Date.now() + clockOffset;

function stockTrack(item) {
  if (!item || !['image', 'video', 'animation'].includes(item.type)) return null;
  try {
    const url = new URL(item.url);
    if (url.origin === 'https://api.admira.store' && url.pathname.startsWith('/stock/asset/')) return item;
    if (url.origin === 'https://stock.admira.store' && url.pathname.startsWith('/stock/')) return item;
  } catch {}
  return null;
}

window.addEventListener('message', event => {
  if (event.source !== window.parent || !twinOrigins.has(event.origin)) return;
  if (event.data?.type === 'admira:galleon:subscribe') twinOrigin = event.origin;
  if (event.origin !== twinOrigin) return;
  if (!NATIVE && event.data?.type === 'admira:galleon:control') {
    const { action, key, id } = event.data;
    if (action === 'follow') {
      if (tracks.landscape?.video) tracks.landscape.media.loop = true;
      virtualSlot = null; virtualMuted = null; virtualPaused = false; twinSelection = null;
      program();
    } else if (['first','last','prev','next'].includes(action)) {
      if (!isMirror()) {
        finishNavigation({direction:action,requestId:event.data.requestId},false);
        return;
      }
      if (onAir.source !== 'playlist') {
        // The native player resolves the direction against its current playlist.
        void requestPhysicalCommand({direction:action}, event.data.requestId);
        return;
      }
      const target = navigationIndex(action, onAir.index, onAir.total);
      const key = reportedKeys().findIndex(entry => entry?.position === target + 1);
      const id = reportedKeys()[key]?.id;
      void requestPhysicalCommand(id ? {direction:action,key,id} : {direction:action}, event.data.requestId);
    } else if ((action === 'mute' || action === 'pause') && twinSelection === null) {
      const live = recentUsbState();
      if (pendingSelection) {
        if (pendingSelection.action === action) {
          if (!pendingSelection.nonce) {
            pendingSelection.reverseAfterAck = !pendingSelection.reverseAfterAck;
          } else {
            const active = !pendingSelection.active;
            pendingSelection = null;
            void requestPhysicalCommand({action, active});
          }
        } else if (pendingSelection.action) {
          const current = action === 'pause' ? live?.paused ?? physical?.item?.playback?.paused :
            live?.muted ?? physical?.item?.playback?.wheelMuted;
          if (typeof current === 'boolean') {
            const previous = pendingSelection.afterWheel;
            pendingSelection.afterWheel = {action, active:!(previous?.action === action ? previous.active : current)};
            controlNotice('Orden de rueda en espera');
          }
        }
        return;
      }
      const playback = physical?.item?.playback;
      const current = requestedWheels.get(action)?.active ?? (action === 'mute' ? live?.muted ?? playback?.wheelMuted ?? physical?.device?.audio?.muted : live?.paused ?? playback?.paused);
      if (!isMirror() || onAir.source === 'offline' || typeof current !== 'boolean' ||
          playback?.wheelControl !== true) {
        controlNotice('Ruedas físicas no disponibles · comprueba el adaptador USB');
        return;
      }
      void requestPhysicalCommand({action, active:!current});
    } else if (action === 'mute') {
      virtualMuted = !countersMuted();
      applyAudio();
      refreshNavigator();
    } else if (!priorityState.emergency && !priorityTurn && action === 'pause' && onAir.id) {
      if (!virtualSlot) {
        virtualPaused = Boolean(recentUsbState()?.paused ?? physical?.item?.playback?.paused ?? physical?.health?.paused);
        virtualSlot = { ...onAir };
      }
      virtualPaused = !virtualPaused;
      const media = tracks.landscape?.video && tracks.landscape.media;
      if (media && virtualPaused) media.pause();
      else if (media) void media.play().catch(() => {});
    } else if (!priorityState.emergency && !priorityTurn && action === 'key' && Number.isInteger(key) && key >= 0 && key < 12) {
      const entry = reportedKeys()[key];
      if (!entry || entry.id !== id || onAir.source === 'offline') return;
      virtualSlot = null;
      virtualMuted = null;
      virtualPaused = false;
      twinSelection = null;
      program();
      void requestPhysicalCommand({key, id:entry.id});
    }
    return;
  }
  if (event.data?.type === 'admira:galleon:live') {
    // El gemelo vuelve a la señal real: la misma que el teclado físico.
    if (twinSelection === null) return;
    twinSelection = null;
    program();
    return;
  }
  if (priorityState.emergency || priorityTurn) return;
  if (event.data?.type !== 'admira:galleon:select') return;
  const horizontal = stockTrack(event.data.landscape);
  const vertical = stockTrack(event.data.portrait);
  if (!horizontal || !vertical || !Number.isSafeInteger(event.data.sequence) || event.data.sequence === twinSelection) return;
  virtualSlot = null;
  virtualPaused = false;
  twinSelection = event.data.sequence;
  setTrack('landscape', horizontal);
  const track = tracks.landscape;
  if (track?.video) {
    track.media.loop = false;
    track.media.currentTime = 0;
    void track.media.play().catch(() => {});
  }
  onAir = { source: 'twin', id: String(horizontal.id || ''), title: contentName(horizontal, event.data.title), tags: capsuleTags(horizontal), index: 0, total: 1, paired: true };
  refreshNavigator();
});

const selectionEndpoint = '/api/galleon-selection';
let notice = '';
let noticeUntil = 0;
function controlNotice(message) {
  notice = message;
  noticeUntil = Date.now() + 7000;
}
function previewKeys() {
  const reported = reportedKeys();
  if (reported.length) return reported;
  // Older USB players report the current Stock ID, its one-based position and the physical total.
  const item = physical?.item;
  const position = item?.playlist?.index;
  const total = item?.playlist?.total;
  if (onAir.source !== 'playlist' || item?.id !== onAir.id || !Number.isInteger(position) ||
      !Number.isInteger(total) || position < 1 || position > total || onAir.slotIndex < 0) return [];
  return navigatorWindow(total, position - 1).map(index => {
    if (index === null) return null;
    const slot = playlist.slots[onAir.slotIndex + index - (position - 1)];
    const track = trackOf(slot?.landscape);
    return track ? {id:track.id, position:index + 1, title:slot.title || track.title} : null;
  });
}
function reportedKeys() {
  const map = physical?.item?.playlist?.keys;
  return Array.isArray(map) && map.length === 12 ? map : [];
}
let pendingSelection = null;
function finishNavigation(pending, confirmed) {
  if (!pending?.direction || !pending.requestId || !twinOrigin) return;
  window.parent.postMessage({type:'admira:galleon:navigation-result',
    requestId:pending.requestId, confirmed}, twinOrigin);
}

async function requestPhysicalCommand(pending, requestId) {
  if (pendingSelection && !pending.direction && (pendingSelection.action || pendingSelection.id === pending.id)) return;
  finishNavigation(pendingSelection, false);
  const payload = JSON.stringify(pending);
  pending.requestId = requestId;
  pendingSelection = pending;
  controlNotice(pending.action ? 'Enviando orden a la rueda física…' : 'Enviando selección al Corsair…');
  try {
    const response = await fetch(selectionEndpoint, {method:'POST', credentials:'same-origin',
      headers:{'Content-Type':'application/json'}, body:payload, signal:AbortSignal.timeout(6000)});
    if (pendingSelection !== pending) return;
    if (!response.ok) {
      finishNavigation(pending,false);
      pendingSelection = null;
      controlNotice([401,403].includes(response.status) ? 'Inicia sesión en Admira TV con permiso de reproductor' : 'El mando rechazó la selección');
      return;
    }
    const result = await response.json();
    if (pendingSelection !== pending) return;
    pending.nonce = result.nonce;
    if (pending.action) requestedWheels.set(pending.action,{nonce:result.nonce,active:pending.active,acceptedAt:Date.now()});
    if (pending.action && pending.reverseAfterAck) {
      pendingSelection = null;
      void requestPhysicalCommand({action:pending.action, active:!pending.active});
      return;
    }
    controlNotice('Esperando confirmación del teclado');
    setTimeout(() => {
      if (pendingSelection === pending) {
        finishNavigation(pending,false);
        pendingSelection = null;
        controlNotice('El teclado no ha confirmado el cambio. Comprueba los previos antes de repetir.');
      }
    }, 35000);
  } catch {
    if (pendingSelection === pending) { finishNavigation(pending,false); pendingSelection = null; controlNotice('Sin respuesta del mando'); }
  }
}

let wheelRequest = null;
let lastSelection = sessionStorage.getItem('galleon:lastSelection') || '';
const playerStartedAt = Date.now();
async function receivePhysicalCommands(beat) {
  try {
    if (!window.admiraGalleonOutput?.connected || SCREEN !== 'corsair-galleon-100') return;
    const response = await fetch(selectionEndpoint, {cache:'no-store', signal:AbortSignal.timeout(5000)});
    if (!response.ok) return;
    const {command} = await response.json();
    if (!command || command.nonce === lastSelection || command.expires <= Date.now() ||
        command.expires - 30000 < playerStartedAt) return;
    if (command.action === 'mute' || command.action === 'pause') {
      if (typeof command.active !== 'boolean' || (command.action === 'pause' && priorityState.emergency)) return;
      if (window.admiraGalleonOutput.wheelAck === command.nonce) {
        wheelRequest = null;
        lastSelection = command.nonce;
        sessionStorage.setItem('galleon:lastSelection', lastSelection);
        applyAudio();
        beat();
      } else wheelRequest = command;
      return;
    }
    wheelRequest = null;
    if (priorityState.emergency || priorityTurn ||
        plan?.item || plan?.variants || plan?.power === 'off') return;
    if (!keypad.painted) return;
    const index = command.direction ? navigationIndex(command.direction, onAir.index, playlist.slots.length) : keypad.map[command.key];
    if (!Number.isInteger(index) || (!command.direction && trackOf(playlist.slots[index]?.landscape)?.id !== command.id)) return;
    if (jumpToSlot(index)) {
      lastSelection = command.nonce;
      sessionStorage.setItem('galleon:lastSelection',lastSelection);
      beat();
    }
  } catch { /* Un fallo de red no interrumpe la emisión. */ }
  finally { setTimeout(() => receivePhysicalCommands(beat), 2000); }
}

function selectVirtualSlot(index, position) {
  const slot = playlist.slots[index];
  const track = trackOf(slot?.landscape);
  if (!track) return;
  virtualSlot = { source:'playlist', slotIndex:index, index:position, total:onAir.total,
    id:track.id, title:contentName(slot.landscape, slot.title), tags:capsuleTags(slot.landscape), paired:slot.paired };
  onAir = virtualSlot;
  virtualPaused = false;
  setTrack('landscape', track);
  if (tracks.landscape?.video) {
    tracks.landscape.media.loop = false;
    tracks.landscape.media.currentTime = 0;
    void tracks.landscape.media.play().catch(() => {});
  }
  refreshNavigator();
}

function readiness() {
  return { landscape: Boolean(paintable(tracks.landscape)), portrait: keypad.painted };
}

async function publishFrame() {
  if (!twinOrigin || exporting) return;
  exporting = true;
  let landscape, portrait;
  try {
    const framePlaying = playing;
    const ready = readiness();
    landscape = await createImageBitmap(lcd);
    portrait = await createImageBitmap(mosaic);
    window.parent.postMessage({ type: 'admira:galleon:frame', landscape, portrait, playing: framePlaying, ready, onAir, panel: { local: Boolean(virtualSlot || virtualMuted !== null), muted:pendingSelection?.action === 'mute' ? pendingSelection.active : requestedWheels.get('mute')?.active ?? countersMuted(),
      paused:pendingSelection?.action === 'pause' ? pendingSelection.active : requestedWheels.get('pause')?.active ?? (virtualSlot ? virtualPaused : Boolean(recentUsbState()?.paused ?? physical?.item?.playback?.paused ?? physical?.health?.paused)),
      pendingId:pendingSelection?.id ?? null,
      notice:Date.now() < noticeUntil ? notice : requestedWheels.size ? 'Orden enviada · esperando el estado físico actualizado' : (isMirror() && onAir.id && !reportedKeys().length ? "Previos de la playlist · actualiza el reproductor USB para controlarlos" : null),
      keys:isMirror() ? (onAir.source === 'offline' ? [] : reportedKeys()).map(entry => entry?.id ?? null) : keypad.map.map(index => trackOf(playlist.slots[index]?.landscape)?.id ?? null) } }, twinOrigin, [landscape, portrait]);
  } catch {
    landscape?.close();
    portrait?.close();
  } finally {
    exporting = false;
  }
}

function makeTrack(item) {
  if (!item?.url) return null;
  const url = new URL(item.url);
  if (url.protocol !== 'https:') return null;
  const audioOnly=item.type==='audio';
  const video = audioOnly || item.type === 'video' || item.type === 'animation';
  const media = document.createElement(audioOnly?'audio':video ? 'video' : 'img');
  if (video) {
    media.muted = true; // applyAudio() le da voz en modo nativo
    media.playsInline = true;
    media.loop = true;
    media.preload = 'auto';
  }
  media.crossOrigin = 'anonymous';
  media.src = url.href;
  return { media, url: url.href, video, audioOnly };
}

function setTrack(orientation, item) {
  const current = tracks[orientation];
  if ((current?.url ?? null) === (item?.url ?? null)) return;
  if (current?.video) {
    current.media.pause();
    current.media.removeAttribute('src');
    current.media.load();
  }
  const track = makeTrack(item);
  tracks[orientation] = track;
  if (orientation === 'landscape' && track?.video) track.media.onended = () => {
    if (virtualSlot && tracks.landscape === track && !virtualPaused && virtualSlot.source === 'playlist') {
      const next = playlist.slots[virtualSlot.slotIndex + 1];
      if (next && virtualSlot.index + 1 < virtualSlot.total) {
        const index = virtualSlot.slotIndex + 1;
        selectVirtualSlot(index, virtualSlot.index + 1);
      } else {
        virtualSlot = null;
        program();
      }
      return;
    }
    if (tracks.landscape === track && twinSelection !== null) {
      window.parent.postMessage({ type: 'admira:galleon:ended', sequence: twinSelection }, twinOrigin);
    }
  };
}

/** Lleva un vídeo a la posición del turno (ms desde su inicio); las imágenes no necesitan reloj. */
function syncTrack(track, positionMs) {
  if (!track?.video) return;
  const media = track.media;
  if (Number.isFinite(media.duration) && media.duration > 0) {
    const target = (positionMs / 1000) % media.duration;
    if (Math.abs(target - media.currentTime) > 0.4) media.currentTime = target;
  }
  if (media.paused) void media.play().catch(() => {});
}

/** Un turno con duración supuesta (pieza dirigida por etiqueta) toma la real del vídeo en cuanto se conoce,
 * manteniendo la posición en antena (el cambio de longitud del ciclo no debe mover la aguja). */
function learnDuration(slot, track, at) {
  if (!slot?.guessed || !track?.video) return;
  const duration = track.media.duration;
  if (!Number.isFinite(duration) || duration <= 0) return;
  slot.seconds = Math.max(2, Math.ceil(duration));
  slot.guessed = false;
  if (at && !(followingLead(wall.mode, effectiveScreen(), SCREEN) && leadIsFresh(leadNow, serverNow()))) jump = { ms: rebaseMs(playlist.slots, at.index, at.offsetMs, serverNow()), rev: playlist.rev };
}

function paintable(track) {
  if (!track || track.audioOnly) return null;
  return (track.video ? track.media.readyState >= 2 : track.media.complete && track.media.naturalWidth > 0) ? track.media : null;
}

function clear(source) {
  setTrack('landscape', null);
  onAir = { source, id: '', title: '', index: -1, total: 0, paired: false };
  refreshNavigator();
}

/** Decide qué va en la LCD ahora mismo: playout si manda, si no la playlist propia por reloj de servidor (más el salto). */
function program() {
  if (virtualSlot && !priorityState.emergency && !priorityTurn) return;
  if (isMirror()) return followPhysical();
  if (pausedAt !== null && !priorityState.emergency) return;
  if(priorityTurn && tracks.landscape?.video && tracks.landscape.url===priorityTurn.asset){
    const duration=tracks.landscape.media.duration;
    if(Number.isFinite(duration)&&duration>0)priorityTurn.until=priorityTurn.started+duration*1000;
  }
  const immediate=priorityState.emergency || priorityTurn;
  if(immediate && (priorityState.emergency || serverNow()<priorityTurn.until)){
    const track=trackOf(immediate);
    setTrack('landscape',track);
    if(tracks.landscape?.video && tracks.landscape.media.paused)void tracks.landscape.media.play().catch(()=>{});
    onAir={source:'playlist',id:immediate.stockId,title:contentName(immediate),tags:capsuleTags(immediate),index:0,total:priorityState.emergency?1:playlist.slots.length,paired:false};
    refreshNavigator();return;
  }
  priorityTurn=null;
  if (twinSelection !== null || !plan || pausedAt !== null) return;
  if (plan.power === 'off') return clear('off');
  // En espejo no manda un playout clavado en la pantalla propia (corsair-galleon-100); sólo el de la líder.
  if ((plan.variants || plan.item) && !(isMirrorGroup() && plan.screen && plan.screen !== effectiveScreen())) {
    setTrack('landscape', plan.variants?.landscape || plan.item);
    const elapsed = serverNow() - Number(plan.updatedAt);
    if (plan.updatedAt && Number.isFinite(elapsed)) syncTrack(tracks.landscape, Math.max(0, elapsed));
    onAir = { source: 'playout', id: String(plan.item?.id || ''), title: contentName(plan.variants?.landscape || plan.item, plan.item?.title), tags: capsuleTags(plan.variants?.landscape || plan.item), index: 0, total: 1, paired: Boolean(plan.variants?.landscape && plan.variants?.portrait) };
    refreshNavigator();
    return;
  }
  if (followingLead(wall.mode, effectiveScreen(), SCREEN) && leadIsFresh(leadNow, serverNow()) && serverNow() >= leadOverrideUntil) {
    const found = slotForLeadItem(playlist.slots, leadNow.item);
    if (found) {
      const landscape = leadTrack(found.slot);
      setTrack('landscape', landscape);
      const playback = leadNow.item.playback || {};
      const seconds = leadPositionSeconds(playback, serverNow(), playback.paused);
      const media = tracks.landscape?.video && tracks.landscape.media;
      if (media && Number.isFinite(seconds)) {
        const target = Number.isFinite(media.duration) && media.duration > 0 ? Math.min(seconds, media.duration) : seconds;
        if (shouldSeek(media.currentTime, target)) media.currentTime = target;
        if (playback.paused) media.pause();
        else if (media.paused) void media.play().catch(() => {});
      }
      onAir = { source: 'playlist', id: String(landscape?.id || ''), title: contentName(found.slot.landscape || found.slot.portrait, found.slot.title), tags: capsuleTags(found.slot.landscape || found.slot.portrait), index: found.index, total: found.total, paired: found.slot.paired };
      refreshNavigator();
      return;
    }
  }
  if (jump.rev !== playlist.rev) jump = { ms: 0, rev: playlist.rev };
  const at = slotAt(playlist.slots, serverNow() + jump.ms);
  if (!at) return clear('playlist');
  const landscape = trackOf(at.slot.landscape);
  setTrack('landscape', landscape);
  syncTrack(tracks.landscape, at.offsetMs);
  learnDuration(at.slot, tracks.landscape, at);
  onAir = { source: 'playlist', id: String(landscape?.id || ''), title: contentName(at.slot.landscape || at.slot.portrait, at.slot.title), tags: capsuleTags(at.slot.landscape || at.slot.portrait), index: at.index, total: at.total, paired: at.slot.paired };
  refreshNavigator();
}

async function refreshLead() {
  try {
    if (!followingLead(wall.mode, effectiveScreen(), SCREEN)) { leadNow = null; return; }
    const screen = encodeURIComponent(effectiveScreen());
    const options = { cache: 'no-store', signal: AbortSignal.timeout(5000) };
    const [nowDoc, stateDoc] = await Promise.all([
      fetch(NOW_API + '?screen=' + screen, options).then(r => r.ok ? r.json() : null).catch(() => null),
      fetch(API + '/api/device-state?screen=' + screen, options).then(r => r.ok ? r.json() : null).catch(() => null),
    ]);
    const merged = mergeLeadDocs(nowDoc, stateDoc, serverNow());
    if (merged) leadNow = merged;
  } catch {
    // Sin red: se conserva el último latido; a los 20 s deja de estar fresco y se vuelve al reloj de servidor.
  } finally {
    try { program(); } catch {}
    setTimeout(refreshLead, LEAD_POLL_MS);
  }
}

async function pollWall() {
  try {
    const next = await fetch(API + '/api/wall?screen=' + SCREEN, { cache: 'no-store', signal: AbortSignal.timeout(5000) }).then(r => r.ok ? r.json() : null);
    if (next && next.group && Object.hasOwn(WALLS, next.group) && validWallMode(next.mode) && (next.mode !== wall.mode || next.group !== wall.group)) {
      const before = effectiveScreen();
      const wasMirror = isMirrorGroup();
      wall.group = next.group;
      wall.mode = next.mode;
      if (effectiveScreen() !== before || wasMirror !== Boolean(isMirrorGroup())) {
        sources = { draft: null, auto: [], tagged: [] };
        playlist = { rev: null, name: '', slots: [], ids: [] };
        jump = { ms: 0, rev: null };
        plan = null;
        if (onAir.source === 'playlist' || onAir.source === 'playout') clear('playlist');
        void refreshPlaylist();
        void refreshStock();
        void refreshPlayout();
      } else { composePlaylist(); }
    }
  } catch {
    // Sin red: el modo que había.
  } finally {
    setTimeout(pollWall, WALL_MS);
  }
}

async function refreshPlayout() {
  const start = Date.now();
  try {
    const response = await fetch(API + '/api/playout?screen=' + (isMirrorGroup() ? effectiveScreen() : SCREEN), { cache: 'no-store', signal: AbortSignal.timeout(5000) });
    if (response.ok) {
      const next = await response.json();
      if (next.ok) {
        if (Number.isFinite(Number(next.serverNow))) clockOffset = Number(next.serverNow) + (Date.now() - start) / 2 - Date.now();
        plan = next;
        program();
      }
    }
  } catch {
    // Mantén el contenido ya cargado si falla un sondeo.
  } finally {
    setTimeout(refreshPlayout, PLAYOUT_MS);
  }
}

async function refreshPlaylist() {
  try {
    const response = await fetch(API + '/api/playlist?screen=' + effectiveScreen(), { cache: 'no-store', signal: AbortSignal.timeout(8000) });
    if (response.ok) {
      const data = await response.json();
      const draft = data?.draft;
      if (data?.ok && draft && Array.isArray(draft.items)) {
        // Piezas dirigidas a esta pantalla por la API (`auto`, sin repetir la manual, con 10 s fijos: la duración real se
        // aprende del vídeo). Se componen con la lista manual y con las etiquetadas en el Stock (refreshStock).
        sources = { ...sources, draft, auto: (Array.isArray(data.auto) ? data.auto : []).map(item => ({ ...item, secondsGuessed: true })) };
        composePlaylist();
      }
    }
  } catch {
    // La última playlist buena sigue en antena.
  } finally {
    setTimeout(refreshPlaylist, PLAYLIST_MS);
  }
}

/** Piezas del Stock etiquetadas con el nombre de esta pantalla (corsair-galleon-100), leídas del índice público. */
async function refreshStock() {
  try {
    const response = await fetch(STOCK_INDEX, { cache: 'no-cache', signal: AbortSignal.timeout(20000) });
    if (response.ok) {
      const data = await response.json();
      const rows = Array.isArray(data) ? data : data?.items || data?.assets || [];
      stockMedia.clear();
      for (const row of rows) if (row?.id && row.url) stockMedia.set(String(row.id), {id:String(row.id), type:row.type, url:row.url});
      stockTitles = new Map(rows.filter(row => row?.id).map(row => [String(row.id), globalThis.AdmiraContentTitle(row)]));
      stockTags = new Map(rows.filter(row => row?.id).map(row => [String(row.id), capsuleTags(row)]));
      if (stockTitles.get(onAir.id)) onAir.title = stockTitles.get(onAir.id);
      const tagged = taggedForScreen(rows, effectiveScreen());
      if (tagged.map(item => item.stockId).join(',') !== sources.tagged.map(item => item.stockId).join(',')) {
        sources = { ...sources, tagged };
        composePlaylist();
      }
    }
  } catch {
    // Sin índice, siguen las etiquetadas que ya había.
  } finally {
    setTimeout(refreshStock, STOCK_MS);
  }
}

/** La playlist que se emite: manual del mando + dirigidas por la API + etiquetadas en el Stock, sin repetir pieza. */
function composePlaylist() {
  const draft=sources.draft || {rev:0,items:[]};
  const seen = new Set(draft.items.map(item => String(item.stockId || item.id || '')));
  const extra = [];
  for (const item of [...sources.auto, ...sources.tagged]) {
    const id = String(item.stockId || item.id || '');
    if (!id || seen.has(id)) continue;
    seen.add(id);
    extra.push(item);
  }
  const mirroring = Boolean(isMirrorGroup());
  const baseRevision = String(draft.rev) + (extra.length ? '+' + extra.map(item => item.stockId || item.id).join(',') : '') + (mirroring ? '|mirror:' + leadOrientation() : '|excluded:' + exclusions.revision());
  const events=[priorityState.emergency,...priorityState.front,...priorityState.tail].filter(Boolean);
  const rev=baseRevision+'|priority:'+events.map(item=>item.event).join(',');
  if (rev === playlist.rev) return;
  // En espejo no aplican las exclusiones locales del Galleon: la lista tiene que ser la de la líder.
  const baseItems = (mirroring ? [...draft.items, ...extra] : [...draft.items, ...extra].filter(item => !exclusions.has(item)));
  const items = mirroring ? baseItems : AdmiraImportPriority.ordered(baseItems,priorityState);
  // Continuidad: si la pieza en antena sigue en la playlist nueva, sigue por donde iba (el ciclo anclado al reloj
  // saltaría a cualquier sitio al cambiar de longitud). Si no está, se vuelve al reloj puro.
  // En espejo el reloj es sólo el del servidor: un salto antiguo del Galleon no secuestra el turno.
  const before = onAir.source === 'playlist' && pausedAt === null && !mirroring ? slotAt(playlist.slots, serverNow() + jump.ms) : null;
  const slots = mirroring ? composeMirrorSlots(items, leadOrientation()) : pairPlaylist(items);
  // ids de todas las piezas (el adaptador celebra las que entran nuevas: jingle de recreativa y anillos parpadeando)
  playlist = { rev, name: String(draft.name || ''), slots, ids: [...new Set(items.map(item => String(item.stockId || item.id || '')).filter(Boolean))] };
  const sameId = slot => String(trackOf(slot.landscape)?.id || '') === onAir.id;
  const keep = before && onAir.id ? slots.findIndex(sameId) : -1;
  jump = { ms: mirroring ? 0 : (keep >= 0 ? rebaseMs(slots, keep, before.offsetMs, serverNow()) : 0), rev };
  program();
}

// ── Navegador de las 12 teclas: previos de las piezas vecinas en la playlist ──
const previews = new Map(); // url → Promise<lienzo 320×180 | null>
const PREVIEW = { width: 320, height: 180 };

/** Un fotograma de la pieza (vídeo: al 10 % o a los 2 s; imagen: entera) en un lienzo pequeño; null si no se puede. */
function previewOf(item) {
  const track = trackOf(item);
  if (!track) return Promise.resolve(null);
  if (previews.has(track.url)) return previews.get(track.url);
  const promise = new Promise(resolve => {
    const done = image => {
      if (!image) return resolve(null);
      const canvas = document.createElement('canvas');
      canvas.width = PREVIEW.width; canvas.height = PREVIEW.height;
      const context = canvas.getContext('2d');
      const sourceWidth = image.videoWidth || image.naturalWidth, sourceHeight = image.videoHeight || image.naturalHeight;
      if (!context || !sourceWidth || !sourceHeight) return resolve(null);
      const scale = Math.min(PREVIEW.width / sourceWidth, PREVIEW.height / sourceHeight);
      const width = Math.round(sourceWidth * scale), height = Math.round(sourceHeight * scale);
      context.fillStyle = '#000'; context.fillRect(0, 0, PREVIEW.width, PREVIEW.height);
      try { context.drawImage(image, Math.floor((PREVIEW.width - width) / 2), Math.floor((PREVIEW.height - height) / 2), width, height); } catch { return resolve(null); }
      resolve(canvas);
    };
    const timer = setTimeout(() => done(null), 20000);
    if (track.type === 'image') {
      const image = new Image();
      image.crossOrigin = 'anonymous';
      image.onload = () => { clearTimeout(timer); done(image); };
      image.onerror = () => { clearTimeout(timer); done(null); };
      image.src = track.url;
      return;
    }
    const video = document.createElement('video');
    video.crossOrigin = 'anonymous'; video.muted = true; video.playsInline = true; video.preload = 'auto';
    const finish = image => { clearTimeout(timer); done(image); video.removeAttribute('src'); video.load(); };
    video.onerror = () => finish(null);
    video.onloadeddata = () => {
      const target = Number.isFinite(video.duration) && video.duration > 0 ? Math.min(2, video.duration * 0.1) : 0;
      if (target <= 0 || Math.abs(video.currentTime - target) < 0.05) return finish(video);
      video.onseeked = () => finish(video);
      video.currentTime = target;
    };
    video.src = track.url;
  });
  previews.set(track.url, promise);
  return promise;
}

/** Qué turno enseña cada tecla ahora; si cambia (otra pieza en antena u otra playlist) repinta las 12 teclas. */
function countersMuted() { return virtualMuted ?? ((isMirror() || virtualSlot) ? (recentUsbState()?.muted ?? physical?.item?.playback?.wheelMuted ?? physical?.item?.playback?.muted ?? physical?.device?.audio?.muted) === true : NATIVE && window.admiraGalleonOutput?.muted === true); }
function refreshNavigator() {
  const total = onAir.source === 'playlist' ? playlist.slots.length : 0;
  const current = (isMirror() || virtualSlot) ? onAir.slotIndex ?? onAir.index : onAir.index;
  const map = navigatorWindow(total, current);
  if (isMirror() || virtualSlot) for (let key = 0; key < map.length; key++) {
    const pos = onAir.index + map[key] - current;
    if (map[key] != null && (pos < 0 || pos >= onAir.total)) map[key] = null;
  }
  const key = (isMirror() ? JSON.stringify(previewKeys().map(entry => entry && [entry.id, entry.position, entry.title, stockMedia.get(entry.id)?.url])) : '') + playlist.rev + ':' + onAir.source + ':' + onAir.index + ':' + map.join(',') + ':mute:' + countersMuted();
  if (key === keypad.key) return;
  keypad = { key, map, rev: keypad.rev + 1, painted: false };
  void paintNavigator(key);
}

async function paintNavigator(key) {
  const previewPage = isMirror() ? previewKeys() : [];
  const entries = isMirror() ? Array.from({length:12}, (_, keyIndex) => {
    const entry = onAir.source === 'offline' ? null : previewPage[keyIndex];
    if (!entry) return null;
    const track = stockMedia.get(entry.id) || trackOf(playlist.slots.find(slot => trackOf(slot.landscape)?.id === entry.id)?.landscape);
    const offset = entry.position - 1 - onAir.index;
    return {slot:{landscape:track}, title:entry.title, active:offset === 0, offset, next:offset > 0,
      position:entry.position, total:onAir.total, image:null};
  }) : keypad.map.map(index => {
    if (index === null) return null;
    const slot = playlist.slots[index];
    const offset = index - (onAir.slotIndex ?? onAir.index);
    return { slot, title: slot?.title || '', active: offset === 0, offset, next: offset > 0, position: onAir.index + offset + 1, total: (isMirror() || virtualSlot) ? onAir.total : playlist.slots.length, image: null };
  });
  const repaint = () => {
    if (keypad.key !== key) return; // ya hay otra ventana en marcha
    paintKeys({ mosaic, keys }, entries, { muted: countersMuted() });
    keypad.rev++;
    keypad.painted = true;
  };
  repaint(); // primero el texto: la tecla responde al instante aunque el previo tarde
  await Promise.all(entries.map(async entry => {
    if (!entry) return;
    entry.image = await previewOf(entry.slot?.landscape);
    if (entry.image) repaint();
  }));
  repaint();
}

/** Salta al turno `index` de la playlist propia (reanudando si estaba en pausa). Devuelve si había salto posible. */
function jumpToSlot(index) {
  if (onAir.source !== 'playlist' || twinSelection !== null || !Number.isInteger(index) || index < 0 || index >= playlist.slots.length) return false;
  if (pausedAt !== null) resume();
  jump = { ms: jumpOffsetMs(playlist.slots, index, serverNow()), rev: playlist.rev };
  if (followingLead(wall.mode, effectiveScreen(), SCREEN)) leadOverrideUntil = serverNow() + LEAD_OVERRIDE_MS;
  program();
  return true;
}

/** Toque en la tecla `key` (0…11, orden físico): salta a la pieza que enseña. */
function jumpToKey(key) {
  const index = keypad.map[key];
  return index === null || index === undefined ? false : jumpToSlot(index);
}

// ── Transporte (rueda derecha): pausa/reanuda, siguiente, anterior ──
function pause() {
  if (pausedAt !== null) return;
  pausedAt = serverNow();
  if (tracks.landscape?.video) tracks.landscape.media.pause();
}
function resume() {
  if (pausedAt === null) return;
  // El reloj siguió corriendo en pausa: se desplaza lo pausado para que la pieza siga por donde iba.
  const elapsed = serverNow() - pausedAt;
  if (priorityTurn) { priorityTurn.started += elapsed; priorityTurn.until += elapsed; }
  jump = { ms: jump.ms - elapsed, rev: playlist.rev };
  pausedAt = null;
  if (tracks.landscape?.video) void tracks.landscape.media.play().catch(() => {});
  program();
}
function removePaused() {
  if (pausedAt === null || onAir.source !== 'playlist' || twinSelection !== null) return { removed: false, paused: pausedAt !== null };
  const index = onAir.index;
  const slot = playlist.slots[index];
  if (!slot || String(trackOf(slot.landscape)?.id || '') !== onAir.id) return { removed: false, paused: true };
  try {
    const ids = exclusions.removeSlot(slot);
    if (!ids.length) return { removed: false, paused: true };
    pausedAt = null;
    composePlaylist();
    if (playlist.slots.length) jumpToSlot(Math.min(index, playlist.slots.length - 1));
    return { removed: true, ids, paused: false };
  } catch (error) { return { removed: false, paused: true, error: String(error.message || error) }; }
}
function navigationIndex(action, index, total) {
  if (!total) return -1;
  if (action === 'first') return 0;
  if (action === 'last') return total - 1;
  if (action === 'next') return (index + 1) % total;
  if (action === 'prev') return (index + total - 1) % total;
  return -1;
}
function transport(action) {
  if (action === 'toggle') { if (pausedAt === null) pause(); else resume(); }
  else if (['first','last','next','prev'].includes(action)) {
    if (priorityState.emergency || priorityTurn || plan?.power === 'off' || onAir.source !== 'playlist' || !playlist.slots.length) return { paused: pausedAt !== null, index: onAir.index, moved: false };
    const total = playlist.slots.length;
    const moved = jumpToSlot(navigationIndex(action, onAir.index, total));
    return {paused:pausedAt !== null, index:onAir.index, moved};
  }
  return { paused: pausedAt !== null, index: onAir.index, moved: action !== 'toggle' };
}

/** Volumen de las ruedas (window.admiraGalleonOutput.volume/muted): suena sólo cuando el teclado recibe la señal.
 * Fuera del adaptador la página va muda. */
function applyAudio() {
  if (pausedAt !== null && tracks.landscape?.video && !tracks.landscape.media.paused) tracks.landscape.media.pause();
  const output = !NATIVE && virtualMuted !== null ? {connected:true, muted:virtualMuted, volume:1} : NATIVE && window.admiraGalleonOutput && typeof window.admiraGalleonOutput === 'object' ? window.admiraGalleonOutput : null;
  const volume = output && Number.isFinite(Number(output.volume)) ? Math.min(1, Math.max(0, Number(output.volume))) : 0;
  audio = { muted: !output?.connected || output.muted === true || volume === 0, volume };
  for (const [orientation, track] of Object.entries(tracks)) {
    if (!track?.video) continue;
    const sounds = orientation === 'landscape' && !audio.muted;
    if (track.media.muted === sounds) track.media.muted = !sounds;
    if (sounds && Math.abs(track.media.volume - volume) > 0.001) track.media.volume = volume;
  }
}

// ── Adaptador USB (?native=1): fotogramas para el teclado, saltos, volumen y latido en la flota ──
if (NATIVE) {
  // La LCD va en cada llamada; las teclas sólo cuando han cambiado desde `sinceKeys` (el adaptador recuerda keysRev).
  window.admiraGalleonFrames = sinceKeys => {
    try {
      const frames = { wheelRequest, frame: frameCount, playing, paused: pausedAt !== null, ready: readiness(), onAir, pieces: playlist.ids, keysRev: keypad.rev, landscape: lcd.toDataURL('image/jpeg', 0.85) };
      if (keypad.painted && keypad.rev !== sinceKeys) frames.keys = mosaic.toDataURL('image/jpeg', 0.85);
      return frames;
    } catch (error) {
      return { frame: frameCount, error: String(error?.message || error) };
    }
  };
  window.admiraGalleonJump = key => jumpToKey(Number(key));
  window.admiraGalleonTransport = action => transport(String(action));
  window.admiraGalleonRemovePaused = removePaused;
  // Un productor ESTABLE por pantalla: /signage/now concede la pantalla al primer productor que late y rechaza (409)
  // a cualquier otro durante 3 min. Con un id aleatorio por perfil/origen, cada arranque del adaptador perdía la
  // pantalla frente a su propia carga anterior (pasó el 13-nov-2026 entre la prueba local y la de producción).
  const producer = 'galleon-usb-' + SCREEN;
  fetch(API + '/version.json', { cache: 'no-store' }).then(r => r.json()).then(data => { version = String(data?.version || ''); }).catch(() => {});
  // Máquina del latido (23-nov-2026): la manda el adaptador (usb-11, hostname mapeado: AdmiraNeXT01…05, MacStudio, MacMini…).
  // Un adaptador anterior (usb-10) no la manda; sólo estuvo instalado en el Mac Studio, de ahí el valor heredado.
  const machineOf = output => typeof output.machine === 'string' && /^[A-Za-z0-9][A-Za-z0-9 ._-]{0,39}$/.test(output.machine) ? output.machine : 'MacStudio';
  const beat = () => {
    // window.admiraGalleonOutput lo escribe el adaptador: si el teclado no recibe la señal (Elgato o el
    // controlador Starbucks tienen el USB) la flota lo ve en reposo, no «en antena» por lo que diga la API.
    const output = window.admiraGalleonOutput && typeof window.admiraGalleonOutput === 'object' ? window.admiraGalleonOutput : { connected: false };
    // Varios equipos con adaptador: sólo late el que tiene el teclado enchufado. Sin teclado aquí (present === false)
    // no se late ni en reposo: el reposo de este equipo pisaría el «en antena» del que sí lo tiene (mismo productor).
    if (output.present === false) return;
    const ready = readiness();
    const item = onAir.id || onAir.title ? { id: onAir.id, title: onAir.title, type: tracks.landscape?.video ? 'video' : 'image',
      playback: {wheelControl:output.wheelControl === true, wheelMuted:output.muted === true, seconds:tracks.landscape?.media.currentTime || 0, at:Date.now(), paused:pausedAt !== null, muted:audio.muted},
      playlist: { selection:lastSelection, keys:Array.from({length:12}, (_, key) => {
        const index = keypad.map[key];
        const slot = playlist.slots[index];
        const track = trackOf(slot?.landscape);
        return track ? {id:track.id, 
          position:index + 1, title:String(slot.title || track.title || '').slice(0,100)} : null;
      }), name: playlist.name, index: onAir.index + 1, total: onAir.total, source: onAir.source, paired: onAir.paired } } : null;
    const options = { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({
      screen: SCREEN, producer, item, standby: !(playing && output.connected), role: 'galleon', version,
      device: {
        display: { width: 720, height: 384, cssWidth: 720, cssHeight: 384, viewportWidth: innerWidth, viewportHeight: innerHeight, devicePixelRatio: 1, orientation: 'landscape', keys: '3×4 · 160 px · navegador', mosaic: '480×640' },
        system: { os: typeof output.os === 'string' && output.os ? output.os.slice(0, 20) : 'macOS', platform: window.navigator.platform || '', language: window.navigator.language || '', timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || '' },
        hardware: { dedicated: true, model: 'Corsair Galleon 100 SD', serial: String(output.serial || '') },
        software: { player: 'Corsair Galleon 100 SD', playerVersion: String(output.version || ''), webRelease: version, engine: 'Chromium headless', userAgent: window.navigator.userAgent },
        audio: { muted: audio.muted, volume: audio.volume, playing: playing && !audio.muted && pausedAt === null },
        network: { online: window.navigator.onLine !== false },
      },
      health: { source: 'live', ready, output: output.connected ? 'usb' : 'yielded', frame: frameCount, jump: jump.ms !== 0, paused: pausedAt !== null },
      loc: 'corsair', locName: 'Corsair Galleon 100 SD', machine: machineOf(output),
    }) };
    if (SCREEN !== 'corsair-galleon-100') { void fetch(NOW_API,options).catch(()=>{}); return; }
    void fetch(usbStateEndpoint,options).then(response => {
      if (response.status >= 500 || response.status === 404) return fetch(NOW_API,options);
    },()=>fetch(NOW_API,options)).catch(()=>{});
  };
  let lastWheelState = '';
  setInterval(() => {
    const output = window.admiraGalleonOutput;
    if (!output?.connected) { lastWheelState = ''; return; }
    const key = [output.muted,pausedAt !== null,lastSelection].join('|');
    if (key !== lastWheelState) { lastWheelState = key; beat(); }
  },200);
  void receivePhysicalCommands(beat);
  setTimeout(beat, 2000);
  setInterval(beat, BEAT_MS);
}

setInterval(() => {
  applyAudio();
  refreshNavigator();
  const landscape = paintable(tracks.landscape);
  paintLcd(lcd, landscape);
  if(!priorityState.emergency)paintPlaylistCounter(lcd, (isMirror() || virtualSlot) && countersMuted() && onAir.source === 'playlist' ? {text:(onAir.index + 1) + '/' + onAir.total, color:'#ff6565'} : playlistCounter(onAir, playlist.slots, { muted: countersMuted() }));
  const timedSlot = (isMirror() || virtualSlot) ? (playlist.slots[onAir.slotIndex] && {index:onAir.index, slot:playlist.slots[onAir.slotIndex], offsetMs:(tracks.landscape?.media.currentTime || 0) * 1000}) : slotAt(playlist.slots, (pausedAt ?? serverNow()) + jump.ms);
  if(!priorityState.emergency)paintPlaylistTiming(lcd, playlistTiming(onAir, timedSlot, { muted: countersMuted() }));
  const muted = countersMuted();
  const key = onAir.id || onAir.title;
  paintMuteInfo(lcd, muteInfo(key, muted && !priorityState.emergency, onAir.title,
    stockTags.get(onAir.id) || onAir.tags, performance.now()));
  if (!muted && (virtualPaused || pausedAt !== null || (isMirror() && (recentUsbState()?.paused ?? physical?.item?.playback?.paused ?? physical?.health?.paused))) && onAir.title) {
    const ctx = lcd.getContext('2d');
    ctx.save();
    ctx.font = 'bold 32px system-ui, sans-serif';
    const width = lcd.width - 32;
    const lines = wrapTitle(ctx, onAir.title, width, 3);
    const height = lines.length * 40 + 20;
    const top = (lcd.height - height) / 2;
    ctx.fillStyle = 'rgba(0,0,0,0.85)';
    ctx.fillRect(0, top, lcd.width, height);
    ctx.fillStyle = '#fff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    lines.forEach((line, i) => ctx.fillText(line, lcd.width / 2, top + 30 + i * 40, width));
    ctx.restore();
  }
  playing = Boolean(landscape);
  frameCount++;
}, 100);

setInterval(() => void publishFrame(), 200);
setInterval(program, PROGRAM_MS);
AdmiraImportPriority.watch({screen:SCREEN,origin:API,onChange(state){
  priorityState=state;
  const next=state.front[0];
  if(state.emergency){priorityTurn=null;twinSelection=null;pausedAt=null;}
  else if(next && next.event!==lastPriority){
    lastPriority=next.event;
    try{localStorage.setItem('adtv_priority_played:'+SCREEN,lastPriority);}catch{}
    priorityTurn={...next,started:serverNow(),until:serverNow()+next.seconds*1000};twinSelection=null;pausedAt=null;
  }
  composePlaylist();program();
}});
if (!NATIVE) { void readPhysical(); void readUsbState(); }
void pollWall();
void refreshPlayout();
void refreshPlaylist();
void refreshLead();
void refreshStock();
