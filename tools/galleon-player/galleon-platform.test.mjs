// Adaptador multiplataforma del Galleon (Woz, 23-nov-2026): lo que cambia entre macOS y Windows, sin hardware.
import assert from 'node:assert/strict';
import test from 'node:test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const p = require('./galleon-platform.cjs');
const { shouldRestart } = require('./galleon-supervisor.cjs');

test('Windows: tasklist en CSV se lee y StreamDeck.exe o iCUE.exe se quedan el teclado (sin distinguir mayúsculas)', () => {
  const csv = '"System Idle Process","0","Services","0","8 K"\r\n"StreamDeck.exe","4312","Console","1","120.512 K"\r\n"explorer.exe","9","Console","1","1 K"\r\n';
  assert.deepEqual(p.parseTasklist(csv), ['System Idle Process', 'StreamDeck.exe', 'explorer.exe']);
  assert.equal(p.holderFrom(p.parseTasklist(csv), { platform: 'win32' }), 'Elgato Stream Deck');
  assert.equal(p.holderFrom(['ICUE.EXE', 'explorer.exe'], { platform: 'win32' }), 'Corsair iCUE');
  assert.equal(p.holderFrom(['ICUE.EXE'], { platform: 'win32', icue: 'compartir' }), '', 'con ADMIRA_GALLEON_ICUE=compartir no se cede a iCUE');
  assert.equal(p.holderFrom(['Corsair.Service.exe', 'iCUEDevicePluginHost.exe'], { platform: 'win32' }), '', 'el servicio de fondo de iCUE no pinta las teclas');
  assert.equal(p.holderFrom(['explorer.exe'], { platform: 'win32', starbucks: true }), 'controlador Starbucks (AdmiraCorsair)');
  assert.equal(p.holderFrom(['explorer.exe'], { platform: 'win32' }), '');
});

test('macOS: se mantiene la detección de Elgato por su ruta completa y se añade iCUE', () => {
  assert.equal(p.holderFrom([p.ELGATO_MAC_BIN, '/usr/sbin/cfprefsd'], { platform: 'darwin' }), 'Elgato Stream Deck');
  assert.equal(p.holderFrom(['/Applications/Corsair iCUE5 Software/iCUE.app/Contents/MacOS/iCUE'], { platform: 'darwin' }), 'Corsair iCUE');
  assert.equal(p.holderFrom(['/usr/sbin/cfprefsd'], { platform: 'darwin' }), '');
});

test('la lista de procesos no usa /bin/ps en Windows', () => {
  assert.deepEqual([p.processCommand('win32').file, p.processCommand('win32').args], ['tasklist.exe', ['/fo', 'csv', '/nh']]);
  assert.equal(p.processCommand('darwin').file, '/bin/ps');
});

test('el latido lleva el equipo real: ADMIRANEXT01…05 → AdmiraNeXT0N, los Mac por su nombre y se puede forzar', () => {
  assert.equal(p.machineName('ADMIRANEXT01'), 'AdmiraNeXT01');
  assert.equal(p.machineName('admiranext5'), 'AdmiraNeXT05');
  assert.equal(p.machineName('AdmiraNeXT-03.planeta7.lan'), 'AdmiraNeXT03');
  assert.equal(p.machineName('MacStudio.local'), 'MacStudio');
  assert.equal(p.machineName('Mac-Studio-de-Carlos.local'), 'MacStudio');
  assert.equal(p.machineName('Carloss-Mac-mini.local'), 'MacMini');
  assert.equal(p.machineName('MacBook-Pro-16.local'), 'MBP16');
  assert.equal(p.machineName('DESKTOP-7Q2X'), 'DESKTOP-7Q2X');
  assert.equal(p.machineName('ADMIRANEXT02', { ADMIRA_GALLEON_MACHINE: 'Planeta7-Sala' }), 'Planeta7-Sala');
  assert.equal(p.machineName('ADMIRANEXT02', { ADMIRA_GALLEON_MACHINE: '<script>' }), 'AdmiraNeXT02', 'un nombre forzado sin forma no se usa');
  assert.equal(p.machineName(''), 'desconocido');
  assert.equal(p.osLabel('win32'), 'Windows');
  assert.equal(p.osLabel('darwin'), 'macOS');
});

test('Chrome for Testing propio en Windows y Mac; en Windows nunca el Chrome del usuario', () => {
  const dirs = { 'C:\\Users\\csilv\\.admira-galleon\\browsers\\chrome': ['win64-140.0.1', 'win64-142.0.7444.59', 'mac_arm-142'] };
  const exists = file => file === 'C:\\Users\\csilv\\.admira-galleon\\browsers\\chrome\\win64-142.0.7444.59\\chrome-win64\\chrome.exe';
  assert.equal(p.chromeForTesting('C:\\Users\\csilv\\.admira-galleon', { platform: 'win32', readdir: dir => dirs[dir], exists }),
    'C:\\Users\\csilv\\.admira-galleon\\browsers\\chrome\\win64-142.0.7444.59\\chrome-win64\\chrome.exe');
  assert.equal(p.chromeForTesting('C:\\x', { platform: 'win32', readdir: () => { throw new Error('ENOENT'); }, exists }), '');
  assert.equal(p.chromeFallback('win32'), '');
  const mac = p.chromeForTesting('/Users/csilv/.admira-galleon', { platform: 'darwin', readdir: () => ['mac_arm-142.0.1'], exists: () => true });
  assert.match(mac, /mac_arm-142\.0\.1\/chrome-mac-arm64\/Google Chrome for Testing\.app/);
  assert.match(p.chromeFallback('darwin'), /^\/Applications\/Google Chrome\.app/);
});

test('funciones por plataforma: en Windows sin flechas IOKit y jingle por Chrome; Elgato se reabre en segundo plano', () => {
  assert.deepEqual(p.features('win32'), { arrows: false, jingle: 'chrome', returnToElgato: true });
  assert.deepEqual(p.features('darwin'), { arrows: true, jingle: 'afplay', returnToElgato: true });
  const win = p.elgatoLauncher('win32', { ProgramFiles: 'C:\\Program Files' }, file => file === 'C:\\Program Files\\Elgato\\StreamDeck\\StreamDeck.exe');
  assert.deepEqual(win, { file: 'C:\\Program Files\\Elgato\\StreamDeck\\StreamDeck.exe', args: ['--runinbk'], detached: true });
  assert.equal(p.elgatoLauncher('win32', {}, () => false), null, 'sin Elgato instalado no se lanza nada');
  assert.deepEqual(p.elgatoLauncher('darwin').args, ['-g', '-j', '-a', p.ELGATO_MAC_APP, '--args', '--runinbk']);
  assert.equal(p.starbucksReadyFile('C:\\Users\\csilv', 'win32', { APPDATA: 'C:\\Users\\csilv\\AppData\\Roaming' }), 'C:\\Users\\csilv\\AppData\\Roaming\\AdmiraCorsair\\fullscreen\\ready.json');
  assert.equal(p.starbucksReadyFile('/Users/csilv', 'darwin'), '/Users/csilv/Library/Application Support/AdmiraCorsair/fullscreen/ready.json');
});

test('detección en caliente con histéresis: un listado vacío suelto no lo da por desenchufado', () => {
  const presence = p.createPresence({ misses: 2 });
  assert.equal(presence(false), false);
  assert.equal(presence(true), true);
  assert.equal(presence(false), true);
  assert.equal(presence(false), false);
  assert.equal(presence(true), true);
  assert.deepEqual(p.galleonCandidates([{ model: 'original', path: 'a' }, { model: 'galleon-k100', path: 'b' }, { model: 'galleon-k100' }, null]).map(e => e.path), ['b']);
  assert.deepEqual(p.galleonCandidates(undefined), []);
});

test('el vigilante de Windows relanza sólo si el adaptador cae, no si se pidió parar', () => {
  assert.equal(shouldRestart(1, null, false), true);
  assert.equal(shouldRestart(null, 'SIGKILL', false), true);
  assert.equal(shouldRestart(0, null, false), false);
  assert.equal(shouldRestart(1, null, true), false);
});
