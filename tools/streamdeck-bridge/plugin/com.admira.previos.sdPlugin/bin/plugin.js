// Admira Previos · plugin del Stream Deck (AdmiraNeXT01).
// Las teclas de pieza ya no llevan la imagen grabada en el perfil: este plugin la pinta en vivo a partir de
// teclas-vivas.json, que previos.py reescribe en cuanto cambia el Stock (#streamdeck) o la playlist.
// Así una pieza nueva aparece en segundos y la app de Elgato no se cierra ni se reabre.
// Sin dependencias: Node del propio Stream Deck + un cliente WebSocket mínimo (solo 127.0.0.1).
'use strict';
const fs = require('fs'), path = require('path'), net = require('net'), crypto = require('crypto'), { spawn } = require('child_process');

const args = {};
for (let i = 2; i < process.argv.length - 1; i++) if (process.argv[i].startsWith('-')) args[process.argv[i].slice(1)] = process.argv[i + 1];

const RAIZ = path.resolve(__dirname, '..');
function puente() {
  try { return JSON.parse(fs.readFileSync(path.join(RAIZ, 'bridge.json'), 'utf8')); } catch (_) { return {}; }
}
const CFG = puente();
const DIR = CFG.dir || '';
const VIVAS = path.join(DIR, 'teclas-vivas.json');
const LOG = path.join(RAIZ, 'plugin.log');
function log(m) { try { fs.appendFileSync(LOG, new Date().toISOString() + ' ' + m + '\n'); } catch (_) {} }

// WebSocket mínimo (cliente, texto, enmascarado)
let sock = null, buf = Buffer.alloc(0);
function trama(op, data) {
  const mask = crypto.randomBytes(4);
  let head;
  if (data.length < 126) head = Buffer.from([0x80 | op, 0x80 | data.length]);
  else if (data.length < 65536) { head = Buffer.alloc(4); head[0] = 0x80 | op; head[1] = 0x80 | 126; head.writeUInt16BE(data.length, 2); }
  else { head = Buffer.alloc(10); head[0] = 0x80 | op; head[1] = 0x80 | 127; head.writeBigUInt64BE(BigInt(data.length), 2); }
  const out = Buffer.from(data);
  for (let i = 0; i < out.length; i++) out[i] ^= mask[i & 3];
  return Buffer.concat([head, mask, out]);
}
function enviar(obj) { if (sock) sock.write(trama(0x1, Buffer.from(JSON.stringify(obj)))); }
function leerTramas() {
  while (buf.length >= 2) {
    const op = buf[0] & 0x0f; let len = buf[1] & 0x7f, off = 2;
    if (len === 126) { if (buf.length < 4) return; len = buf.readUInt16BE(2); off = 4; }
    else if (len === 127) { if (buf.length < 10) return; len = Number(buf.readBigUInt64BE(2)); off = 10; }
    if (buf.length < off + len) return;
    const payload = buf.subarray(off, off + len); buf = buf.subarray(off + len);
    if (op === 0x1) { try { recibir(JSON.parse(payload.toString('utf8'))); } catch (e) { log('evento ' + e.message); } }
    else if (op === 0x9) sock.write(trama(0xa, payload));
    else if (op === 0x8) sock.end();
  }
}
function conectar() {
  const s = net.connect(Number(args.port), '127.0.0.1');
  const clave = crypto.randomBytes(16).toString('base64');
  let abierto = false;
  s.on('connect', () => s.write('GET / HTTP/1.1\r\nHost: 127.0.0.1:' + args.port + '\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n' +
    'Sec-WebSocket-Key: ' + clave + '\r\nSec-WebSocket-Version: 13\r\n\r\n'));
  s.on('data', (d) => {
    if (!abierto) {
      const t = d.toString('latin1'), fin = t.indexOf('\r\n\r\n');
      if (fin < 0) return;
      abierto = true; sock = s; buf = Buffer.from(d.subarray(fin + 4));
      enviar({ event: args.registerEvent, uuid: args.pluginUUID });
      log('registrado');
      leerTramas(); return;
    }
    buf = Buffer.concat([buf, d]); leerTramas();
  });
  s.on('close', () => { log('socket cerrado'); process.exit(0); });
  s.on('error', (e) => { log('socket ' + e.message); process.exit(1); });
}

// Teclas
const teclas = new Map();   // context -> {pagina, slot}
let vivas = { paginas: [] }, vivasMtime = 0;
const cache = new Map();    // ruta -> dataURL
function imagen(ruta) {
  if (!ruta) return null;
  const abs = path.isAbsolute(ruta) ? ruta : path.join(DIR, ruta);
  if (cache.has(abs)) return cache.get(abs);
  try {
    const u = 'data:image/png;base64,' + fs.readFileSync(abs).toString('base64');
    cache.set(abs, u); if (cache.size > 400) cache.delete(cache.keys().next().value);
    return u;
  } catch (_) { return null; }
}
const VACIA = (() => { try { return 'data:image/png;base64,' + fs.readFileSync(path.join(RAIZ, 'imgs', 'vacia@2x.png')).toString('base64'); } catch (_) { return null; } })();
function pieza(s) { return ((vivas.paginas || [])[s.pagina] || [])[s.slot - 1] || null; }
const pintado = new Map();  // context -> última imagen enviada
function pintar(ctx) {
  const s = teclas.get(ctx); if (!s) return;
  const p = pieza(s);
  const img = (p && imagen(p.img)) || VACIA;
  if (!img || pintado.get(ctx) === img) return;
  pintado.set(ctx, img);
  enviar({ event: 'setImage', context: ctx, payload: { image: img, target: 0 } });
}
function recargar(forzar) {
  let st; try { st = fs.statSync(VIVAS); } catch (_) { return; }
  if (!forzar && st.mtimeMs === vivasMtime) return;
  try { vivas = JSON.parse(fs.readFileSync(VIVAS, 'utf8')); vivasMtime = st.mtimeMs; }
  catch (_) { return; }   // a medio escribir: se reintenta en el siguiente tick
  for (const ctx of teclas.keys()) pintar(ctx);
  log('vivas ' + (vivas.cuando || '') + ': ' + (vivas.paginas || []).map((p) => p.length).join('+') + ' piezas');
}
function ajustar(ctx, s) { teclas.set(ctx, { pagina: Number(s.pagina) || 0, slot: Number(s.slot) || 0 }); pintado.delete(ctx); pintar(ctx); }
function recibir(m) {
  const ctx = m.context, s = (m.payload && m.payload.settings) || {};
  if (m.event === 'willAppear' || m.event === 'didReceiveSettings') ajustar(ctx, s);
  else if (m.event === 'willDisappear') { teclas.delete(ctx); pintado.delete(ctx); }
  else if (m.event === 'keyDown') {
    const p = teclas.has(ctx) && pieza(teclas.get(ctx));
    if (!p || !p.num || !CFG.pythonw || !DIR) { enviar({ event: 'showAlert', context: ctx }); return; }
    try {
      const h = spawn(CFG.pythonw, [path.join(DIR, 'previos.py'), '--saltar', String(Number(p.num))],
        { cwd: DIR, detached: true, stdio: 'ignore', windowsHide: true });
      h.unref(); log('saltar ' + p.num);
    } catch (e) { log('saltar fallo ' + e.message); enviar({ event: 'showAlert', context: ctx }); }
  }
}

if (require.main === module && args.port) {
  conectar();
  setInterval(() => recargar(false), 400);
  setTimeout(() => recargar(true), 300);
}
module.exports = { trama, pieza: (v, s) => { vivas = v; return pieza(s); } };
