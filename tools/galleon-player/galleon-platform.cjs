'use strict';
// Lo que cambia entre macOS y Windows en el adaptador del Corsair Galleon 100 SD (Woz, 23-nov-2026, Carlos t1372u/t1373u:
// «poder conectarlo a cualquier ordenador de AdmiraNeXT en Planeta 7»). Todo puro o con dependencias inyectables, para
// probarlo sin hardware (galleon-platform.test.mjs). galleon-usb.cjs sólo llama a esto: nada de IOKit, afplay ni /bin/ps
// fuera de macOS.
const path = require('node:path');

/** Ejecutable de Elgato Stream Deck en macOS (ps -axo comm= da la ruta completa). */
const ELGATO_MAC_APP = '/Applications/Elgato Stream Deck.app';
const ELGATO_MAC_BIN = ELGATO_MAC_APP + '/Contents/MacOS/Stream Deck';

/**
 * Quién puede tener el USB del Galleon, por plataforma. En Windows el HID no es exclusivo (hidapi abre con
 * FILE_SHARE_READ|WRITE): si Elgato o iCUE corren a la vez, los dos escribirían la LCD y se pisarían. Por eso se cede.
 *  - Elgato Stream Deck: StreamDeck.exe (Windows) · «Stream Deck» dentro de Elgato Stream Deck.app (macOS).
 *  - Corsair iCUE: iCUE.exe (Windows) · iCUE (macOS, iCUE 5). Sólo la app; el servicio de fondo (Corsair.Service.exe,
 *    iCUEDevicePluginHost.exe) no pinta las teclas-pantalla. Se puede compartir con ADMIRA_GALLEON_ICUE=compartir.
 */
const HOLDERS = [
  { name: 'Elgato Stream Deck', match: { win32: ['streamdeck.exe'], darwin: [ELGATO_MAC_BIN], linux: ['streamdeck'] } },
  { name: 'Corsair iCUE', icue: true, match: { win32: ['icue.exe'], darwin: ['icue'], linux: [] } },
];

/** Normaliza un nombre de proceso para comparar: en Windows sin mayúsculas; en macOS la ruta tal cual y su base. */
function processMatches(list, wanted, platform) {
  if (platform === 'win32') return list.some(name => path.win32.basename(String(name).trim()).toLowerCase() === wanted);
  return list.some(name => { const line = String(name).trim(); return line === wanted || path.posix.basename(line).toLowerCase() === wanted.toLowerCase(); });
}

/** Nombre del programa que tiene el teclado ('' si está libre), a partir de la lista de procesos. */
function holderFrom(processes, { platform = process.platform, icue = 'ceder', starbucks = false } = {}) {
  for (const holder of HOLDERS) {
    if (holder.icue && icue === 'compartir') continue;
    if ((holder.match[platform] || []).some(wanted => processMatches(processes, wanted, platform))) return holder.name;
  }
  return starbucks ? 'controlador Starbucks (AdmiraCorsair)' : '';
}

/** `tasklist /fo csv /nh` → nombres de imagen. Cada línea: "StreamDeck.exe","1234","Console","1","50.000 K". */
function parseTasklist(text) {
  return String(text || '').split(/\r?\n/).map(line => (line.match(/^"([^"]+)"/) || [])[1]).filter(Boolean);
}

/** Lista de procesos (comando a ejecutar) sin /bin/ps en Windows. */
function processCommand(platform = process.platform) {
  if (platform === 'win32') return { file: 'tasklist.exe', args: ['/fo', 'csv', '/nh'], parse: parseTasklist };
  return { file: '/bin/ps', args: ['-axo', 'comm='], parse: text => String(text || '').split('\n').map(line => line.trim()).filter(Boolean) };
}

/**
 * Nombre de la máquina que va en el latido (antes, 'MacStudio' fijo). Orden: ADMIRA_GALLEON_MACHINE si es válido;
 * los PCs de Planeta 7 (ADMIRANEXT01…05, también «AdmiraNeXT-03» o «admiranext3») → AdmiraNeXT0N; los Mac de la flota
 * por su hostname (MacStudio, MacMini, MBP16, MBP14); y si no, el hostname limpio (sin .local ni dominio).
 */
function machineName(hostname, env = {}) {
  const valid = value => /^[A-Za-z0-9][A-Za-z0-9 ._-]{0,39}$/.test(value);
  const forced = String(env.ADMIRA_GALLEON_MACHINE || '').trim();
  if (forced && valid(forced)) return forced;
  const host = String(hostname || '').trim().replace(/\.(local|lan|home)$/i, '').split('.')[0];
  const flat = host.toLowerCase().replace(/[^a-z0-9]/g, '');
  const pc = flat.match(/^admiranext0*(\d{1,2})$/);
  if (pc) return 'AdmiraNeXT' + pc[1].padStart(2, '0');
  if (/macstudio/.test(flat)) return 'MacStudio';
  if (/macmini/.test(flat)) return 'MacMini';
  if (/(macbookpro|mbp)16/.test(flat)) return 'MBP16';
  if (/(macbookpro|mbp)14/.test(flat)) return 'MBP14';
  const clean = host.replace(/[^A-Za-z0-9 ._-]/g, '').slice(0, 40);
  return clean && valid(clean) ? clean : 'desconocido';
}

/** Sistema para el latido (device.system.os). */
const osLabel = (platform = process.platform) => platform === 'win32' ? 'Windows' : platform === 'darwin' ? 'macOS' : platform === 'linux' ? 'Linux' : platform;

/**
 * Chrome for Testing propio del adaptador (lo instala el instalador en <RUNTIME>/browsers): nunca el Chrome de Carlos.
 * macOS: chrome/mac_arm-<versión>/chrome-mac-arm64/…/Google Chrome for Testing · Windows: chrome/win64-<versión>/chrome-win64/chrome.exe.
 */
function chromeForTesting(runtime, { platform = process.platform, readdir, exists }) {
  const join = platform === 'win32' ? path.win32.join : path.posix.join;
  const root = join(runtime, 'browsers', 'chrome');
  let versions = [];
  try { versions = readdir(root); } catch { return ''; }
  const prefix = platform === 'win32' ? 'win' : platform === 'darwin' ? 'mac' : 'linux';
  versions = versions.filter(name => name.startsWith(prefix)).sort((a, b) => a.localeCompare(b, 'en', { numeric: true })).reverse();
  for (const name of versions) {
    const binary = platform === 'win32' ? join(root, name, name.startsWith('win32') ? 'chrome-win32' : 'chrome-win64', 'chrome.exe')
      : platform === 'darwin' ? join(root, name, name.startsWith('mac_arm') ? 'chrome-mac-arm64' : 'chrome-mac-x64', 'Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing')
      : join(root, name, 'chrome-linux64', 'chrome');
    if (exists(binary)) return binary;
  }
  return '';
}

/** Último recurso si no hay Chrome for Testing: sólo en macOS (comportamiento histórico). En Windows NUNCA el Chrome de Carlos. */
const chromeFallback = (platform = process.platform) => platform === 'darwin' ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' : '';

/** Qué funciones hay en cada plataforma (status.json y README lo cuentan). */
function features(platform = process.platform) {
  const mac = platform === 'darwin';
  return {
    arrows: mac,                 // Ctrl+flechas del teclado: helper IOKit; en Windows el HID del teclado es del sistema.
    jingle: mac ? 'afplay' : 'chrome', // en Windows el jingle suena por el propio Chrome headless (mismo altavoz que el vídeo)
    returnToElgato: true,        // tecla 12 mantenida
  };
}

/** Cómo volver a abrir Elgato en segundo plano (tecla 12 mantenida). null si no está instalado. */
function elgatoLauncher(platform = process.platform, env = {}, exists = () => true) {
  if (platform === 'darwin') return { file: '/usr/bin/open', args: ['-g', '-j', '-a', ELGATO_MAC_APP, '--args', '--runinbk'] };
  if (platform === 'win32') {
    const roots = [env.ProgramFiles, env['ProgramFiles(x86)'], 'C:\\Program Files'].filter(Boolean);
    for (const root of roots) {
      const exe = path.win32.join(root, 'Elgato', 'StreamDeck', 'StreamDeck.exe');
      if (exists(exe)) return { file: exe, args: ['--runinbk'], detached: true };
    }
  }
  return null;
}

/** Fichero «listo» del controlador Starbucks (AdmiraCorsair) en cada sistema. */
function starbucksReadyFile(home, platform = process.platform, env = {}) {
  if (platform === 'win32') return path.win32.join(env.APPDATA || path.win32.join(home, 'AppData', 'Roaming'), 'AdmiraCorsair', 'fullscreen', 'ready.json');
  return path.posix.join(home, 'Library/Application Support/AdmiraCorsair/fullscreen/ready.json');
}

/**
 * Presencia del teclado con histéresis: un listado vacío suelto (Windows re-enumera HID al despertar) no lo da por
 * desenchufado; hacen falta `misses` lecturas seguidas. Devuelve una función (seen:boolean) → present:boolean.
 */
function createPresence({ misses = 3 } = {}) {
  let present = false, missing = 0;
  return seen => {
    if (seen) { present = true; missing = 0; }
    else if (present && ++missing >= misses) present = false;
    return present;
  };
}

/** Candidatos Galleon de listStreamDecks(); en Windows hay una colección HID por interfaz: se prueban en orden. */
const galleonCandidates = list => (Array.isArray(list) ? list : []).filter(entry => entry && entry.model === 'galleon-k100' && entry.path);

module.exports = { ELGATO_MAC_APP, ELGATO_MAC_BIN, HOLDERS, holderFrom, parseTasklist, processCommand, machineName, osLabel,
  chromeForTesting, chromeFallback, features, elgatoLauncher, starbucksReadyFile, createPresence, galleonCandidates };
