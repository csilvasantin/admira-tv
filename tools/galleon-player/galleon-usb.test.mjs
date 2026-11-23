// El adaptador real (galleon-usb.cjs) contra un USB, un Chrome y un sharp simulados (test-fakes/): detección en
// caliente, cesión a Elgato, standby sin teclado, nombre de equipo en el latido, jingle por Chrome y parada limpia.
// Sin hardware: el USB se «enchufa» escribiendo 1 en un fichero. Woz, 23-nov-2026.
import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
let port = 47300 + Math.floor(Math.random() * 500);

function harness({ plugged, machine }) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'galleon-'));
  for (const [file, name] of [['elgato-stream-deck-node.cjs', '@elgato-stream-deck/node'], ['sharp.cjs', 'sharp'], ['puppeteer-core.cjs', 'puppeteer-core']]) {
    const dir = path.join(home, 'node_modules', name);
    fs.mkdirSync(dir, { recursive: true });
    fs.copyFileSync(path.join(here, 'test-fakes', file), path.join(dir, 'index.js'));
  }
  if (machine) fs.writeFileSync(path.join(home, 'machine.txt'), machine);
  const usb = path.join(home, 'usb-state'), events = path.join(home, 'events.log');
  fs.writeFileSync(usb, plugged ? '1' : '0'); fs.writeFileSync(events, '');
  const child = spawn(process.execPath, [path.join(here, 'galleon-usb.cjs')], { stdio: 'ignore', env: { ...process.env,
    ADMIRA_GALLEON_HOME: home, ADMIRA_GALLEON_CHROME: '/nonexistent/chrome-for-testing', ADMIRA_GALLEON_ABSENT_MS: '1500',
    ADMIRA_GALLEON_LOCK_PORT: String(port++), ADMIRA_GALLEON_FPS: '5', FAKE_USB_STATE: usb, FAKE_LOG: events } });
  const exited = new Promise(resolve => child.on('exit', code => resolve(code)));
  return {
    home, child, exited,
    plug: on => fs.writeFileSync(usb, on ? '1' : '0'),
    events: () => fs.readFileSync(events, 'utf8').split('\n').filter(Boolean).map(line => JSON.parse(line)),
    status: () => { try { return JSON.parse(fs.readFileSync(path.join(home, 'status.json'), 'utf8')); } catch { return {}; } },
    async until(check, ms = 8000) { const end = Date.now() + ms; while (Date.now() < end) { if (check(this.events(), this.status())) return true; await sleep(100); } return false; },
    async stop() { fs.writeFileSync(path.join(home, 'stop.flag'), 'x'); const code = await Promise.race([exited, sleep(6000).then(() => 'timeout')]); if (code === 'timeout') child.kill('SIGKILL'); return code; },
  };
}

test('sin teclado no abre Chrome ni late; al enchufarlo lo toma (saltando la colección HID que no abre) y late con su equipo', async () => {
  const pc = harness({ plugged: false, machine: 'AdmiraNeXT03' });
  try {
    await sleep(1500);
    assert.equal(pc.events().filter(e => e.ev === 'chrome-launch').length, 0, 'sin Galleon no hay Chrome (ni latido)');
    assert.equal(pc.status().standby, 'sin teclado');
    assert.equal(pc.status().machine, 'AdmiraNeXT03');
    pc.plug(true);
    assert.ok(await pc.until(e => e.some(x => x.ev === 'lcd')), 'al enchufarlo vuelca la LCD');
    const ev = pc.events();
    const launch = ev.find(e => e.ev === 'chrome-launch');
    assert.equal(launch.headless, true);
    assert.equal(launch.mute, false, 'el vídeo suena por Chrome headless');
    assert.deepEqual(launch.ignored, ['--mute-audio']);
    assert.equal(ev.find(e => e.ev === 'usb-open').path, 'hid-col-sd');
    const live = ev.filter(e => e.ev === 'output' && e.connected);
    assert.ok(live.length > 0);
    assert.equal(live.at(-1).present, true);
    assert.equal(live.at(-1).machine, 'AdmiraNeXT03');
    assert.equal(live.at(-1).version, 'usb-11');
    assert.ok(await pc.until(e => e.some(x => x.ev === 'jingle')), 'pieza nueva: jingle por Chrome fuera de macOS');
    assert.equal(pc.events().find(e => e.ev === 'jingle').wav, true);
    // Desenchufar: suelta el USB, avisa a la página (present:false → no late) y cierra Chrome a los 1,5 s.
    pc.plug(false);
    assert.ok(await pc.until(e => e.some(x => x.ev === 'output' && x.present === false)), 'la página sabe que aquí ya no está');
    assert.ok(await pc.until(e => e.some(x => x.ev === 'chrome-close')), 'sin teclado cierra Chrome');
    assert.ok(await pc.until((_, s) => s.standby === 'sin teclado' && s.connected === false && s.browser === false));
    // Volver a enchufar: hot-plug otra vez.
    pc.plug(true);
    assert.ok(await pc.until(e => e.filter(x => x.ev === 'usb-open').length === 2), 'vuelve a tomarlo');
    assert.equal(await pc.stop(), 0, 'stop.flag: parada limpia (código 0, el vigilante no relanza)');
    assert.equal(pc.events().at(-1).ev, 'chrome-close');
    assert.ok(pc.events().some(e => e.ev === 'usb-close'));
  } finally { pc.child.kill('SIGKILL'); }
});

test('dos equipos con adaptador: sólo el que tiene el teclado emite; el otro ni abre Chrome', async () => {
  const a = harness({ plugged: true, machine: 'AdmiraNeXT01' }), b = harness({ plugged: false, machine: 'AdmiraNeXT02' });
  try {
    assert.ok(await a.until(e => e.some(x => x.ev === 'output' && x.connected && x.machine === 'AdmiraNeXT01')));
    await sleep(500);
    assert.equal(b.events().length, 0, 'el AdmiraNeXT02 no lanza Chrome ni escribe estado en la página');
    assert.equal(b.status().present, false);
  } finally { await Promise.all([a.stop(), b.stop()]); a.child.kill('SIGKILL'); b.child.kill('SIGKILL'); }
});

test('si Elgato Stream Deck corre, cede: no abre el USB, la página queda en reposo y retoma al cerrarse Elgato', { skip: process.platform === 'win32' }, async () => {
  // Un proceso que se llama «streamdeck» (copia de sleep): lo que holderFrom busca en Linux.
  const bin = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'elgato-')), 'streamdeck');
  fs.copyFileSync(execFileSync('sh', ['-c', 'command -v sleep'], { encoding: 'utf8' }).trim(), bin); fs.chmodSync(bin, 0o755);
  const elgato = spawn(bin, ['60'], { stdio: 'ignore' });
  const pc = harness({ plugged: true, machine: 'AdmiraNeXT04' });
  try {
    assert.ok(await pc.until((_, s) => s.yielding === 'Elgato Stream Deck'), 'cede a Elgato');
    assert.equal(pc.events().filter(e => e.ev === 'usb-open').length, 0, 'no toca el USB');
    const out = pc.events().filter(e => e.ev === 'output').at(-1);
    assert.deepEqual([out.connected, out.present], [false, true], 'reposo honesto: enchufado aquí, pero sin señal');
    elgato.kill();
    assert.ok(await pc.until(e => e.some(x => x.ev === 'usb-open')), 'Elgato cerrado: lo toma');
  } finally { elgato.kill('SIGKILL'); await pc.stop(); pc.child.kill('SIGKILL'); }
});

test('una segunda copia en el mismo equipo sale sin tocar nada', async () => {
  const a = harness({ plugged: false });
  try {
    await a.until((_, s) => s.pid);
    const second = spawn(process.execPath, [path.join(here, 'galleon-usb.cjs')], { stdio: 'ignore', env: { ...process.env, ADMIRA_GALLEON_HOME: a.home,
      ADMIRA_GALLEON_LOCK_PORT: String(port - 1), ADMIRA_GALLEON_CHROME: '/nonexistent', FAKE_USB_STATE: path.join(a.home, 'usb-state'), FAKE_LOG: path.join(a.home, 'events.log') } });
    const code = await new Promise(resolve => second.on('exit', resolve));
    assert.equal(code, 0);
    assert.match(fs.readFileSync(path.join(a.home, 'player.log'), 'utf8'), /ya hay un adaptador vivo/);
  } finally { await a.stop(); a.child.kill('SIGKILL'); }
});
