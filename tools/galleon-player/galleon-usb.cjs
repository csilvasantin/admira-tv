#!/usr/bin/env node
'use strict';
// Adaptador USB del Corsair Galleon 100 SD (encargo #7569, Neo, 13-nov-2026).
// Carga https://admira.tv/galleon?native=1 en un Chrome SIN ventana (headless: nada aparece en los monitores de
// Carlos ni se roba el foco), lee lo que expone window.admiraGalleonFrames() y lo vuelca por USB con
// @elgato-stream-deck/node, la misma librería que el controlador Starbucks de AdmiraCorsair: la LCD superior
// (720×384, el player) a cada fotograma y las 12 teclas (160×160) sólo cuando cambian, porque desde el 16-nov-2026
// son el navegador de la playlist (previos de las 6 piezas anteriores y las 6 siguientes); tocar una tecla salta
// a esa pieza (window.admiraGalleonJump). Cede siempre el teclado: si Elgato Stream Deck
// o ese controlador tienen el USB, espera sin tocarlo; mantener la tecla 12 un segundo lo devuelve a Elgato.
// Guarda en ~/.admira-galleon lo último que salió por USB (last-lcd.png, last-keys.png): la captura real.
// Multiplataforma desde el 23-nov-2026 (usb-11, Woz, Carlos t1372u/t1373u): macOS y Windows (PCs AdmiraNeXT01…05 de
// Planeta 7). Lo que cambia entre sistemas vive en galleon-platform.cjs. Sólo late quien tiene el teclado enchufado:
// sin Galleon en el USB no hay Chrome ni latido (standby honesto en status.json) y el latido lleva el nombre real
// de la máquina (machineName), ya no 'MacStudio' fijo.
// Suena por los altavoces del ordenador donde está enchufado. Rueda izquierda = volumen (girar sube o baja a saltos de 5 %, pulsar silencia;
// anillo verde con el nivel, rojo en silencio). Rueda derecha = transporte (pulsar pausa o reanuda, girar a la derecha
// pasa a la siguiente pieza y a la izquierda a la anterior; anillo azul en marcha, ámbar en pausa). Si hay un reloj
// LaMetric configurado (lametric.json), enseña el título de la pieza en antena. Cuando entra una pieza nueva en la
// playlist: jingle de recreativa por los altavoces y anillos parpadeando.
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const { execFile, spawn } = require('node:child_process');
const platform = require('./galleon-platform.cjs');
const { LCD, MOSAIC, dataUrlToBuffer, keyTiles, createExitGesture, createKeyTaps, createVolumeControl, createTransportControl, ringColors, transportRing, clampVolume, lametricText, arcadeFlicker, arcadeJingle, newPieces } = require('./galleon-frames.cjs');

const RUNTIME = process.env.ADMIRA_GALLEON_HOME || path.join(os.homedir(), '.admira-galleon');
const SCREEN = /^[a-z0-9][a-z0-9-]{1,79}$/.test(process.env.ADMIRA_GALLEON_SCREEN || '') ? process.env.ADMIRA_GALLEON_SCREEN : 'corsair-galleon-100';
const PAGE_URL = process.env.ADMIRA_GALLEON_URL || ('https://admira.tv/galleon?screen=' + SCREEN + '&native=1');
/**
 * Chrome propio del adaptador: Chrome for Testing, que instala el instalador (macos-galleon.command o
 * admiranext-galleon.ps1) en <RUNTIME>/browsers. No vale el Google Chrome del usuario: lanzado sin ventana, macOS lo
 * daba por «ya abierto» y el Dock, Spotlight y los enlaces dejaban de abrir el Chrome de Carlos (16-nov-2026). El de
 * pruebas tiene otro bundle id y no interfiere. En Windows no hay último recurso: sin Chrome for Testing no arranca.
 */
const OS = process.platform;
const CHROME = process.env.ADMIRA_GALLEON_CHROME || platform.chromeForTesting(RUNTIME, { platform: OS, readdir: dir => fs.readdirSync(dir), exists: file => fs.existsSync(file) }) || platform.chromeFallback(OS);
// Nombre del equipo en el latido: ADMIRA_GALLEON_MACHINE, o machine.txt (lo deja el instalador con -Maquina), o el hostname mapeado.
const MACHINE = platform.machineName(os.hostname(), { ADMIRA_GALLEON_MACHINE: process.env.ADMIRA_GALLEON_MACHINE || (() => { try { return fs.readFileSync(path.join(RUNTIME, 'machine.txt'), 'utf8').trim(); } catch { return ''; } })() });
const FEATURES = platform.features(OS);
const ICUE = process.env.ADMIRA_GALLEON_ICUE === 'compartir' ? 'compartir' : 'ceder';
const ABSENT_CLOSE_MS = Math.max(1000, Number(process.env.ADMIRA_GALLEON_ABSENT_MS) || 30000); // sin teclado 30 s seguidos: se cierra Chrome (no decodifica vídeo para nadie)
const FPS = Math.min(15, Math.max(2, Number(process.env.ADMIRA_GALLEON_FPS) || 10));
const VERSION = 'usb-11';
const ARCADE_FILE = path.join(RUNTIME, 'arcade.wav');
const LAMETRIC_FILE = path.join(RUNTIME, 'lametric.json');
const VOLUME_FILE = path.join(RUNTIME, 'volume.json');
const STOP_FILE = path.join(RUNTIME, 'stop.flag'); // el instalador de Windows pide la parada limpia así (no hay SIGTERM)
const STARBUCKS_READY = platform.starbucksReadyFile(os.homedir(), OS, process.env);

fs.mkdirSync(RUNTIME, { recursive: true });
const load = name => require(require.resolve(name, { paths: [RUNTIME, __dirname] }));
const { listStreamDecks, openStreamDeck } = load('@elgato-stream-deck/node');
const sharp = load('sharp');
const puppeteer = load('puppeteer-core');

const log = message => fs.appendFileSync(path.join(RUNTIME, 'player.log'), new Date().toISOString() + ' ' + message + '\n');
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const processAlive = pid => { try { process.kill(pid, 0); return true; } catch { return false; } };
const starbucksRunning = () => { try { const ready = JSON.parse(fs.readFileSync(STARBUCKS_READY, 'utf8')); return Number.isInteger(ready.pid) && processAlive(ready.pid); } catch { return false; } };

let holderAt = 0, holderName = '';
/**
 * Quién tiene el teclado ahora: Elgato Stream Deck, Corsair iCUE o el controlador Starbucks. Se mira como mucho una vez
 * por segundo y sin bloquear (ps en macOS, tasklist en Windows, siempre sin ventana: windowsHide).
 */
function processList() {
  const command = platform.processCommand(OS);
  return new Promise(resolve => execFile(command.file, command.args, { encoding: 'utf8', windowsHide: true, timeout: 5000, maxBuffer: 4 << 20 },
    (error, stdout) => resolve(error ? null : command.parse(stdout))));
}
async function holder() {
  if (Date.now() - holderAt < 1000) return holderName;
  holderAt = Date.now();
  const list = await processList();
  if (list) holderName = platform.holderFrom(list, { platform: OS, icue: ICUE, starbucks: starbucksRunning() });
  return holderName;
}

let device = null, serial = '', browser = null, page = null, closing = false, lastFrame = -1, lastKeys = -1, sent = 0, lastSaved = 0, yielding = '';
let told = null, toldAt = 0, hookWaitSince = Date.now();
let arrowHelper = null, arrowsReady = false;
function startArrows() {
  // Ctrl+flechas sólo en macOS (helper IOKit). En Windows el HID del teclado lo abre el sistema en exclusiva: no hay flechas.
  if (!FEATURES.arrows || arrowHelper) return;
  const helper = path.join(RUNTIME, 'galleon-arrows');
  if (!fs.existsSync(helper)) { log('flechas: sin helper galleon-arrows'); return; }
  arrowHelper = spawn(helper, [], {stdio:['ignore','pipe','pipe'], windowsHide: true});
  arrowHelper.on('error', error => log('flechas: ' + error.message));
  arrowHelper.stderr.on('data', line => log('flechas: ' + String(line).trim()));
  arrowHelper.on('close', () => { arrowsReady = false; arrowHelper = null; });
  require('node:readline').createInterface({input:arrowHelper.stdout}).on('line', action => {
    if (action === 'ready') { arrowsReady = true; return; }
    if (device && !closing && ['first','last','prev','next'].includes(action))
      enqueueWheel(() => device && !closing && transportAction(action));
  });
}
let wheelPageReady = false;
let knownPieces = null; // ids de la playlist que ya conocemos (para celebrar las nuevas)
let present = false, absentSince = Date.now();
const presence = platform.createPresence({ misses: 2 });
const status = extra => fs.writeFileSync(path.join(RUNTIME, 'status.json'), JSON.stringify({ pid: process.pid, screen: SCREEN, url: PAGE_URL,
  machine: MACHINE, platform: OS, features: FEATURES, icue: ICUE, present, standby: !device ? (present ? (yielding ? 'cedido' : 'preparando') : 'sin teclado') : '', browser: Boolean(browser),
  serial, connected: Boolean(device), yielding, wheelPageReady, arrowsReady, frames: sent, fps: FPS, version: VERSION, chrome: CHROME, audio, paused, lametric: lametric ? { host: lametric.host, shown: lametricShown } : null,
  pieces: knownPieces || [], at: Date.now(), ...extra })); // pieces: ids de la playlist (la tinta china repinta solo con piezas nuevas)

// ── Volumen: las dos ruedas del teclado. Se recuerda entre arranques en volume.json. ──
function loadVolume() {
  try { const saved = JSON.parse(fs.readFileSync(VOLUME_FILE, 'utf8')); return { volume: clampVolume(saved.volume), muted: saved.muted === true }; } catch { return { volume: 0.5, muted: false }; }
}
let audio = loadVolume();
const volumeControl = createVolumeControl(state => {
  audio = state;
  try { fs.writeFileSync(VOLUME_FILE, JSON.stringify(state)); } catch {}
  log('volumen ' + Math.round(state.volume * 100) + '%' + (state.muted ? ' · silencio' : ''));
  void showVolume();
  status();
}, audio);
/** Pinta el nivel en el anillo de LEDs del dial izquierdo (volumen). */
async function showVolume(target = device) {
  if (!target || celebrating) return;
  try { await target.setEncoderRingColors(0, ringColors(audio)); } catch (error) { log('anillo-error ' + error.message); }
}

// ── LaMetric Time (Carlos, 16-nov-2026): el reloj de LEDs enseña el título de la pieza en antena por su API local. ──
// Configuración en ~/.admira-galleon/lametric.json {"host":"192.168.86.20","key":"…"} (clave de developer.lametric.com,
// sólo en este Mac, nunca en el repo ni en el registro). Sin fichero, no se hace nada. Una notificación con cycles 0
// se queda en el reloj hasta que se sustituye (al cambiar de pieza) o se retira (cuando el teclado deja de emitir).
function loadLametric() {
  try {
    const config = JSON.parse(fs.readFileSync(LAMETRIC_FILE, 'utf8'));
    return /^[A-Za-z0-9.\-]+$/.test(String(config.host || '')) && typeof config.key === 'string' && config.key ? { host: config.host, key: config.key } : null;
  } catch { return null; }
}
const lametric = loadLametric();
let lametricShown = '', lametricId = null, lametricRetryAt = 0;
async function lametricRequest(method, pathname, body) {
  const auth = Buffer.from('dev:' + lametric.key).toString('base64');
  const response = await fetch('http://' + lametric.host + ':8080/api/v2' + pathname, { method, headers: { Authorization: 'Basic ' + auth, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(5000) });
  if (!response.ok) throw new Error('HTTP ' + response.status);
  return response.json().catch(() => null);
}
async function lametricDismiss() {
  if (lametricId === null) return;
  const id = lametricId;
  lametricId = null;
  try { await lametricRequest('DELETE', '/device/notifications/' + encodeURIComponent(id)); } catch {}
}
let lametricBusy = Promise.resolve();
/** Enseña `text` en el reloj (o lo retira si va vacío); sólo actúa cuando cambia. Las llamadas se encadenan. */
function lametricShow(text) {
  // Alternate playlist information with the native clock, including while paused.
  if (Math.floor(Date.now() / 15000) % 2 === 1) text = '';
  if (!lametric || text === lametricShown || Date.now() < lametricRetryAt) return;
  lametricShown = text;
  lametricBusy = lametricBusy.then(async () => {
    await lametricDismiss();
    try {
      if (!text) {
        const clock = await lametricRequest('GET', '/device/apps/com.lametric.clock');
        const id = Object.keys(clock?.widgets || {})[0];
        if (id) await lametricRequest('PUT', '/device/apps/com.lametric.clock/widgets/' + encodeURIComponent(id) + '/activate');
        log('lametric reloj');
        return;
      }
      // One scroll only: a stopped controller must not hide the clock indefinitely.
      const result = await lametricRequest('POST', '/device/notifications', { priority: 'info', icon_type: 'none', model: { cycles: 1, frames: [{ text }] } });
      lametricId = result?.success?.id ?? null;
      log('lametric «' + text.slice(0, 70) + '»');
    } catch (error) { log('lametric-error ' + error.message); lametricShown = ''; lametricRetryAt = Date.now() + 30000; }
  });
}

// ── Pieza nueva en la playlist (Carlos, 16-nov-2026): jingle de recreativa de los 80 por los altavoces (afplay, al
// volumen del player, en silencio si el player está en silencio) y los anillos de los dos diales parpadeando 2 s. ──
let celebrating = false;
try { fs.writeFileSync(ARCADE_FILE, arcadeJingle()); } catch (error) { log('arcade-error ' + error.message); }
/** Jingle: afplay en macOS; en el resto, por el propio Chrome headless (mismo altavoz que el vídeo, sin procesos ni ventanas). */
function playJingle(volume) {
  if (FEATURES.jingle === 'afplay') {
    execFile('/usr/bin/afplay', ['-v', String(volume), ARCADE_FILE], error => { if (error) log('afplay-error ' + error.message); });
    return;
  }
  if (!page) return;
  let wav = '';
  try { wav = 'data:audio/wav;base64,' + fs.readFileSync(ARCADE_FILE).toString('base64'); } catch (error) { log('arcade-error ' + error.message); return; }
  page.evaluate((src, level) => { const sound = new Audio(src); sound.volume = Math.min(1, Math.max(0, level)); return sound.play().then(() => true, () => false); }, wav, volume)
    .then(played => { if (!played) log('jingle: Chrome no lo reprodujo'); }, error => log('jingle-error ' + error.message));
}
async function celebrate(count) {
  if (celebrating) return;
  celebrating = true;
  log('pieza nueva ×' + count + ': arcade');
  if (!audio.muted && audio.volume > 0) playJingle(Math.max(0.2, audio.volume));
  try {
    for (let frame = 0; frame < 24 && device; frame++) {
      const colors = arcadeFlicker(frame);
      await Promise.all([0, 1].map(index => device.setEncoderRingColors(index, colors)));
      await sleep(80);
    }
  } catch (error) { log('anillo-error ' + error.message); }
  celebrating = false;
  await showVolume();
  await showTransport();
}

// ── Transporte: la rueda derecha. Pulsar pausa/reanuda; girar pasa a la siguiente o a la anterior pieza. ──
let paused = false;
/** Pinta el estado en el anillo del dial derecho: azul en marcha, ámbar en pausa. */
async function showTransport(target = device) {
  if (!target || celebrating) return;
  try { await target.setEncoderRingColors(1, transportRing({ paused })); } catch (error) { log('anillo-error ' + error.message); }
}
async function transportAction(action) {
  try {
    const result = await page.evaluate(a => typeof window.admiraGalleonTransport === 'function' ? window.admiraGalleonTransport(a) : null, action);
    if (!result) { log('transporte ' + action + ' → la página no lo admite'); return; }
    paused = result.paused === true;
    lametricShow(lametricText(await page.evaluate(() => (window.admiraGalleonFrames(-1) || {}).onAir).catch(() => null), { paused, connected: true }));
    log('transporte ' + action + (action === 'toggle' ? (paused ? ' → pausa' : ' → sigue') : (result.moved ? ' → pieza ' + (result.index + 1) : ' → sin playlist')));
    await showTransport();
    status();
  } catch (error) { log('transporte-error ' + error.message); }
}
// Serialize wheel commands so pause -> mute observes the acknowledged page state.
let wheelQueue = Promise.resolve();
const enqueueWheel = action => wheelQueue = wheelQueue.then(action).catch(error => log('rueda-error ' + error.message));
const transportControl = createTransportControl(action => enqueueWheel(() => transportAction(action)));
async function leftPress(control) {
  const result = await page.evaluate(() => {
    const frames = window.admiraGalleonFrames?.(-1);
    if (!frames) return { unavailable: true };
    if (frames.paused && frames.onAir?.source === 'playlist') {
      return window.admiraGalleonRemovePaused?.() || { unavailable: true };
    }
    return { mute: true };
  });
  if (result?.mute) volumeControl('down', control);
  else if (result?.removed) {
    paused = result.paused === true;
    lastKeys = -1;
    await showTransport();
    status();
    log('playlist: retirada local ' + result.ids.join(','));
  } else log('playlist: retirada no aplicada ' + (result?.error || 'página no preparada'));
}

async function releaseDevice(reason) {
  if (!device) return;
  const current = device;
  device = null;
  lametricShow('');
  try { await current.clearPanel(); } catch {}
  try { await current.close(); } catch {}
  log('usb-released ' + reason);
  status();
}

async function returnToElgato() {
  log('menu-corsair: tecla 12 mantenida → devuelvo el teclado a Elgato');
  await releaseDevice('menu-corsair');
  const launcher = platform.elgatoLauncher(OS, process.env, file => fs.existsSync(file));
  if (!launcher) log('open-elgato: Elgato Stream Deck no está instalado aquí');
  else try {
    // En segundo plano y sin ventana (--runinbk; macOS: open -g -j), sin robar el foco.
    const child = spawn(launcher.file, launcher.args, { detached: Boolean(launcher.detached), stdio: 'ignore', windowsHide: true });
    child.on('error', error => log('open-elgato-error ' + error.message));
    child.unref();
  } catch (error) { log('open-elgato-error ' + error.message); }
  holderAt = 0;
}

/** Teclado(s) Galleon a la vista en el USB (sólo enumera, no abre: no molesta a Elgato ni a iCUE). */
async function galleonsOnUsb() {
  try { return platform.galleonCandidates(await listStreamDecks()); } catch (error) { log('usb-list-error ' + error.message); return []; }
}
async function openDevice() {
  // En Windows hidapi da una entrada por colección HID: se prueba cada candidato hasta que uno abre.
  let found = null, opened = null;
  for (const candidate of await galleonsOnUsb()) {
    try { opened = await openStreamDeck(candidate.path); found = candidate; break; } catch (error) { log('usb-open-error ' + candidate.path + ' ' + error.message); }
  }
  if (!opened) return false;
  opened.on('error', error => { log('usb-error ' + error.message); void releaseDevice('usb-error'); });
  // Teclas: un toque salta a la pieza que enseña (también en la 12, si se suelta antes del segundo); las ruedas, volumen.
  const gesture = createExitGesture(() => void returnToElgato(), { onTap: index => void jumpTo(index) });
  const taps = createKeyTaps(index => void jumpTo(index));
  opened.on('down', control => { if (control?.type === 'encoder' && control.index === 0) { enqueueWheel(() => leftPress(control)); return; } if (!gesture('down', control) && !taps('down', control) && !volumeControl('down', control)) transportControl('down', control); });
  opened.on('up', control => { if (!gesture('up', control) && !taps('up', control) && !volumeControl('up', control)) transportControl('up', control); });
  opened.on('rotate', (control, value) => { if (!volumeControl('rotate', control, value)) transportControl('rotate', control, value); });
  try { await opened.setBrightness(100); } catch {}
  try { await opened.clearPanel(); } catch {}
  device = opened;
  serial = found.serialNumber || '';
  await showVolume(opened);
  await showTransport(opened);
  lastFrame = -1;
  lastKeys = -1;
  log('usb-open ' + found.model + ' ' + serial + ' en ' + MACHINE);
  status();
  return true;
}

async function openBrowser() {
  // Sin silenciar el audio: el player suena por la salida de audio del Mac (el headless nuevo sí la usa). El volumen lo pone la página
  // según window.admiraGalleonOutput (volume/muted), que escribe tell(). OJO: puppeteer añade por su cuenta el interruptor de
  // silencio (mute-audio) a todo Chrome sin ventana; hay que excluirlo con ignoreDefaultArgs o CoreAudio ve el flujo pero sale
  // en silencio (así se perdió el sonido el 16-nov-2026).
  const args = ['--autoplay-policy=no-user-gesture-required', '--disable-background-timer-throttling',
    '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', '--no-first-run', '--no-default-browser-check',
    '--window-size=760,1100'];
  // Sólo para probar en local una copia de /galleon servida en 127.0.0.1 (la API de admira.tv no da CORS): nunca en producción.
  if (process.env.ADMIRA_GALLEON_INSECURE === '1' && /^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(PAGE_URL)) args.push('--disable-web-security');
  if (!CHROME) throw new Error('sin Chrome for Testing en ' + path.join(RUNTIME, 'browsers') + ' (ejecuta el instalador: navegador)');
  browser = await puppeteer.launch({ executablePath: CHROME, headless: true, userDataDir: path.join(RUNTIME, 'chrome-profile'), args,
    ignoreDefaultArgs: ['--' + 'mute-audio'] });
  browser.on('disconnected', () => { if (!closing && !closingBrowser) { log('chrome-disconnected'); process.exit(1); } });
  page = await browser.newPage();
  await page.setViewport({ width: 740, height: 1100 });
  page.on('pageerror', error => log('page-error ' + error.message));
  await page.setCacheEnabled(false);
  await page.goto(PAGE_URL, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForFunction(() => typeof window.admiraGalleonFrames === 'function', {timeout:30000});
  await page.setCacheEnabled(true);
  hookWaitSince = Date.now();
  log('page-open ' + PAGE_URL);
}
let closingBrowser = false;
/** Sin teclado en este equipo: fuera Chrome (y con él el latido). Vuelve a abrirse en cuanto se enchufe. */
async function closeBrowser(reason) {
  if (!browser) return;
  closingBrowser = true;
  try { await browser.close(); } catch {}
  browser = null; page = null; told = null; wheelPageReady = false; closingBrowser = false;
  log('chrome cerrado: ' + reason);
  status();
}

/** Dice a la página si el teclado recibe la señal (así su latido en la flota cuenta la verdad) y el volumen de las ruedas. */
async function tell(connected) {
  const key = [connected, present, audio.volume, audio.muted, wheelAck].join('|');
  if (told === key && Date.now() - toldAt < 1000) return;
  told = key;
  toldAt = Date.now();
  if (!page) return;
  // present: el teclado está enchufado aquí. Si no, la página NO late (otro equipo puede tenerlo y emitir).
  try { await page.evaluate(state => { window.admiraGalleonOutput = state; }, { connected, present, machine: MACHINE, os: platform.osLabel(OS), serial, wheelAck, wheelControl:true, version: VERSION, at: Date.now(), volume: audio.volume, muted: audio.muted }); } catch {}
}

/** Toque en una tecla: la página salta a la pieza que esa tecla enseña (si está en su playlist). */
async function jumpTo(index) {
  try {
    const jumped = await page.evaluate(key => typeof window.admiraGalleonJump === 'function' && window.admiraGalleonJump(key), index);
    log('tecla ' + (index + 1) + (jumped ? ' → salto' : ' → sin pieza'));
  } catch (error) { log('salto-error ' + error.message); }
}

let wheelAck = '';
async function applyRemoteWheel(command, target) {
  if (device !== target || !command || command.nonce === wheelAck || command.expires <= Date.now() ||
      typeof command.active !== 'boolean' || typeof command.nonce !== 'string') return;
  if (command.action === 'mute') {
    if (audio.muted !== command.active) volumeControl('down', {type:'encoder', index:0});
  } else if (command.action === 'pause') {
    const state = await page.evaluate(() => window.admiraGalleonTransport('state'));
    paused = state.paused;
    if (paused !== command.active) await transportAction('toggle');
    if (paused !== command.active) return;
  } else return;
  wheelAck = command.nonce;
  await tell(true);
}
async function pushFrame() {
  const frames = await page.evaluate(since => typeof window.admiraGalleonFrames === 'function' ? window.admiraGalleonFrames(since) : null, lastKeys);
  if (!frames || frames.error) return false;
  const target = device;
  if (!target || closing) return false;
  if (typeof frames.paused === 'boolean' && frames.paused !== paused) { paused = frames.paused; await showTransport(target); }
  wheelPageReady = Object.hasOwn(frames, 'wheelRequest');
  if (frames.wheelRequest && frames.wheelRequest.nonce !== wheelAck) await enqueueWheel(() => applyRemoteWheel(frames.wheelRequest, target));
  // Las teclas sólo cuando la página dice que han cambiado (otra pieza en antena): 12 volcados, no 120 por segundo.
  const keysJpeg = frames.keys !== undefined ? dataUrlToBuffer(frames.keys) : null;
  if (keysJpeg) {
    const mosaicRaw = await sharp(keysJpeg).resize(MOSAIC.width, MOSAIC.height, { fit: 'fill' }).removeAlpha().raw().toBuffer();
    const tiles = keyTiles(mosaicRaw);
    for (let index = 0; index < tiles.length; index++) {
      if (device !== target || closing) return false; // el teclado se soltó a mitad (parada o cesión)
      await target.fillKeyBuffer(index, tiles[index], { format: 'rgb' });
    }
    lastKeys = frames.keysRev;
    fs.writeFileSync(path.join(RUNTIME, 'last-keys.png'), await sharp(mosaicRaw, { raw: { width: MOSAIC.width, height: MOSAIC.height, channels: 3 } }).png().toBuffer());
    log('teclas ' + frames.keysRev + ' ' + JSON.stringify(frames.onAir || null));
  }
  lametricShow(lametricText(frames.onAir, { paused, connected: true }));
  if (Array.isArray(frames.pieces)) {
    const added = newPieces(knownPieces, frames.pieces);
    knownPieces = frames.pieces;
    if (added.length) void celebrate(added.length);
  }
  if (frames.frame === lastFrame) return Boolean(keysJpeg);
  const lcdJpeg = dataUrlToBuffer(frames.landscape);
  if (!lcdJpeg) return false;
  const lcdRaw = await sharp(lcdJpeg).resize(LCD.width, LCD.height, { fit: 'fill' }).removeAlpha().raw().toBuffer();
  if (device !== target || closing) return false;
  await target.fillLcd(0, lcdRaw, { format: 'rgb' });
  lastFrame = frames.frame;
  sent++;
  if (Date.now() - lastSaved > 5000) {
    lastSaved = Date.now();
    fs.writeFileSync(path.join(RUNTIME, 'last-lcd.png'), await sharp(lcdRaw, { raw: { width: LCD.width, height: LCD.height, channels: 3 } }).png().toBuffer());
    status({ onAir: frames.onAir, ready: frames.ready, playing: frames.playing });
    if (sent === 1 || sent % 600 === 0) log('frames ' + sent + ' ' + JSON.stringify(frames.onAir || null));
  }
  return true;
}

async function shutdown(reason) {
  if (closing) return;
  closing = true;
  arrowHelper?.kill();
  log('parada ' + reason);
  await releaseDevice('parada');
  try { await lametricBusy; } catch {}
  try { await browser?.close(); } catch {}
  process.exit(0);
}
process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('uncaughtException', error => { log('exception ' + error.message); void releaseDevice('exception').then(() => process.exit(1)); });
process.on('unhandledRejection', error => { log('rejection ' + String(error?.message || error)); void releaseDevice('rejection').then(() => process.exit(1)); });

/**
 * Una sola copia del adaptador por usuario (la tarea programada o launchd podrían lanzar otra): se reserva un puerto
 * local (sólo 127.0.0.1, sin aviso del cortafuegos). Si ya está cogido, otro adaptador vive: se sale sin tocar nada.
 * El sistema lo libera solo si el proceso muere (un pid en fichero podía reutilizarse tras reiniciar Windows).
 */
const LOCK_PORT = Number(process.env.ADMIRA_GALLEON_LOCK_PORT) || 47219;
function singleInstance() {
  return new Promise(resolve => {
    const server = require('node:net').createServer(socket => socket.end(JSON.stringify({ pid: process.pid, machine: MACHINE, version: VERSION })));
    server.once('error', error => { log('ya hay un adaptador vivo (' + error.code + ' en 127.0.0.1:' + LOCK_PORT + '): salgo'); process.exit(0); });
    server.listen(LOCK_PORT, '127.0.0.1', () => { server.unref(); resolve(); });
  });
}

(async () => {
  await singleInstance();
  try { fs.unlinkSync(STOP_FILE); } catch {}
  log('arranque ' + VERSION + ' ' + OS + ' máquina=' + MACHINE + ' fps=' + FPS + ' pantalla=' + SCREEN + ' chrome=' + (CHROME || '—') + ' icue=' + ICUE + ' volumen=' + Math.round(audio.volume * 100) + '%' + (audio.muted ? ' · silencio' : ''));
  status();
  let lastState = '';
  while (!closing) {
    if (fs.existsSync(STOP_FILE)) { try { fs.unlinkSync(STOP_FILE); } catch {} await shutdown('stop.flag'); return; }
    // Detección en caliente: sin el teclado abierto se mira el USB cada vuelta; abierto, un error de USB lo suelta.
    const wasPresent = present;
    present = presence(device ? true : (await galleonsOnUsb()).length > 0);
    if (present !== wasPresent) { log(present ? 'teclado enchufado en ' + MACHINE : 'teclado desenchufado: standby'); if (!present) absentSince = Date.now(); status(); }
    if (!present) {
      if (device) await releaseDevice('desenchufado');
      await tell(false);
      if (browser && Date.now() - absentSince > ABSENT_CLOSE_MS) await closeBrowser('sin teclado ' + Math.round(ABSENT_CLOSE_MS / 1000) + ' s');
      if (lastState !== 'ausente') { lastState = 'ausente'; status(); }
      await sleep(2000);
      continue;
    }
    if (!browser) {
      try { await openBrowser(); startArrows(); lastState = ''; status(); }
      catch (error) { log('chrome-error ' + error.message); await closeBrowser('fallo al abrir'); for (let i = 0; i < 30 && !fs.existsSync(STOP_FILE); i++) await sleep(1000); continue; }
    }
    const who = await holder();
    if (who) {
      if (device) await releaseDevice('cede a ' + who);
      if (yielding !== who) { yielding = who; log('cede: ' + who + ' tiene el teclado; espero'); status(); }
      await tell(false);
      await sleep(2000);
      continue;
    }
    if (yielding) { yielding = ''; log('teclado libre'); status(); }
    if (!device) {
      // Sin fotogramas de la página (p. ej. producción aún sin el gancho nativo) no se toca el USB: el teclado sigue como estaba.
      const hook = await page.evaluate(() => typeof window.admiraGalleonFrames === 'function').catch(() => false);
      if (!hook) {
        // La página cargada no trae el gancho (release antiguo o carga a medias): se recarga cada 30 s hasta que aparezca.
        if (Date.now() - hookWaitSince > 30000) { hookWaitSince = Date.now(); log('sin gancho nativo: recargo la página'); await page.reload({ waitUntil: 'domcontentloaded', timeout: 60000 }).catch(() => {}); }
        await tell(false); await sleep(3000); continue;
      }
      if (!await openDevice()) { await tell(false); await sleep(3000); continue; }
    }
    await tell(true);
    const started = Date.now();
    try { await pushFrame(); } catch (error) {
      log('frame-error ' + error.message);
      await releaseDevice('frame-error');
      await sleep(1000);
      continue;
    }
    await sleep(Math.max(0, 1000 / FPS - (Date.now() - started)));
  }
})().catch(error => { log('fatal ' + error.message); process.exit(1); });
