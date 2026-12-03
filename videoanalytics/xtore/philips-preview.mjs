const SCREEN = 'p7-mupi';
const SOURCE = 'xtore-virtual-zapatillas';
const OJOS = 'http://localhost:8360/';

const virtual = document.getElementById('mupi-virtual');
const philips = document.getElementById('mupi-philips');
const both = document.getElementById('mupi-both');
const status = document.getElementById('mupi-status');
const stage = document.getElementById('stage');
const view = document.getElementById('mupi-directo');
let session;
let selected = 'virtual';

function renderMode(mode) {
  stage.classList.toggle('mupi-fisico', mode === 'philips');
  stage.classList.toggle('mupi-comparacion', mode === 'both');
  view.hidden = mode === 'virtual';
  virtual.setAttribute('aria-pressed', String(mode === 'virtual'));
  philips.setAttribute('aria-pressed', String(mode === 'philips'));
  both.setAttribute('aria-pressed', String(mode === 'both'));
}

function showVirtual(message = '') {
  session?.abort();
  session = null;
  selected = 'virtual';
  renderMode(selected);
  view.querySelector('img')?.remove();
  status.textContent = message;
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

async function showPhilips(mode) {
  selected = mode;
  if (session) {
    if (!view.hidden) renderMode(selected);
    return;
  }
  const controller = new AbortController();
  session = controller;
  const { signal } = controller;
  status.textContent = 'Comprobando Philips07 y Ojos Remotos del 04…';
  try {
    const [playing] = await Promise.all([checkPhilips(signal), fetchFrame(signal)]);
    if (signal.aborted) return;
    renderMode(selected);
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
    if (!signal.aborted) showVirtual(error.message);
  }
}

virtual.addEventListener('click', () => showVirtual());
philips.addEventListener('click', () => showPhilips('philips'));
both.addEventListener('click', () => showPhilips('both'));
window.addEventListener('pagehide', () => showVirtual());
