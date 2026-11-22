// Gemelo digital de la taza PixelCup P1 (pantalla 32×16) — misión 7658.
// Mismo patrón que /digital-twins/galleon-100/twin.mjs: Three.js + OrbitControls,
// la señal del player pintada en la pantalla del objeto, señal/playlist,
// anterior/siguiente y estado del equipo físico leído del propio player.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { decodeGif } from './taza-gif.mjs';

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

new GLTFLoader().load(new URL('taza.glb?v=7658-1', API).href, gltf => {
  world.add(gltf.scene);
  gltf.scene.traverse(node => { parts[node.name] = node; });
  mug = parts.Taza;
  parts.Pantalla.material = new THREE.MeshStandardMaterial({ map: texture, emissiveMap: texture, emissive: '#ffffff', emissiveIntensity: 1.5, roughness: .4 });
  parts.Pantalla.userData.point = 'touch'; hits.push(parts.Pantalla);   // la superficie táctil es la propia cara LED
  for (const [id, name] of [['touch', 'Punto_Tactil'], ['wifi', 'Punto_Wifi'], ['dock', 'Punto_Base']]) {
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
picker.replaceChildren(new Option('Señal real del player (lo mismo que la taza)', LIVE), ...entries.map((e, i) => new Option('Prueba · ' + e.title, String(i))));
let current = -1, clip = null, clipFrame = 0, clipAt = 0, liveStamp = null, liveText = '', liveReceived = 0, request = 0;
const state = { face: 'signal', faceUntil: 0, holdFrom: 0, docked: true, battery: 82, physical: null };

async function load(url, token) {
  const response = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(8000) });
  if (!response.ok) throw new Error('HTTP ' + response.status);
  const gif = decodeGif(await response.arrayBuffer());
  if (gif.width !== W || gif.height !== H) throw new Error('la pieza no es de 32×16');
  if (token !== request) return false;
  clip = gif; clipFrame = 0; clipAt = performance.now();
  return true;
}

function select(index) {
  if (index < 0 || !entries.length) { current = -1; picker.value = LIVE; liveStamp = null; request++; status.textContent = 'Señal real del player · esperando a la taza…'; void pollLive(); return; }
  current = (index + entries.length) % entries.length;
  picker.value = String(current);
  const token = ++request, entry = entries[current];
  status.textContent = 'Cargando «' + entry.title + '»…';
  $('caption').textContent = 'Pieza de prueba: ' + entry.title; strip.closest('figure').hidden = true; stripStamp = null;
  load(api(entry.url), token).then(ok => { if (ok) status.textContent = 'Prueba en el gemelo · ' + entry.title + ' · ' + clip.frames.length + ' fotograma(s) · no se envía a la taza física'; })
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
      if (await load(api('gif.gif?t=' + encodeURIComponent(stamp)), token)) liveStamp = stamp;
    }
    $('caption').textContent = liveText ? 'En pantalla: ' + liveText + (liveText.length > 8 ? ' · la taza lo desplaza (8 caracteres de ancho)' : '') : 'Sin texto en la señal';
    if (stamp !== stripStamp) { stripStamp = stamp; paintStrip(data.mug_status?.name, data.mug_status?.verb); }
    status.textContent = 'Señal real del player · ' + (liveText || 'sin texto') + ' · ' + (clip?.frames.length || 0) + ' fotograma(s) · leída hace un instante';
  } catch (e) {
    if (current < 0) status.textContent = 'Sin señal del player (' + (e.name === 'TimeoutError' ? 'no responde' : e.message) + '). Reintentando…';
  } finally { polling = false; }
}

// ── Estado real de la taza física: última escritura y respuesta del puente (registro del player)
const RPC = /RPC\s+(\d+)(?:\s*·\s*(.+))?$/;
const when = ts => new Date(ts).toLocaleString('es-ES', { timeZone: 'Europe/Madrid', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const ago = ms => ms < 90e3 ? 'hace ' + Math.max(1, Math.round(ms / 1e3)) + ' s' : ms < 90 * 60e3 ? 'hace ' + Math.round(ms / 60e3) + ' min' : ms < 36 * 3600e3 ? 'hace ' + Math.round(ms / 3600e3) + ' h' : 'hace ' + Math.round(ms / 86400e3) + ' días';
async function pollPhysical() {
  if (document.hidden) return;
  try {
    const data = await fetch(api('api/log'), { cache: 'no-store', signal: AbortSignal.timeout(6000) }).then(r => r.json());
    const messages = Array.isArray(data.messages) ? data.messages : [];
    state.physical = { ...(state.physical || {}), log: messages };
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
  const failed = rpc && rpc[1] !== '0';
  const offline = failed && /11303|不在线|offline/i.test(bridge.text);
  let mode = 'unknown', line;
  if (!log) line = 'Taza física: última escritura ' + (write ? when(write) : 'desconocida') + ' · respuesta del puente no disponible';
  else if (failed) { mode = 'down'; line = 'Taza física: ' + (offline ? 'desconectada' : 'no responde') + ' desde el ' + when(bridge.ts) + ' · RPC ' + rpc[1] + (offline ? ' (dispositivo fuera de línea)' : '') + ' · última escritura ' + when(write); }
  else if (bridge) { mode = Date.now() - bridge.ts < 15 * 60e3 ? 'up' : 'idle'; line = 'Taza física: último envío aceptado el ' + when(bridge.ts) + ' (' + ago(Date.now() - bridge.ts) + ') · confirmación visual pendiente'; }
  else line = 'Taza física: sin envíos registrados · última escritura ' + (write ? when(write) : 'desconocida');
  physical.textContent = line;
  physical.dataset.state = mode;
  $('phys-state').textContent = mode === 'down' ? (offline ? 'Desconectada' : 'No responde') : mode === 'up' ? 'Respondiendo' : mode === 'idle' ? 'Sin actividad reciente' : 'Sin datos';
  $('phys-state').dataset.state = mode;
  $('phys-write').textContent = write ? when(write) + ' · ' + ago(Date.now() - write) : '—';
  $('phys-bridge').textContent = bridge ? when(bridge.ts) + ' · ' + (rpc ? 'RPC ' + rpc[1] + (rpc[2] ? ' · ' + rpc[2] : '') : bridge.text) : (log ? 'Sin envíos en el registro' : 'No disponible');
  $('phys-ble').textContent = s.ble_name ? s.ble_name + ' · visto ' + ago(s.ble_age_ms || 0) : 'No visto';
  $('phys-project').textContent = s.mug_status?.storeId || '—';
}

function renderChat(messages) {
  const list = $('chat-log'); if (!list) return;
  // Lo más reciente arriba: el panel puede estar cerrado y no hay posición de scroll que conservar.
  list.replaceChildren(...messages.slice(-40).reverse().map(m => { const li = document.createElement('li'); const b = document.createElement('b'); b.textContent = m.author || '—'; const t = document.createElement('time'); t.textContent = when(m.ts); li.append(b, t, document.createTextNode(m.text || '')); return li; }));
}

// ── Los 3 puntos de interacción, simulados en el gemelo (no escriben en la taza física)
// 1 · pantalla táctil (toque: cambia de app; deslizar: cambia de pieza)
// 2 · icono Wi-Fi (pulsación larga de 1–2 s: emparejamiento)
// 3 · base de carga USB-C (posar / levantar)
const FACE_NAME = { signal: 'contenido', clock: 'reloj', hold: 'pulsación larga…', pair: 'emparejando Wi-Fi', battery: 'batería', charge: 'carga' };
const flashes = {};
const HOLD_MS = 1500;
function interact(point, arg) {
  const now = performance.now();
  let message;
  if (point === 'touch') {
    state.face = state.face === 'signal' ? 'clock' : 'signal'; state.faceUntil = 0;
    message = 'Toque en la pantalla → cambia de app: ' + FACE_NAME[state.face];
  } else if (point === 'swipe') {
    point = 'touch';
    state.face = 'signal'; state.faceUntil = 0;
    (Number(arg) < 0 ? $('previous') : $('next')).click();
    message = 'Deslizar ' + (Number(arg) < 0 ? 'a la derecha → pieza anterior' : 'a la izquierda → pieza siguiente') + ': ' + (current < 0 ? 'señal real' : entries[current].title);
  } else if (point === 'wifi') {
    state.face = 'hold'; state.holdFrom = now; state.faceUntil = 0;
    message = 'Pulsación larga de 1,5 s en el icono Wi-Fi → modo emparejamiento';
  } else if (point === 'dock') {
    state.docked = !state.docked; liftTarget = state.docked ? 0 : 1;
    state.face = state.docked ? 'charge' : 'battery'; state.faceUntil = now + 5000;
    message = state.docked ? 'Taza posada en la base USB-C → animación de carga' : 'Taza levantada de la base → nivel de batería';
  } else return;
  flashes[point] = now;
  reflect();
  $('sim').textContent = 'Simulado en el gemelo · ' + message;
  window.dispatchEvent(new CustomEvent('taza:interaction', { detail: { point, face: state.face, docked: state.docked } }));
  return message;
}
function reflect() {
  $('touch-state').textContent = state.face === 'clock' ? 'reloj' : 'contenido';
  $('wifi-state').textContent = state.face === 'hold' ? 'manteniendo…' : state.face === 'pair' ? 'emparejando' : 'en reposo';
  $('dock-state').textContent = state.docked ? 'en la base' : 'levantada';
}
for (const button of document.querySelectorAll('[data-point]')) button.onclick = () => interact(button.dataset.point, button.dataset.arg);

const WIFI = ['..#####..', '.#.....#.', '#..###..#', '..#...#..', '....#....'];
function wifi(x, y, color, arcs = 3) { WIFI.forEach((row, j) => { if ((j < 2 && arcs < 3) || (j < 4 && j > 1 && arcs < 2)) return; [...row].forEach((c, i) => { if (c === '#') dot(x + i, y + j, color); }); }); }
function drawFace(now) {
  if (state.face === 'hold' && now - state.holdFrom >= HOLD_MS) { state.face = 'pair'; state.faceUntil = now + 8000; flashes.wifi = now; reflect(); $('sim').textContent = 'Simulado en el gemelo · Emparejamiento Wi-Fi activo 8 s (solo 2,4 GHz en la taza real)'; }
  if (state.faceUntil && now > state.faceUntil) { state.face = 'signal'; state.faceUntil = 0; reflect(); }
  clear();
  if (state.face === 'signal') {
    if (!clip) { text('SIN', 2, 2, [70, 90, 80]); text('SENAL', 2, 9, [70, 90, 80]); return; }
    const frame = clip.frames[clipFrame];
    logical.set(frame.rgba);
    if (now - clipAt >= frame.delay) { clipFrame = (clipFrame + 1) % clip.frames.length; clipAt = now; }
  } else if (state.face === 'clock') {
    const d = new Date(), t = String(d.getHours()).padStart(2, '0') + (d.getSeconds() % 2 ? ' ' : ':') + String(d.getMinutes()).padStart(2, '0');
    text(t, Math.floor((W - width(t, 2)) / 2) + 1, 3, [0, 255, 65], 2);
  } else if (state.face === 'hold') {
    const done = Math.min(1, (now - state.holdFrom) / HOLD_MS);
    wifi(11, 2, [61, 255, 212]);
    for (let x = 4; x < 28; x++) dot(x, 12, x - 4 < done * 24 ? [61, 255, 212] : [20, 40, 48]);
  } else if (state.face === 'pair') {
    wifi(1, 5, [61, 255, 212], 1 + Math.floor(now / 350) % 3);
    text('WIFI', 13, 3, [220, 255, 230]);
    text('2.4G'.replace('.', ':'), 13, 10, [255, 77, 141]);
  } else if (state.face === 'battery' || state.face === 'charge') {
    const fill = state.face === 'charge' ? 1 + Math.floor(now / 220) % 8 : Math.round(state.battery / 100 * 8), color = [0, 255, 65];
    for (let x = 1; x < 12; x++) { dot(x, 4, color); dot(x, 11, color); }
    for (let y = 4; y < 12; y++) { dot(1, y, color); dot(11, y, color); }
    dot(12, 7, color); dot(12, 8, color);
    for (let i = 0; i < fill; i++) for (let y = 6; y < 10; y++) dot(3 + i, y, color);
    if (state.face === 'charge') text('USB', 15, 6, [220, 255, 230]); else text(state.battery + '%', 15, 6, [220, 255, 230]);
  }
}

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
const liveTimer = setInterval(pollLive, 2000), physicalTimer = setInterval(pollPhysical, 15000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) { void pollLive(); void pollPhysical(); } });
addEventListener('pagehide', () => { clearInterval(liveTimer); clearInterval(physicalTimer); }, { once: true });

// API para la consola Expert y para las pruebas
window.TazaTwin = {
  interact, select, state,
  signal: () => current < 0 ? 'live' : entries[current].title,
  next: () => $('next').click(), previous: () => $('previous').click(),
  view(name) { const v = { frente: [0, 1.5, 6.6], izquierda: [-3.0, 2, 5.0], derecha: [3.0, 2, 5.0], arriba: [-1.2, 6.2, 2.6], detras: [1.5, 2, -6.4] }[name]; if (!v) return false; camera.position.set(...v); controls.update(); return true; },
};
