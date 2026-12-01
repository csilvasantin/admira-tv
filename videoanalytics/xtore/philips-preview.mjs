const SCREEN = 'p7-mupi';
const SOURCE = 'xtore-virtual-zapatillas';
const OJOS = 'http://localhost:8360/';

const virtual = document.getElementById('mupi-virtual');
const philips = document.getElementById('mupi-philips');
const status = document.getElementById('mupi-status');
const stage = document.getElementById('stage');
const view = document.getElementById('mupi-directo');
let session;

function showVirtual(message = '') {
  session?.abort();
  session = null;
  stage.classList.remove('mupi-fisico');
  view.hidden = true;
  view.querySelector('img')?.remove();
  virtual.setAttribute('aria-pressed', 'true');
  philips.setAttribute('aria-pressed', 'false');
  status.textContent = message;
}

async function getJSON(url, signal) {
  const response = await fetch(url, { cache: 'no-store', signal: AbortSignal.any([signal, AbortSignal.timeout(4500)]) });
  if (!response.ok) throw new Error('No se pudo consultar la emisión de la Philips07.');
  return response.json();
}

async function checkPhilips(signal) {
  const [assignment, now] = await Promise.all([
    getJSON('/api/virtual-players?device=' + SCREEN, signal),
    getJSON('https://api.admira.store/signage/now?screen=' + SCREEN, signal),
  ]);
  if (assignment.pairing?.source?.screen !== SOURCE) throw new Error('La Philips07 no está vinculada a Xtore.');
  if (!now.item || !Number.isFinite(now.lastSeen) || Date.now() - now.lastSeen > 20000 || now.standby) {
    throw new Error('La Philips07 no está emitiendo.');
  }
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

async function showPhilips() {
  if (session) return;
  const controller = new AbortController();
  session = controller;
  const { signal } = controller;
  status.textContent = 'Comprobando Philips07 y Ojos Remotos del 04…';
  try {
    await Promise.all([checkPhilips(signal), fetchFrame(signal)]);
    if (signal.aborted) return;
    stage.classList.add('mupi-fisico');
    view.hidden = false;
    virtual.setAttribute('aria-pressed', 'false');
    philips.setAttribute('aria-pressed', 'true');
    status.textContent = 'Philips07 en emisión · Ojos Remotos del 04';
    let nextCheck = Date.now() + 10000;
    while (!signal.aborted) {
      await new Promise(resolve => setTimeout(resolve, 750));
      if (signal.aborted) return;
      if (Date.now() >= nextCheck) {
        await checkPhilips(signal);
        nextCheck = Date.now() + 10000;
      }
      if (!signal.aborted) await fetchFrame(signal);
    }
  } catch (error) {
    if (!signal.aborted) showVirtual(error.message);
  }
}

virtual.addEventListener('click', () => showVirtual());
philips.addEventListener('click', showPhilips);
window.addEventListener('pagehide', () => showVirtual());
