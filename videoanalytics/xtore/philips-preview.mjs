// Player Virtual / Player Real (Carlos, 16-12-2026): «ver ambas no es necesario si el botón de Solo Virtual
// (que lo renombramos como Player Virtual) y Solo Philips lo renombramos como Player Real tienen estado on
// (pulsado) y off (cuando volvemos a pulsar)». Cada botón es un interruptor independiente de su ventana
// (Mupi virtual / Philips07 por Ojos Remotos). Los dos encendidos = antigua vista «Ver ambas».
// Los dos apagados = solo la calle. El estado se guarda en localStorage. ?vista=ambas (o ?ambas=1) enciende los dos.
const SCREEN = 'p7-mupi';
const SOURCE = 'xtore-virtual-zapatillas';
const OJOS = 'http://localhost:8360/';
const KEY = 'xtore-players-toggles-v1';

const virtual = document.getElementById('mupi-virtual');
const philips = document.getElementById('mupi-philips');
const both = document.getElementById('mupi-both');
const status = document.getElementById('mupi-status');
const stage = document.getElementById('stage');
const view = document.getElementById('mupi-directo');
const signage = document.getElementById('signage');
let session;
let virtualOn = false;
let realOn = false;

const store = () => { try { return window.localStorage; } catch { return null; } };
function save() { try { store()?.setItem(KEY, JSON.stringify({virtual: virtualOn, real: realOn})); } catch {} }

function renderMode() {
  const mode = virtualOn && realOn ? 'both' : realOn ? 'philips' : virtualOn ? 'virtual' : 'none';
  stage.classList.toggle('mupi-fisico', mode === 'philips');
  stage.classList.toggle('mupi-comparacion', mode === 'both');
  stage.classList.toggle('players-uno', mode === 'virtual' || mode === 'philips');
  stage.classList.toggle('player-virtual-off', !virtualOn);
  stage.classList.toggle('player-real-on', realOn);
  view.hidden = !realOn;
  virtual.setAttribute('aria-pressed', String(virtualOn));
  philips.setAttribute('aria-pressed', String(realOn));
  both?.setAttribute('aria-pressed', String(virtualOn && realOn));
  virtual.classList?.toggle('player-off', !virtualOn);
  philips.classList?.toggle('player-off', !realOn);
  document.dispatchEvent?.(new CustomEvent('xtore-players-change', {detail: {virtual: virtualOn, real: realOn}}));
}

function stopReal() {
  session?.abort();
  session = null;
  view.querySelector('img')?.remove();
}

async function getJSON(url, signal) {
  try {
    const response = await fetch(url, { cache: 'no-store', signal: AbortSignal.any([signal, AbortSignal.timeout(4500)]) });
    if (!response.ok) throw new Error('Consulta no disponible');
    return await response.json();
  } catch {
    throw new Error('No se pudo consultar la emisión de la Philips07.');
  }
}

async function checkPhilips(signal) {
  const [assignment, now] = await Promise.all([
    getJSON('/api/virtual-players?device=' + SCREEN, signal),
    getJSON('/videoanalytics/api/philips-preview', signal).catch(() => null),
  ]);
  if (assignment.pairing?.source?.screen !== SOURCE) throw new Error('La Philips07 no está vinculada a Xtore.');
  return now?.playing === true ? true : now?.playing === false ? false : null;
}

function showEmissionStatus(playing) {
  status.textContent = playing
    ? 'Philips07 en emisión · Ojos Remotos del 04'
    : 'Philips07 vinculada · imagen de Ojos Remotos del 04 · ' +
      (playing === null ? 'telemetría no disponible' : 'emisión sin confirmar');
}

async function fetchFrame(signal) {
  const frame = new Image();
  frame.alt = 'Imagen de Ojos Remotos del 04';
  frame.src = OJOS + 'snap.jpg?t=' + Date.now();
  let timeout;
  try {
    await Promise.race([
      frame.decode(),
      new Promise((_, reject) => {
        timeout = setTimeout(() => reject(new Error('Tiempo de espera agotado')), 3500);
      }),
    ]);
  } catch {
    throw new Error('No llega imagen de Ojos Remotos. Comprueba el visor del 04 y el permiso de red local de Chrome.');
  } finally {
    clearTimeout(timeout);
  }
  if (!signal.aborted) {
    view.querySelector('img')?.remove();
    view.append(frame);
  }
}

// Bucle de Ojos Remotos mientras Player Real está encendido.
async function runReal() {
  if (session) return;
  const controller = new AbortController();
  session = controller;
  const { signal } = controller;
  status.textContent = 'Comprobando Philips07 y Ojos Remotos del 04…';
  try {
    const [playing] = await Promise.all([checkPhilips(signal), fetchFrame(signal)]);
    if (signal.aborted) return;
    renderMode();
    showEmissionStatus(playing);
    let nextCheck = Date.now() + 10000;
    while (!signal.aborted) {
      await new Promise(resolve => setTimeout(resolve, 750));
      if (signal.aborted) return;
      if (Date.now() >= nextCheck) {
        const playing = await checkPhilips(signal);
        if (!signal.aborted) showEmissionStatus(playing);
        nextCheck = Date.now() + 10000;
      }
      if (!signal.aborted) await fetchFrame(signal);
    }
  } catch (error) {
    if (!signal.aborted) {
      session = null;
      realOn = false;
      view.querySelector('img')?.remove();
      status.textContent = error.message;
      renderMode();
    }
  }
}

function apply({persist = true} = {}) {
  if (realOn) runReal();
  else { stopReal(); if (status.textContent && !/no está vinculada|No llega|No se pudo/.test(status.textContent)) status.textContent = ''; }
  renderMode();
  if (persist) save();
}

function setPlayers({virtual: v, real: r} = {}, options) {
  if (typeof v === 'boolean') virtualOn = v;
  if (typeof r === 'boolean') realOn = r;
  apply(options);
}

virtual.addEventListener('click', () => setPlayers({virtual: !virtualOn}));
philips.addEventListener('click', () => setPlayers({real: !realOn}));
// «Ver ambas» ya no se muestra; si algo lo pulsa (enlaces antiguos), enciende los dos.
both?.addEventListener('click', () => setPlayers({virtual: true, real: true}));
window.addEventListener('pagehide', () => { stopReal(); });

// Cerrar la ventana con × apaga su interruptor; encenderlo la vuelve a mostrar (ventanas-modos.mjs).
document.addEventListener?.('xtore-ventana-cerrada', event => {
  if (event.detail === 'mupi') setPlayers({virtual: false});
  if (event.detail === 'ojos') setPlayers({real: false});
});
document.addEventListener?.('xtore-ventanas-restaurar', () => setPlayers({virtual: true, real: true}));

window.xtorePlayers = {
  set: setPlayers,
  get virtual() { return virtualOn; },
  get real() { return realOn; },
};

// Estado inicial (Carlos, 16-12-2026, t221u): los dos players arrancan apagados en cada carga hasta que se pulsan.
// Apagar Player Virtual solo oculta su ventana (display:none): el Mupi sigue sincronizado y el relé al bus no cambia.
// Sin cámara, el Mupi ocupa la escena como player y se sigue viendo. ?vista=ambas (enlaces antiguos) enciende los dos.
let initial = null;
try {
  const params = new URLSearchParams(globalThis.location?.search || '');
  const vista = (params.get('vista') || params.get('mupi') || '').toLowerCase();
  if (['ambas', 'both', 'ver-ambas'].includes(vista) || params.get('ambas') === '1') initial = {virtual: true, real: true};
} catch {}
virtualOn = initial ? true : false; realOn = initial ? true : false;
apply({persist: false});
