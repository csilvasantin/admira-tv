// AdmiraDesk · plugin del Stream Deck XL (AdmiraNeXT01). Página «AdmiraDesk» con 32 teclas de esta acción.
// No decide nada por su cuenta: cada segundo pide la cara al servidor (la MISMA que ve el gemelo de control de
// admira.store/control/admiradesk/) y pinta cada tecla con su SVG; al pulsar, manda la tecla a POST pulsar
// (la MISMA ruta que usa el gemelo) y pinta la respuesta. Átomos = bits, por construcción.
// Clave: la de la máquina (bridge.json → claveFichero, o ~/.admira_supercomputer_key). Nunca se escribe en el log.
// Sin dependencias: Node del propio Stream Deck + cliente WebSocket mínimo (solo 127.0.0.1).
'use strict';
const fs = require('fs'), path = require('path'), net = require('net'), crypto = require('crypto'), os = require('os');

const RAIZ = path.resolve(__dirname, '..');
const LOG = path.join(RAIZ, 'plugin.log');
const API_DEFECTO = 'https://www.admira.store/objeto/stream-deck/api/lanzadera/';
function log(m) { try { fs.appendFileSync(LOG, new Date().toISOString() + ' ' + m + '\n'); } catch (_) {} }
function config() {
  try { return JSON.parse(fs.readFileSync(path.join(RAIZ, 'bridge.json'), 'utf8').replace(/^\uFEFF/, '')); } catch (_) { return {}; }
}
function clave(cfg) {
  if (process.env.ADMIRADESK_CLAVE) return process.env.ADMIRADESK_CLAVE.trim();
  const f = (cfg.claveFichero || '~/.admira_supercomputer_key').replace(/^~/, os.homedir());
  try { return fs.readFileSync(f, 'utf8').trim(); } catch (_) { return ''; }
}
const svgDataUrl = (svg) => 'data:image/svg+xml;charset=utf8,' + encodeURIComponent(svg);
const posDe = (coord) => (coord && Number.isInteger(coord.column) && Number.isInteger(coord.row) ? coord.column + ',' + coord.row : null);

function crearLanzadera({ enviar, api, claveMaquina, fetcher = fetch, registro = log }) {
  const teclas = new Map();     // context -> pos
  const pintado = new Map();    // context -> svg ya enviado
  let ultimaCara = null, ocupado = false;
  const cab = () => ({ Authorization: 'Bearer ' + claveMaquina, 'Content-Type': 'application/json' });
  function pintarCara(c) {
    if (!c || !c.ok || !Array.isArray(c.teclas)) return;
    ultimaCara = c;
    const porPos = new Map(c.teclas.map((t) => [t.pos, t]));
    for (const [ctx, pos] of teclas) {
      const t = porPos.get(pos); if (!t) continue;
      if (pintado.get(ctx) === t.svg) continue;
      pintado.set(ctx, t.svg);
      enviar({ event: 'setImage', context: ctx, payload: { image: svgDataUrl(t.svg), target: 0 } });
    }
  }
  async function cara() {
    if (ocupado) return;
    try { const r = await fetcher(api + 'cara', { headers: cab(), cache: 'no-store' }); if (r.ok) pintarCara(await r.json()); else registro('cara ' + r.status); }
    catch (e) { registro('cara ' + e.message); }
  }
  async function pulsar(ctx) {
    const pos = teclas.get(ctx); if (!pos) return null;
    ocupado = true;
    try {
      const r = await fetcher(api + 'pulsar', { method: 'POST', headers: cab(), body: JSON.stringify({ tecla: pos }) });
      const j = await r.json().catch(() => null);
      if (!r.ok || !j || !j.ok) { enviar({ event: 'showAlert', context: ctx }); registro('pulsar ' + pos + ' ' + r.status); return j; }
      pintarCara(j);
      registro('pulsar ' + pos + ' ' + (j.respuesta && j.respuesta.resultado) + ' ordenes ' + (j.ordenes || []).length);
      return j;
    } catch (e) { enviar({ event: 'showAlert', context: ctx }); registro('pulsar ' + e.message); return null; }
    finally { ocupado = false; }
  }
  function recibir(m) {
    const ctx = m.context;
    if (m.event === 'willAppear') {
      const pos = posDe(m.payload && m.payload.coordinates);
      if (pos) { teclas.set(ctx, pos); pintado.delete(ctx); if (ultimaCara) pintarCara(ultimaCara); }
    } else if (m.event === 'willDisappear') { teclas.delete(ctx); pintado.delete(ctx); }
    else if (m.event === 'keyDown') return pulsar(ctx);
    return null;
  }
  return { recibir, cara, pulsar, teclas, pintado, get ultimaCara() { return ultimaCara; } };
}

// ── WebSocket mínimo con la app de Stream Deck ──────────────────────────────────────────────
function arrancar() {
  const args = {};
  for (let i = 2; i < process.argv.length - 1; i++) if (process.argv[i].startsWith('-')) args[process.argv[i].slice(1)] = process.argv[i + 1];
  const cfg = config();
  const api = process.env.ADMIRADESK_API || cfg.api || API_DEFECTO;
  const claveMaquina = clave(cfg);
  let sock = null, buf = Buffer.alloc(0);
  const trama = (op, data) => {
    const mask = crypto.randomBytes(4); let head;
    if (data.length < 126) head = Buffer.from([0x80 | op, 0x80 | data.length]);
    else if (data.length < 65536) { head = Buffer.alloc(4); head[0] = 0x80 | op; head[1] = 0x80 | 126; head.writeUInt16BE(data.length, 2); }
    else { head = Buffer.alloc(10); head[0] = 0x80 | op; head[1] = 0x80 | 127; head.writeBigUInt64BE(BigInt(data.length), 2); }
    const out = Buffer.from(data); for (let i = 0; i < out.length; i++) out[i] ^= mask[i & 3];
    return Buffer.concat([head, mask, out]);
  };
  const enviar = (obj) => { if (sock) sock.write(trama(0x1, Buffer.from(JSON.stringify(obj)))); };
  const lz = crearLanzadera({ enviar, api, claveMaquina });
  const leerTramas = () => {
    while (buf.length >= 2) {
      const op = buf[0] & 0x0f; let len = buf[1] & 0x7f, off = 2;
      if (len === 126) { if (buf.length < 4) return; len = buf.readUInt16BE(2); off = 4; }
      else if (len === 127) { if (buf.length < 10) return; len = Number(buf.readBigUInt64BE(2)); off = 10; }
      if (buf.length < off + len) return;
      const payload = buf.subarray(off, off + len); buf = buf.subarray(off + len);
      if (op === 0x1) { try { lz.recibir(JSON.parse(payload.toString('utf8'))); } catch (e) { log('evento ' + e.message); } }
      else if (op === 0x9) sock.write(trama(0xa, payload));
      else if (op === 0x8) sock.end();
    }
  };
  const s = net.connect(Number(args.port), '127.0.0.1');
  const k = crypto.randomBytes(16).toString('base64'); let abierto = false;
  s.on('connect', () => s.write('GET / HTTP/1.1\r\nHost: 127.0.0.1:' + args.port + '\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n' +
    'Sec-WebSocket-Key: ' + k + '\r\nSec-WebSocket-Version: 13\r\n\r\n'));
  s.on('data', (d) => {
    if (!abierto) {
      const t = d.toString('latin1'), fin = t.indexOf('\r\n\r\n'); if (fin < 0) return;
      abierto = true; sock = s; buf = Buffer.from(d.subarray(fin + 4));
      enviar({ event: args.registerEvent, uuid: args.pluginUUID });
      log('registrado · api ' + api + ' · clave ' + (claveMaquina ? 'ok' : 'FALTA'));
      leerTramas(); return;
    }
    buf = Buffer.concat([buf, d]); leerTramas();
  });
  s.on('close', () => { log('socket cerrado'); process.exit(0); });
  s.on('error', (e) => { log('socket ' + e.message); process.exit(1); });
  setInterval(() => lz.cara(), Number(process.env.ADMIRADESK_CADA_MS || 1000));
}

if (require.main === module) arrancar();
module.exports = { crearLanzadera, svgDataUrl, posDe, API_DEFECTO };
