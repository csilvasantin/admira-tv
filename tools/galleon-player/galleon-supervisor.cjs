#!/usr/bin/env node
'use strict';
// Vigilante del adaptador en Windows (Woz, 23-nov-2026): hace lo que launchd (KeepAlive) hace en macOS. Lanza
// galleon-usb.cjs sin ventana y lo relanza si cae (salida ≠ 0) tras 5 s; una salida limpia (0: parada pedida con
// stop.flag u otra copia ya viva) lo termina. Lo arranca la tarea programada «AdmiraGalleonPlayer» al iniciar sesión,
// oculta (galleon-oculto.vbs o conhost --headless): nada aparece en los monitores ni roba el foco.
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const { spawn } = require('node:child_process');

const RUNTIME = process.env.ADMIRA_GALLEON_HOME || path.join(os.homedir(), '.admira-galleon');
const STOP_FILE = path.join(RUNTIME, 'stop.flag');
const LOG = path.join(RUNTIME, 'supervisor.log');
const log = message => { try { fs.appendFileSync(LOG, new Date().toISOString() + ' ' + message + '\n'); } catch {} };

/** Decide si se relanza: sólo si cayó (código ≠ 0 o señal) y nadie pidió parar. Exportado para el test. */
const shouldRestart = (code, signal, stopRequested) => !stopRequested && (code !== 0 || Boolean(signal));

function run(spawnAdapter = () => spawn(process.execPath, [path.join(__dirname, 'galleon-usb.cjs')], {
  cwd: RUNTIME, env: { ...process.env, ADMIRA_GALLEON_HOME: RUNTIME }, stdio: ['ignore', 'ignore', 'ignore'], windowsHide: true,
})) {
  const child = spawnAdapter();
  log('adaptador pid ' + child.pid);
  child.on('exit', (code, signal) => {
    const stop = fs.existsSync(STOP_FILE);
    log('adaptador salió code=' + code + ' signal=' + (signal || '') + (stop ? ' · parada pedida' : ''));
    if (shouldRestart(code, signal, stop)) setTimeout(() => run(spawnAdapter), 5000);
    else { try { fs.unlinkSync(STOP_FILE); } catch {} process.exit(0); }
  });
}

module.exports = { shouldRestart };
if (require.main === module) { fs.mkdirSync(RUNTIME, { recursive: true }); log('vigilante arranca en ' + os.hostname()); run(); }
