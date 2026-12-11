// Gemelo digital de la taza PixelCup P1 (pantalla 32×16) — misión 7658.
// Mismo patrón que /digital-twins/galleon-100/twin.mjs: Three.js + OrbitControls,
// la señal del player pintada en la pantalla del objeto, señal/playlist,
// anterior/siguiente y estado del equipo físico leído del propio player.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { decodeGif } from './taza-gif.mjs';
import { gifFromRgb } from './gif-codec.js';

const API = new URL('.', import.meta.url);          // /taza/ en el site, / en workers.dev
const api = path => new URL(path, API).href;
const $ = id => document.getElementById(id);
const W = 32, H = 16, CELL = 24;
const status = $('status'), physical = $('physical');

// ── Lienzo de salida 32×16: es a la vez el panel «Salida del player» y la textura de la taza
const output = $('output'), led = output.getContext('2d', { alpha: false });
output.width = W * CELL; output.height = H * CELL;
const logical = new Uint8ClampedArray(W * H * 4);

function paint() {
  led.fillStyle = '#05070b'; led.fillRect(0, 0, output.width, output.height);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const o = (y * W + x) * 4, r = logical[o], g = logical[o + 1], b = logical[o + 2];
    const cx = x * CELL + CELL / 2, cy = y * CELL + CELL / 2;
    if (r + g + b < 24) { led.fillStyle = '#10141b'; led.beginPath(); led.arc(cx, cy, CELL * .2, 0, 7); led.fill(); continue; }
    led.fillStyle = `rgba(${r},${g},${b},.28)`; led.fillRect(x * CELL, y * CELL, CELL, CELL);
    led.fillStyle = `rgb(${r},${g},${b})`; led.beginPath(); led.arc(cx, cy, CELL * .4, 0, 7); led.fill();
  }
  texture.needsUpdate = true;
}

// ── Tipografía 3×5 para las caras simuladas (reloj, temperatura, batería)
const GLYPHS = {
  '0': '111101101101111', '1': '010110010010111', '2': '111001111100111', '3': '111001111001111', '4': '101101111001001',
  '5': '111100111001111', '6': '111100111101111', '7': '111001001001001', '8': '111101111101111', '9': '111101111001111',
  ':': '000010000010000', '°': '111101111000000', 'C': '111100100100111', '%': '101001010100101', ' ': '000000000000000',
  'A': '111101111101101', 'B': '110101110101110', 'T': '111010010010010', 'R': '110101110101101', 'G': '111100101101111',
  'E': '111100110100111', 'L': '100100100100111', 'O': '111101101101111', 'J': '001001001101111', 'S': '111100111001111',
  'N': '111101101101101', 'D': '110101101101110', 'I': '111010010010111', 'P': '111101111100100', 'U': '101101101101111',
  'V': '101101101101010', 'W': '101101111111101', 'Q': '111101101111001', 'X': '101101010101101', 'Y': '101101010010010',
  'Z': '111001010100111', '-': '000000111000000', '.': '000000000000010', '?': '111001010000010', 'M': '101111111101101', 'H': '101101111101101', 'F': '111100110100100', 'K': '101101110101101',
};
function text(str, x, y, color, scale = 1) {
  for (const ch of String(str).toUpperCase()) {
    const g = GLYPHS[ch] || GLYPHS[' '];
    for (let j = 0; j < 5; j++) for (let i = 0; i < 3; i++) if (g[j * 3 + i] === '1')
      for (let b = 0; b < scale; b++) for (let a = 0; a < scale; a++) dot(x + i * scale + a, y + j * scale + b, color);
    x += 3 * scale + scale;
  }
}
const width = (str, scale = 1) => String(str).length * 4 * scale - scale;
function dot(x, y, [r, g, b]) { if (x < 0 || y < 0 || x >= W || y >= H) return; const o = (y * W + x) * 4; logical[o] = r; logical[o + 1] = g; logical[o + 2] = b; logical[o + 3] = 255; }
const clear = () => logical.fill(0);

// ── Mensaje completo: la taza solo tiene 8 caracteres de ancho y desplaza el texto;
// esta tira lo enseña entero, con los mismos colores y tipografía que el player.
const strip = $('fulltext'), stripCtx = strip.getContext('2d', { alpha: false });
function paintStrip(name, verb) {
  const lines = [[String(name || '').toUpperCase(), [61, 255, 212]], [String(verb || '').toUpperCase(), [255, 77, 141]]];
  const cols = Math.max(W, ...lines.map(([t]) => t.length * 4 + 1)), cell = Math.max(6, Math.floor(1536 / cols));
  strip.width = cols * cell; strip.height = H * cell;
  strip.style.aspectRatio = cols + ' / ' + H;
  stripCtx.fillStyle = '#05070b'; stripCtx.fillRect(0, 0, strip.width, strip.height);
  const lit = new Map();
  lines.forEach(([t, color], row) => { let x = 1; for (const ch of t) { const g = GLYPHS[ch] || GLYPHS[' ']; for (let j = 0; j < 5; j++) for (let i = 0; i < 3; i++) if (g[j * 3 + i] === '1') lit.set((x + i) + ',' + ((row ? 10 : 1) + j), color); x += 4; } });
  for (let y = 0; y < H; y++) for (let x = 0; x < cols; x++) {
    const c = lit.get(x + ',' + y);
    stripCtx.fillStyle = c ? `rgb(${c})` : '#10141b';
    stripCtx.beginPath(); stripCtx.arc(x * cell + cell / 2, y * cell + cell / 2, cell * (c ? .42 : .2), 0, 7); stripCtx.fill();
  }
  strip.closest('figure').hidden = !(name || verb);
}

// ── Escena 3D
const canvas = $('mug');
const scene = new THREE.Scene();
scene.background = new THREE.Color('#06140c');
const camera = new THREE.PerspectiveCamera(32, 1, .1, 60);
camera.position.set(-2.1, 2.0, 5.3);
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
const controls = new OrbitControls(camera, canvas);
controls.target.set(0, .95, 0);
controls.enableDamping = true;
controls.minDistance = 3; controls.maxDistance = 14;
controls.maxPolarAngle = Math.PI * .56;
scene.add(new THREE.HemisphereLight('#e8fff0', '#27352c', 2.4));
const key = new THREE.DirectionalLight('#ffffff', 2.2); key.position.set(-3, 6, 5); scene.add(key);
const rim = new THREE.DirectionalLight('#7dffb0', .9); rim.position.set(4, 3, -5); scene.add(rim);
import('/digital-twins/floor-grid.mjs?v=1').then(m => m.addObjectFloor(scene, -.22, .5)).catch(() => {
  const grid = new THREE.GridHelper(24, 48, '#2f8f55', '#1b4f31'); grid.position.y = -.22; scene.add(grid);
});

const texture = new THREE.CanvasTexture(output);
texture.colorSpace = THREE.SRGBColorSpace;
texture.flipY = false;                                 // convención de UV de glTF
texture.anisotropy = renderer.capabilities.getMaxAnisotropy();
const world = new THREE.Group(); world.scale.setScalar(20); scene.add(world);
const parts = {}, points = {}, hits = [];
let mug = null, lift = 0, liftTarget = 0;

new GLTFLoader().load(new URL('taza.glb?v=7658-2', API).href, gltf => {
  world.add(gltf.scene);
  gltf.scene.traverse(node => { parts[node.name] = node; });
  mug = parts.Taza;
  parts.Pantalla.material = new THREE.MeshStandardMaterial({ map: texture, emissiveMap: texture, emissive: '#ffffff', emissiveIntensity: 1.5, roughness: .4 });
  parts.Pantalla.userData.point = 'touch'; hits.push(parts.Pantalla);   // la superficie táctil es la propia cara LED
  for (const [id, name] of [['touch', 'Punto_Tactil'], ['power', 'Punto_Power'], ['dock', 'Punto_Base']]) {
    const node = parts[name];
    node.material = new THREE.MeshStandardMaterial({ color: '#00ff41', emissive: '#00ff41', emissiveIntensity: .55, transparent: true, opacity: .85, side: THREE.DoubleSide, depthWrite: false });
    node.renderOrder = 2;
    const hit = new THREE.Mesh(new THREE.SphereGeometry(.0075, 12, 8), new THREE.MeshBasicMaterial({ visible: false }));
    hit.userData.point = id; node.add(hit); hits.push(hit);
    points[id] = node;
  }
  document.documentElement.dataset.tazaModel = 'ready';
  paint();
}, undefined, error => { status.textContent = 'No se pudo cargar el modelo 3D de la taza: ' + (error?.message || error); });

function resize() {
  const w = canvas.clientWidth, h = canvas.clientHeight;
  if (!w || !h) return;
  if (canvas.width !== Math.round(w * renderer.getPixelRatio()) || canvas.height !== Math.round(h * renderer.getPixelRatio())) renderer.setSize(w, h, false);
  camera.aspect = w / h;
  // En vertical la taza se aleja para caber entera con su base.
  camera.fov = camera.aspect < .9 ? 44 : 32;
  camera.updateProjectionMatrix();
}

// ── Pulsar los puntos directamente sobre la taza (clic sin arrastre)
const ray = new THREE.Raycaster(), pointer = new THREE.Vector2();
let down = null;
canvas.addEventListener('pointerdown', e => { down = [e.clientX, e.clientY]; });
canvas.addEventListener('pointerup', e => {
  if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 6) return;
  const box = canvas.getBoundingClientRect();
  pointer.set((e.clientX - box.left) / box.width * 2 - 1, -(e.clientY - box.top) / box.height * 2 + 1);
  ray.setFromCamera(pointer, camera);
  const found = ray.intersectObjects(hits, false)[0];
  if (found) interact(found.object.userData.point);
});
canvas.addEventListener('pointermove', e => {
  if (e.buttons) return;
  const box = canvas.getBoundingClientRect();
  pointer.set((e.clientX - box.left) / box.width * 2 - 1, -(e.clientY - box.top) / box.height * 2 + 1);
  ray.setFromCamera(pointer, camera);
  canvas.style.cursor = ray.intersectObjects(hits, false).length ? 'pointer' : 'grab';
});

// ── Señal: real (lo mismo que la taza física) o piezas de prueba
const LIVE = 'live';
const entries = [
  { title: 'Identificador Admira', url: 'ident-32x16.gif' },
  { title: 'Michael Jackson · Bad', url: 'mj-queen/mj-bad-32x16.gif' },
  { title: 'Queen · Don’t stop me now', url: 'mj-queen/queen-dsmn-32x16.gif' },
];
const picker = $('playlist');
picker.replaceChildren(new Option('Señal del player', LIVE), ...entries.map((e, i) => new Option('Prueba · ' + e.title, String(i))));
let current = -1, clip = null, clipFrame = 0, clipAt = 0, liveStamp = null, liveText = '', liveReceived = 0, request = 0;
const state = { power: true, screen: true, fn: 0, entered: false, overlay: null, overlayUntil: 0, boot: 0, docked: true, battery: 82, reels: [0, 1, 2], spin: 0, physical: null };

async function load(url, token) {
  const response = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(8000) });
  if (!response.ok) throw new Error('HTTP ' + response.status);
  const bytes = new Uint8Array(await response.arrayBuffer()), gif = decodeGif(bytes);
  gif.bytes = bytes;
  if (gif.width !== W || gif.height !== H) throw new Error('la pieza no es de 32×16');
  if (token !== request) return false;
  clip = gif; clipFrame = 0; clipAt = performance.now();
  return true;
}

function select(index) {
  clip = null;
  if (index < 0 || !entries.length) { current = -1; picker.value = LIVE; liveStamp = null; request++; status.textContent = 'Consultando la señal del player…'; void pollLive(); return; }
  current = (index + entries.length) % entries.length;
  picker.value = String(current);
  const token = ++request, entry = entries[current];
  status.textContent = 'Cargando «' + entry.title + '»…';
  $('caption').textContent = 'Pieza de prueba: ' + entry.title; strip.closest('figure').hidden = true; stripStamp = null;
  load(api(entry.url), token).then(ok => { if (ok) status.textContent = 'Prueba en el gemelo · ' + entry.title + ' · ' + clip.frames.length + ' fotograma(s) · pulsa «Enviar a la taza» para mandarla'; })
    .catch(e => { if (token === request) status.textContent = 'No se pudo cargar la pieza: ' + e.message; });
}
picker.onchange = () => select(picker.value === LIVE ? -1 : Number(picker.value));
$('previous').onclick = () => current < 0 ? select(entries.length - 1) : (current === 0 ? select(-1) : select(current - 1));
$('next').onclick = () => current < 0 ? select(0) : (current === entries.length - 1 ? select(-1) : select(current + 1));

let polling = false, stripStamp = null;
async function pollLive() {
  if (polling || document.hidden) return;
  polling = true;
  try {
    const data = await fetch(api('api/status'), { cache: 'no-store', signal: AbortSignal.timeout(6000) }).then(r => r.json());
    state.physical = { ...(state.physical || {}), status: data };
    renderPhysical();
    if (current >= 0) return;
    liveText = data.mug_status?.text || '';
    liveReceived = Date.now();
    const stamp = String(data.gif_at || '');
    if (stamp !== liveStamp) {
      const token = ++request;
      clip = null;
      if (!await load(api('gif.gif?t=' + encodeURIComponent(stamp)), token)) return;
      liveStamp = stamp;
    }
    $('caption').textContent = liveText ? 'En el player: ' + liveText + (liveText.length > 8 ? ' · desplazamiento en la vista previa (8 caracteres de ancho)' : '') : 'Sin texto en la señal';
    if (stamp !== stripStamp) { stripStamp = stamp; paintStrip(data.mug_status?.name, data.mug_status?.verb); }
    status.textContent = 'Señal real del player · ' + (liveText || 'sin texto') + ' · ' + (clip?.frames.length || 0) + ' fotograma(s) · lectura ' + when(liveReceived);
  } catch (e) {
    if (current < 0) status.textContent = 'Sin señal del player (' + (e.name === 'TimeoutError' ? 'no responde' : e.message) + '). Pulsa «Actualizar».';
  } finally { polling = false; }
}

// ── Estado real de la taza física: última escritura y respuesta del puente (registro del player)
const RPC = /RPC\s+(\d+)(?:\s*·\s*(.+))?$/;
const when = ts => new Date(ts).toLocaleString('es-ES', { timeZone: 'Europe/Madrid', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const ago = ms => ms < 90e3 ? 'hace ' + Math.max(1, Math.round(ms / 1e3)) + ' s' : ms < 90 * 60e3 ? 'hace ' + Math.round(ms / 60e3) + ' min' : ms < 36 * 3600e3 ? 'hace ' + Math.round(ms / 3600e3) + ' h' : 'hace ' + Math.round(ms / 86400e3) + ' días';
async function pollPhysical() {
  if (document.hidden) return;
  try {
    const response = await fetch(api('api/log'), { cache: 'no-store', signal: AbortSignal.timeout(6000) });
    if (!response.ok) throw new Error('Registro no disponible');
    const data = await response.json();
    if (!Array.isArray(data.messages)) throw new Error('Registro incompleto');
    const messages = data.messages;
    state.physical = { ...(state.physical || {}), log: messages, logError: false };
    renderChat(messages);
  } catch { state.physical = { ...(state.physical || {}), logError: true }; }
  renderPhysical();
}
function renderPhysical() {
  const p = state.physical || {}, s = p.status, log = p.log;
  if (!s) { physical.textContent = 'Taza física: consultando…'; return; }
  const write = s.mug_status?.ts || s.gif_at || 0;
  const bridge = (log || []).filter(m => m.author === 'PlayerTaza' && /fotograma|Texto/.test(m.text || '')).at(-1);
  const rpc = bridge && RPC.exec(bridge.text);
  const age = bridge ? Date.now() - bridge.ts : Infinity;
  const recent = age >= 0 && age < 15 * 60e3;
  let mode = 'unknown', label = 'Estado sin confirmar';
  if (!p.logError && recent) {
    if (rpc?.[1] === '11303') { mode = 'down'; label = 'Desconectada en el último intento'; }
    else if (['0', '200'].includes(rpc?.[1]) || /confirmó el RPC/i.test(bridge.text)) { mode = 'up'; label = 'Respondió al último envío'; }
  }
  const delivery = s.mug_status?.delivery;
  if (delivery && write >= (bridge?.ts || 0)) {
    mode = delivery.status === 'failed' ? 'down' : 'unknown';
    label = mode === 'down' ? 'Último envío fallido' : 'LED sin verificar';
  }
  const detail = delivery && write >= (bridge?.ts || 0) ? delivery.message : p.logError || !log ? 'registro del puente no disponible'
    : bridge ? 'último registro del puente: ' + when(bridge.ts) + (rpc ? ' · RPC ' + rpc[1] : '')
    : 'sin respuesta del puente registrada';
  physical.textContent = 'Taza física: ' + label + ' · ' + detail;
  physical.dataset.state = mode;
  $('phys-state').textContent = label;
  $('phys-state').dataset.state = mode;
  $('phys-write').textContent = write ? when(write) + ' · ' + ago(Date.now() - write) : '—';
  $('phys-bridge').textContent = delivery && write >= (bridge?.ts || 0) ? when(write) + ' · ' + delivery.message : bridge ? when(bridge.ts) + ' · ' + (rpc ? 'RPC ' + rpc[1] + (rpc[2] ? ' · ' + rpc[2] : '') : bridge.text) : (log ? 'Sin envíos en el registro' : 'No disponible');
  $('phys-ble').textContent = s.ble_name ? s.ble_name + ' · visto ' + ago(s.ble_age_ms || 0) : 'No visto';
  $('phys-project').textContent = s.mug_status?.storeId || '—';
}

function renderChat(messages) {
  const list = $('chat-log'); if (!list) return;
  // Lo más reciente arriba: el panel puede estar cerrado y no hay posición de scroll que conservar.
  list.replaceChildren(...messages.slice(-40).reverse().map(m => { const li = document.createElement('li'); const b = document.createElement('b'); b.textContent = m.author || '—'; const t = document.createElement('time'); t.textContent = when(m.ts); li.append(b, t, document.createTextNode(m.text || '')); return li; }));
}

// ── Los 3 puntos de interacción de la PixelMug P1, según su documentación oficial
// (pixelmug.com: FAQ «How to operate the Pixelmug through the touch area» y ficha del producto).
// 1 · barra táctil oculta — toque o deslizar: cambia de función · pulsación larga: entra o sale de la función
// 2 · botón inferior — pulsación corta: apaga o enciende la pantalla · mantener 3 s: apaga o enciende la taza
// 3 · base de carga — posar o levantar la taza (batería de 600 mAh, unas 2 h sin base)
// Todo es simulación en el gemelo: nada de esto escribe en la taza física.
const FUNCTIONS = [
  { id: 'content', name: 'contenido' }, { id: 'clock', name: 'reloj' }, { id: 'weather', name: 'tiempo' },
  { id: 'temp', name: 'temperatura' }, { id: 'game', name: 'minijuego' }, { id: 'wifi', name: 'Wi-Fi' },
];
const flashes = {};
const fn = () => FUNCTIONS[state.fn];
function interact(point, arg) {
  const now = performance.now();
  const screenWasOn = state.screen;
  let message;
  if (point === 'touch' || point === 'swipe' || point === 'hold') {
    if (!state.power) message = 'La taza está apagada: mantén 3 s el botón inferior para encenderla';
    else if (!state.screen) { state.screen = true; message = 'Toque → la pantalla se enciende'; }
    else if (point === 'hold') {
      state.entered = !state.entered;
      message = 'Pulsación larga en la barra táctil → ' + (state.entered ? 'entra en ' : 'sale de ') + fn().name + (state.entered && fn().id === 'wifi' ? ' (modo emparejamiento, Wi-Fi de 2,4 GHz)' : '');
    } else if (state.entered) {
      const dir = point === 'swipe' && Number(arg) < 0 ? -1 : 1;
      if (fn().id === 'content') { (dir < 0 ? $('previous') : $('next')).click(); message = 'Dentro de contenido · ' + (point === 'swipe' ? 'deslizar' : 'toque') + ' → pieza ' + (current < 0 ? 'señal real' : entries[current].title); }
      else if (fn().id === 'game') { state.spin = now; message = 'Dentro del minijuego · toque → gira la tragaperras'; }
      else message = 'Dentro de ' + fn().name + ' · mantén pulsado para salir';
    } else {
      const dir = point === 'swipe' && Number(arg) < 0 ? -1 : 1;
      state.fn = (state.fn + dir + FUNCTIONS.length) % FUNCTIONS.length;
      message = (point === 'swipe' ? 'Deslizar' : 'Toque') + ' en la barra táctil → función: ' + fn().name;
    }
    point = 'touch';
  } else if (point === 'power') {
    if (arg === 'hold') {
      state.power = !state.power; state.screen = state.power; state.entered = false;
      if (state.power) state.boot = now;
      message = 'Botón inferior mantenido 3 s → la taza se ' + (state.power ? 'enciende' : 'apaga');
    } else if (!state.power) message = 'La taza está apagada: mantén 3 s el botón inferior para encenderla';
    else { state.screen = !state.screen; message = 'Pulsación corta del botón inferior → pantalla ' + (state.screen ? 'encendida' : 'apagada (la taza sigue conectada)'); }
  } else if (point === 'dock') {
    state.docked = !state.docked; liftTarget = state.docked ? 0 : 1;
    state.overlay = state.docked ? 'charge' : 'battery'; state.overlayUntil = now + 4500;
    message = state.docked ? 'Taza posada en la base de carga → cargando' : 'Taza levantada de la base → batería (600 mAh, unas 2 h)';
  } else return;
  flashes[point] = now;
  reflect();
  if (point === 'power' || state.screen !== screenWasOn) {
    message += ' · Para controlar la pantalla física, usa Bubble.';
  }
  $('sim').textContent = 'Simulado en el gemelo · ' + message;
  window.dispatchEvent(new CustomEvent('taza:interaction', { detail: { point, function: fn().id, entered: state.entered, power: state.power, screen: state.screen, docked: state.docked } }));
  return message;
}
function reflect() {
  $('touch-state').textContent = fn().name + (state.entered ? ' · dentro' : '');
  $('power-state').textContent = !state.power ? 'taza apagada' : state.screen ? 'encendida' : 'pantalla apagada';
  $('dock-state').textContent = state.docked ? 'en la base · cargando' : 'levantada · batería ' + state.battery + ' %';
}
for (const button of document.querySelectorAll('[data-point]')) button.onclick = () => interact(button.dataset.point, button.dataset.arg);
reflect();

const WIFI = ['..#####..', '.#.....#.', '#..###..#', '..#...#..', '....#....'];
function wifi(x, y, color, arcs = 3) { WIFI.forEach((row, j) => { if ((j < 2 && arcs < 3) || (j < 4 && j > 1 && arcs < 2)) return; [...row].forEach((c, i) => { if (c === '#') dot(x + i, y + j, color); }); }); }
const SUN = ['..#.#..', '.......', '#.###.#', '..###..', '#.###.#', '.......', '..#.#..'];
const SLOT = ['7', 'A', 'B', 'X'], SLOT_COLOR = { 7: [255, 77, 141], A: [61, 255, 212], B: [255, 209, 102], X: [120, 160, 255] };
const center = (str, y, color, scale = 1) => text(str, Math.floor((W - width(str, scale)) / 2), y, color, scale);
function drawFace(now) {
  clear();
  if (!state.power || !state.screen) return;
  if (state.boot && now - state.boot < 1800) { center('PIXEL', 2, [61, 255, 212]); center('MUG', 9, [255, 77, 141]); return; }
  if (state.overlay && now < state.overlayUntil) {
    const fill = state.overlay === 'charge' ? 1 + Math.floor(now / 220) % 8 : Math.round(state.battery / 100 * 8), color = [0, 255, 65];
    for (let x = 1; x < 12; x++) { dot(x, 4, color); dot(x, 11, color); }
    for (let y = 4; y < 12; y++) { dot(1, y, color); dot(11, y, color); }
    dot(12, 7, color); dot(12, 8, color);
    for (let i = 0; i < fill; i++) for (let y = 6; y < 10; y++) dot(3 + i, y, color);
    text(state.overlay === 'charge' ? 'USB' : state.battery + '%', 15, 6, [220, 255, 230]);
    return;
  }
  const id = fn().id;
  if (id === 'content') {
    if (!clip) { text('SIN', 2, 2, [70, 90, 80]); text('SENAL', 2, 9, [70, 90, 80]); }
    else { const frame = clip.frames[clipFrame]; logical.set(frame.rgba); if (now - clipAt >= frame.delay) { clipFrame = (clipFrame + 1) % clip.frames.length; clipAt = now; } }
  } else if (id === 'clock') {
    const d = new Date(), t = String(d.getHours()).padStart(2, '0') + (d.getSeconds() % 2 ? ' ' : ':') + String(d.getMinutes()).padStart(2, '0');
    text(t, Math.floor((W - width(t, 2)) / 2) + 1, 3, [0, 255, 65], 2);
  } else if (id === 'weather') {
    SUN.forEach((row, j) => [...row].forEach((c, i) => { if (c === '#') dot(2 + i, 4 + j, [255, 209, 102]); }));
    text('21°C', 13, 3, [220, 255, 230]); text('SOL', 13, 10, [255, 209, 102]);
  } else if (id === 'temp') {
    text('58°C', Math.floor((W - width('58°C', 2)) / 2), 3, [255, 120, 40], 2);
  } else if (id === 'game') {
    const spinning = state.entered && now - state.spin < 1400;
    if (spinning) state.reels = state.reels.map((r, i) => now - state.spin < 600 + i * 400 ? Math.floor(now / (70 + i * 13)) % SLOT.length : r);
    for (let i = 0; i < 3; i++) { const s = SLOT[state.reels[i]]; for (let x = 0; x < 9; x++) { dot(2 + i * 10 + x, 1, [40, 60, 70]); dot(2 + i * 10 + x, 14, [40, 60, 70]); } text(s, 3 + i * 10, 3, SLOT_COLOR[s], 2); }
    if (!spinning && state.spin && state.reels.every(r => r === state.reels[0]) && Math.floor(now / 250) % 2) for (let x = 0; x < W; x++) { dot(x, 0, [255, 209, 102]); dot(x, 15, [255, 209, 102]); }
  } else if (id === 'wifi') {
    if (state.entered) { wifi(1, 5, [61, 255, 212], 1 + Math.floor(now / 350) % 3); text('PAIR', 13, 3, [220, 255, 230]); text('2:4G', 13, 10, [255, 77, 141]); }
    else { wifi(1, 5, [61, 255, 212]); text('WIFI', 13, 6, [220, 255, 230]); }
  }
  // Fuera de la función, dos píxeles laterales marcan que se puede cambiar; dentro, una esquina encendida.
  if (state.entered) { dot(31, 0, [0, 255, 65]); dot(30, 0, [0, 255, 65]); dot(31, 1, [0, 255, 65]); }
}

// Las interacciones solo actualizan la vista previa. El botón y la orden Expert comparten el envío.
const sendButton = $('send'), sendState = $('send-state'), pair = $('pair');
let sending = false, sentAt = 0;
function shown() {
  // La pieza animada va con sus fotogramas originales; las demás caras, como una instantánea 32×16.
  if (state.power && state.screen && fn().id === 'content' && clip?.bytes && !(state.overlay && performance.now() < state.overlayUntil))
    return { bytes: clip.bytes, title: current < 0 ? (liveText || 'Señal real') : entries[current].title };
  drawFace(performance.now());
  const rgb = new Uint8Array(W * H * 3);
  for (let i = 0; i < W * H; i++) { rgb[i * 3] = logical[i * 4]; rgb[i * 3 + 1] = logical[i * 4 + 1]; rgb[i * 3 + 2] = logical[i * 4 + 2]; }
  return { bytes: gifFromRgb(W, H, rgb), title: 'Gemelo · ' + (!state.power ? 'apagada' : !state.screen ? 'pantalla apagada' : fn().name) };
}
function notice(message, state = 'down') {
  sendState.textContent = message;
  sendState.dataset.state = state;
}
function ready() {
  if (!state.power || !state.screen) {
    notice('Pantalla simulada apagada. Controla la pantalla física desde Bubble.');
    return false;
  }
  if (fn().id === 'content' && !clip?.bytes) {
    notice('Espera a que se cargue la señal o selecciona una pieza.');
    return false;
  }
  return true;
}
async function sendToMug() {
  if (sending || !ready()) return;
  if (Date.now() - sentAt < 3000) return notice('Espera tres segundos antes de volver a enviar.');
  const { bytes, title } = shown();
  sending = true;
  sendButton.disabled = true;
  sentAt = Date.now();
  notice('Contactando con Bubble · ' + title, 'pending');
  try {
    const r = await fetch(api('api/twin-send?title=' + encodeURIComponent(title)), {
      method:'POST', headers:{ 'Content-Type':'image/gif', 'X-PixelCup-Id':crypto.randomUUID() },
      body:bytes, signal:AbortSignal.timeout(15000)
    });
    const data = await r.json();
    if (!r.ok || !data.ok) {
      if (r.status === 401) { pair.hidden = false; $('pair-key').focus(); }
      return notice(data.error || 'Resultado desconocido. Comprueba los LED antes de repetir.');
    }
    const result = data.delivery;
    notice('«' + title + '» · ' + result.message, result.status === 'failed' ? 'down' : 'pending');
    if (data.published) {
      const status = { ...state.physical?.status, mug_status:data.status, gif_at:data.status.ts };
      state.physical = { ...state.physical, status };
      renderPhysical();
    }
  } catch {
    notice('Sin respuesta del player. Comprueba los LED antes de repetir.', 'pending');
  } finally { sending = false; sendButton.disabled = false; }
}
pair.onsubmit = async event => {
  event.preventDefault();
  const field = $('pair-key'), body = JSON.stringify({ key:field.value });
  field.value = '';
  try {
    const r = await fetch(api('api/twin-link'), { method:'POST', headers:{'Content-Type':'application/json'},
      body, signal:AbortSignal.timeout(8000) });
    const data = await r.json();
    if (!r.ok || !data.ok) return notice(data.error || 'No se pudo vincular el navegador.');
    pair.hidden = true;
    sentAt = 0;
    notice('Navegador vinculado. Pulsa «Enviar a la taza» para probar.', 'up');
  } catch { notice('No se pudo vincular el navegador.'); }
};
sendButton.onclick = sendToMug;
const share = $('share-gif');
if (navigator.canShare?.({ files:[new File(['GIF'], 'pixelcup.gif', {type:'image/gif'})] })) share.textContent = 'Compartir GIF';
share.onclick = async () => {
  if (!ready()) return;
  const file = new File([shown().bytes], 'pixelcup.gif', {type:'image/gif'});
  if (navigator.canShare?.({files:[file]})) {
    try { await navigator.share({ files:[file] }); return; }
    catch (error) { if (error.name === 'AbortError') return; }
  }
  const link = document.createElement('a');
  link.href = URL.createObjectURL(file);
  link.download = file.name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 30000);
};

// ── Bucle
let last = performance.now(), painted = 0;
function tick(now) {
  const dt = Math.min(.1, (now - last) / 1000); last = now;
  resize();
  lift += (liftTarget - lift) * Math.min(1, dt * 5);
  if (mug) {
    mug.position.y = lift * .045;
    mug.rotation.z = Math.sin(lift * Math.PI) * .05;
    for (const [id, node] of Object.entries(points)) {
      const age = (now - (flashes[id] || -1e9)) / 1000, pulse = .5 + .5 * Math.sin(now / 420);
      node.material.emissiveIntensity = age < .6 ? 3 - age * 4 : .35 + pulse * .35;
      node.material.color.set(age < .6 ? '#ffffff' : '#00ff41');
    }
  }
  if (now - painted > 60) { drawFace(now); paint(); painted = now; }
  controls.update();
  renderer.render(scene, camera);
  requestAnimationFrame(tick);
}
requestAnimationFrame(tick);

select(-1);
void pollPhysical();
const follow = $('follow');
let liveTimer, physicalTimer;
function refresh() { void pollLive(); void pollPhysical(); }
$('refresh').onclick = refresh;
function stopLive() { clearInterval(liveTimer); clearInterval(physicalTimer); }
function updateLive() {
  stopLive();
  if (!follow.checked || document.hidden) return;
  refresh();
  liveTimer = setInterval(pollLive, 2000);
  physicalTimer = setInterval(pollPhysical, 15000);
}
follow.onchange = updateLive;
document.addEventListener('visibilitychange', updateLive);
addEventListener('pagehide', stopLive);
if (new URLSearchParams(location.search).has('store')) follow.checked = true;
if (follow.checked) updateLive();

// API para la consola Expert y para las pruebas
window.TazaTwin = {
  interact, select, state, send: sendToMug, functions: FUNCTIONS, fn: () => fn().id,
  signal: () => current < 0 ? 'live' : entries[current].title,
  next: () => $('next').click(), previous: () => $('previous').click(),
  view(name) { const v = { frente: [0, 1.5, 6.6], izquierda: [-3.0, 2, 5.0], derecha: [3.0, 2, 5.0], arriba: [-1.2, 6.2, 2.6], detras: [1.5, 2, -6.4] }[name]; if (!v) return false; camera.position.set(...v); controls.update(); return true; },
};
