// Admira Previos · plugin del Stream Deck (AdmiraNeXT01).
// Las teclas de pieza ya no llevan la imagen grabada en el perfil: este plugin la pinta en vivo a partir de
// teclas-vivas.json, que previos.py reescribe en cuanto cambia el Stock (#streamdeck) o la playlist.
// Así una pieza nueva aparece en segundos y la app de Elgato no se cierra ni se reabre.
// Sin dependencias: Node del propio Stream Deck + un cliente WebSocket mínimo (solo 127.0.0.1).
'use strict';
const { empezarControl } = require('./control-web.js');
const { crearTerminator } = require('./terminator.js');
const readline = require('node:readline');
const fs = require('fs'), path = require('path'), net = require('net'), crypto = require('crypto'), { spawn } = require('child_process');

const args = {};
for (let i = 2; i < process.argv.length - 1; i++) if (process.argv[i].startsWith('-')) args[process.argv[i].slice(1)] = process.argv[i + 1];

const RAIZ = path.resolve(__dirname, '..');
function puente() {
  try { return JSON.parse(fs.readFileSync(path.join(RAIZ, 'bridge.json'), 'utf8').replace(/^\uFEFF/, '')); } catch (_) { return {}; }   // PowerShell 5 escribe BOM
}
const CFG = puente();
const DIR = CFG.dir || '';
const VIVAS = path.join(DIR, 'teclas-vivas.json');
const LOG = path.join(RAIZ, 'plugin.log');
function log(m) { try { fs.appendFileSync(LOG, new Date().toISOString() + ' ' + m + '\n'); } catch (_) {} }

function ejecutar(exe, argumentos, progreso) {
  return new Promise((resolve, reject) => {
    const proceso = spawn(exe, argumentos, {cwd: DIR, stdio: ['ignore', 'pipe', 'ignore'],
      windowsHide: true, timeout: 45000});
    const lineas = readline.createInterface({input: proceso.stdout});
    lineas.on('line', linea => {
      if (!linea.startsWith('{')) return;
      try { progreso(JSON.parse(linea)); } catch (error) { log('terminator: ' + error.message); }
    });
    proceso.once('error', reject);
    proceso.once('close', code => code === 0 ? resolve() : reject(new Error('El controlador no terminó la orden')));
  });
}

const configuracionSala = CFG.salaTerminator;
const terminator = crearTerminator({
  actualizar: () => {
    const estado = terminator.estado();
    for (const [ctx, tecla] of teclas) {
      if (tecla.dispositivo !== xlId) continue;
      if (!estado.abierta && !overlayPintado.delete(ctx) && destinoEn(tecla.slot)?.comando !== 'liberar-todos') continue;
      pintar(ctx);
    }
  },
  liberar: (destinos, progreso) => ejecutar(CFG.pythonw, [path.join(DIR, 'previos.py'), '--liberar-estado', ...destinos], progreso),
  sala: configuracionSala?.ejecutable && path.isAbsolute(configuracionSala.ejecutable)
    ? (orden, progreso) => ejecutar(configuracionSala.ejecutable, [...(configuracionSala.argumentos || []),
      JSON.stringify(orden)], ({destino, estado}) => progreso(destino, estado))
    : null
});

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
      log('registrado · dir ' + (DIR ? 'ok' : 'FALTA bridge.json'));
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

// Carrusel de players (fila de abajo): ‹ · 6 players · ›. La página vive aquí (sin reiniciar la app);
// la selección es la de siempre, seleccion.json, que también usa previos.py --saltar.
const SELECCION = path.join(DIR, 'seleccion.json');
const PAGINA = path.join(RAIZ, 'carrusel.json');
let sel = {}, selMtime = 0, pag = 0;
try { pag = Number(JSON.parse(fs.readFileSync(PAGINA, 'utf8')).pagina) || 0; } catch (_) {}
function car() { return vivas.carrusel || { por_fila: 6, destinos: [], flechas: [] }; }
function totalPag() { return Math.max(1, Math.ceil(car().destinos.length / (car().por_fila || 6))); }
function destinoEn(slot) { const c = car(); return c.destinos[pag * (c.por_fila || 6) + slot - 1] || null; }
function marcado(d) {
  if (!d) return false;
  if (d.todos) { const v = car().destinos.filter((x) => x && !x.todos && !x.comando && x.masivo !== false).map((x) => !!sel[x.e]); return v.length > 0 && v.every(Boolean); }
  return !!sel[d.e];
}
function leerSeleccion(forzar) {
  let st; try { st = fs.statSync(SELECCION); } catch (_) { return; }
  if (!forzar && st.mtimeMs === selMtime) return;
  try { sel = JSON.parse(fs.readFileSync(SELECCION, 'utf8').replace(/^\uFEFF/, '')); selMtime = st.mtimeMs; } catch (_) { return; }
  repintarFila();
}
function repintarFila() { for (const [ctx, s] of teclas) if (s.tipo !== 'pieza') pintar(ctx); }

// Carlos 14-dic-2026 (t1325u): debajo de las letras de cada pantalla, un pantallazo de lo que emite, conservando el número.
// previo_captura.py --teclas (solo el 01) compone esas teclas en C:\ProgramData\AdmiraNeXT\previo\previos-vivos.json.
const PREVIO_DIR = process.env.ADMIRA_PREVIO_DIR || 'C:\\ProgramData\\AdmiraNeXT\\previo';
let previosVivos = null;
function leerPreviosVivos() {
  try { previosVivos = JSON.parse(fs.readFileSync(path.join(PREVIO_DIR, 'previos-vivos.json'), 'utf8').replace(/^\uFEFF/, '')); }
  catch (_) { previosVivos = null; }
}
function svgSinSenal(etiqueta, marcado) {
  const esc = String(etiqueta).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);
  const banda = marcado ? '#ffc428' : '#1c202e', tinta = marcado ? '#10131c' : '#ebeef5';
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="144" height="144"><rect width="144" height="144" fill="#ef4444"/>'
    + '<rect x="6" y="6" width="132" height="132" fill="#0c0e16"/><rect x="6" y="6" width="132" height="24" fill="' + banda + '"/>'
    + '<text x="12" y="24" font-family="Arial" font-weight="bold" font-size="20" fill="' + tinta + '">' + esc + '</text>'
    + '<text x="72" y="70" text-anchor="middle" font-family="Arial" font-weight="bold" font-size="17" fill="#ef4444">SIN</text>'
    + '<text x="72" y="92" text-anchor="middle" font-family="Arial" font-weight="bold" font-size="17" fill="#ef4444">SEÑAL</text></svg>';
  return 'data:image/svg+xml;base64,' + Buffer.from(svg).toString('base64');
}
function previoDestino(d, marcado) {
  if (!d || d.todos || d.comando || !d.e) return null;
  const v = previosVivos;
  const fresco = v && v.cuando && (Date.now() - Number(v.cuando)) < 20000;
  const e = fresco && v.pantallas ? v.pantallas[d.e] : null;
  if (!e || e.estado !== 'vivo') return svgSinSenal(d.e, marcado);
  const rel = marcado ? e.on : e.off;
  if (!rel) return svgSinSenal(d.e, marcado);
  try {
    const abs = path.join(PREVIO_DIR, rel);
    const st = fs.statSync(abs);
    if (Date.now() - st.mtimeMs > 60000) return svgSinSenal(d.e, marcado);   // nunca una imagen congelada
    return 'data:image/png;base64,' + fs.readFileSync(abs).toString('base64');
  } catch (_) { return svgSinSenal(d.e, marcado); }
}

function imagenDe(s) {
  if (s.tipo === 'flecha') {
    pag = Math.min(pag, totalPag() - 1);
    const f = car().flechas[pag]; return f ? imagen(s.dir < 0 ? f.izq : f.der) : null;
  }
  if (s.tipo === 'destino') {
    const d = destinoEn(s.slot); if (!d) return null;
    const previo = previoDestino(d, marcado(d));
    return previo || imagen(marcado(d) ? d.on : d.off);
  }
  const p = pieza(s); return p ? imagen(p.img) : null;
}

const pintado = new Map();  // context -> última imagen enviada
const overlayPintado = new Set();
let xlId;
function posicion(t) { return t.posicion?.column + ',' + t.posicion?.row; }
function imagenSala(tecla) {
  if (!tecla) return VACIA;
  const escapar = texto => texto.replace(/[&<>]/g, c => ({'&':'&amp;', '<':'&lt;', '>':'&gt;'})[c]);
  const partir = texto => {
    if (texto.length <= 14 || !texto.includes(' ')) return [texto];
    const corte = texto.lastIndexOf(' ', 14);
    return corte < 0 ? [texto] : [texto.slice(0, corte), texto.slice(corte + 1)];
  };
  const lineas = [...partir(tecla.label), ...partir(tecla.result || tecla.detail || '')].filter(Boolean);
  const textos = lineas.map((texto, i) => {
    const tam = Math.min(i === 0 ? 17 : 13, Math.floor(154 / Math.max(texto.length, 1)));
    return '<text x="72" y="' + (76 - (lineas.length - 1) * 10 + i * 20)
      + '" font-family="sans-serif" font-size="' + tam + '">' + escapar(texto) + '</text>';
  }).join('');
  return 'data:image/svg+xml;base64,' + Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="144" height="144">'
    + '<rect width="144" height="144" rx="14" fill="#17152a"/><rect x="5" y="5" width="134" height="134" rx="12" fill="none" stroke="'
    + (tecla.action ? '#b8a9ff' : '#625d7a') + '" stroke-width="3"/><g text-anchor="middle" fill="#f5f2ff">' + textos + '</g></svg>').toString('base64');
}

function pintar(ctx) {
  const s = teclas.get(ctx); if (!s || destellos.has(ctx)) return;
  const estado = terminator.estado();
  const superpuesta = estado.abierta && s.dispositivo === xlId;
  if (superpuesta) overlayPintado.add(ctx);
  const destino = s.tipo === 'destino' && destinoEn(s.slot);
  const img = (superpuesta ? imagenSala(estado.teclas[posicion(s)])
    : estado.confirmando && destino?.comando === 'liberar-todos' ? imagen(destino.confirmar) : imagenDe(s)) || VACIA;
  if (!img || pintado.get(ctx) === img) return;
  pintado.set(ctx, img);
  enviar({ event: 'setImage', context: ctx, payload: { image: img, target: 0 } });
}
function recargar(forzar) {
  let st; try { st = fs.statSync(VIVAS); } catch (_) { return; }
  if (!forzar && st.mtimeMs === vivasMtime) return;
  try { vivas = JSON.parse(fs.readFileSync(VIVAS, 'utf8')); vivasMtime = st.mtimeMs; }
  catch (_) { return; }   // a medio escribir: se reintenta en el siguiente tick
  cache.clear();   // un póster nuevo reutiliza a veces la misma ruta; sin esto la tecla se queda con el previo viejo
  for (const ctx of teclas.keys()) { pintado.delete(ctx); pintar(ctx); }
  leerSeleccion(true);
  log('vivas ' + (vivas.cuando || '') + ': ' + (vivas.paginas || []).map((p) => p.length).join('+') + ' piezas');
}
function tipoDe(accion) { const t = String(accion || '').split('.').pop(); return t === 'destino' || t === 'flecha' ? t : 'pieza'; }
function ajustar(ctx, s, accion, dispositivo, posicion) {
  teclas.set(ctx, { dispositivo, posicion, accion, ajustes: JSON.stringify(s), tipo: tipoDe(accion), pagina: Number(s.pagina) || 0, slot: Number(s.slot) || 0, dir: Number(s.dir) || 0 });
  pintado.delete(ctx); pintar(ctx);
}
function python(argsPy) {
  if (!CFG.pythonw || !DIR) return false;
  try { const h = spawn(CFG.pythonw, [path.join(DIR, 'previos.py'), ...argsPy], { cwd: DIR, detached: true, stdio: 'ignore', windowsHide: true }); h.unref(); return true; }
  catch (e) { log('python fallo ' + e.message); return false; }
}
// Respuesta al pulsar (24-nov): la tecla se marca al instante «ENVIANDO» y luego ✓ / parcial / ✗ según lo que
// previos.py confirma por stdout («ENVIADO ok/total») en cuanto las órdenes están en la cola.
const destellos = new Map();   // context -> temporizador
const ESTADOS = {};
for (const n of ['enviando', 'enviado', 'parcial', 'error']) {
  try { ESTADOS[n] = 'data:image/png;base64,' + fs.readFileSync(path.join(RAIZ, 'imgs', n + '@2x.png')).toString('base64'); } catch (_) {}
}
function destello(ctx, estado, ms, titulo) {
  if (!teclas.get(ctx) || !ESTADOS[estado]) return;
  clearTimeout(destellos.get(ctx));
  pintado.set(ctx, 'destello');
  enviar({ event: 'setImage', context: ctx, payload: { image: ESTADOS[estado], target: 0 } });
  enviar({ event: 'setTitle', context: ctx, payload: { title: titulo || '', target: 0 } });
  destellos.set(ctx, setTimeout(() => {
    destellos.delete(ctx); pintado.delete(ctx);
    enviar({ event: 'setTitle', context: ctx, payload: { title: '', target: 0 } }); pintar(ctx);
  }, ms));
}
function lanzarConRespuesta(ctx, argsPy, etiqueta) {
  if (!CFG.pythonw || !DIR) { destello(ctx, 'error', 2500); enviar({ event: 'showAlert', context: ctx }); return; }
  const t0 = Date.now(); let hecho = false;
  destello(ctx, 'enviando', 26000);
  const fin = (ok, total, motivo) => {
    if (hecho) return; hecho = true; clearTimeout(limite);
    const ms = Date.now() - t0;
    if (total > 0 && ok === total) { destello(ctx, 'enviado', 2500, ok + '/' + total); }
    else if (ok > 0) destello(ctx, 'parcial', 4000, ok + '/' + total);
    else { destello(ctx, 'error', 4000, total > 0 ? 'SIN RESPUESTA' : ''); }
    log(etiqueta + ' enviado ' + ok + '/' + total + ' en ' + ms + ' ms' + (motivo ? ' (' + motivo + ')' : ''));
  };
  const limite = setTimeout(() => fin(0, -1, 'sin respuesta en 24 s'), 24000);
  try {
    const h = spawn(CFG.pythonw, [path.join(DIR, 'previos.py'), ...argsPy], { cwd: DIR, stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true });
    let salida = '';
    h.stdout.on('data', (d) => {
      salida += d.toString('utf8');
      const m = /ENVIADO (\d+)\/(\d+)/.exec(salida);
      if (m) fin(Number(m[1]), Number(m[2]));
    });
    h.on('error', (e) => fin(0, -1, e.message));
    h.on('exit', (code) => { if (!hecho) fin(0, -1, 'salida ' + code); });
  } catch (e) { fin(0, -1, e.message); }
}
let eventos = 0;
function recibir(m) {
  const ctx = m.context, s = (m.payload && m.payload.settings) || {};
  const tecla = teclas.get(ctx);
  const origen = m.origen === 'Gemelo' ? 'Gemelo' : 'XL físico';
  if (m.event !== 'keyUp' && eventos++ < 200) log('evento ' + m.event + ' ' + String(m.action || '').split('.').pop() + ' ' + JSON.stringify(s));
  if (m.event === 'willAppear' || m.event === 'didReceiveSettings') ajustar(ctx, s, m.action, m.device || tecla?.dispositivo, m.payload?.coordinates || tecla?.posicion);
  else if (m.event === 'willDisappear') {
    teclas.delete(ctx); pintado.delete(ctx); overlayPintado.delete(ctx);
    if (tecla?.dispositivo === xlId && tecla.tipo === 'flecha') {
      terminator.navegar(false);
      terminator.cancelarConfirmacion();
    }
  }
  else if (m.event === 'keyDown' && tecla?.dispositivo === xlId && terminator.estado().abierta) {
    const accion = terminator.estado().teclas[posicion(tecla)]?.action;
    const r = accion ? terminator.pulsar(accion, origen) : {error: 'Tecla sin acción'};
    if (r.error) enviar({event: 'showAlert', context: ctx});
    return r;
  }
  else if (m.event === 'keyDown' && teclas.has(ctx) && teclas.get(ctx).tipo === 'flecha') {
    const t = teclas.get(ctx), nueva = Math.max(0, Math.min(totalPag() - 1, pag + (t.dir < 0 ? -1 : 1)));
    if (nueva === pag) { enviar({ event: 'showAlert', context: ctx }); return; }
    terminator.cancelarConfirmacion();
    pag = nueva; try { fs.writeFileSync(PAGINA, JSON.stringify({ pagina: pag })); } catch (_) {}
    repintarFila(); log('carrusel página ' + (pag + 1));
  }
  else if (m.event === 'keyDown' && teclas.has(ctx) && teclas.get(ctx).tipo === 'destino') {
    const d = destinoEn(teclas.get(ctx).slot);
    if (!d) { enviar({ event: 'showAlert', context: ctx }); return; }
    if (d.comando === 'hackeo') {
      lanzarConRespuesta(ctx, ['--hackeo'], 'hackeo visual');
      return;
    }
    if (d.comando === 'terminator') {
      if (tecla.dispositivo !== xlId) return;
      terminator.navegar(true);
      return {ok: true};
    }
    if (d.comando === 'liberar-todos') {
      const r = terminator.pulsar('liberar', origen);
      if (r.ok && tecla.dispositivo === xlId) terminator.navegar(true);
      if (r.error) enviar({event: 'showAlert', context: ctx});
      return r;
    }
    const nuevo = !marcado(d);
    if (d.todos) { for (const x of car().destinos) if (x && !x.todos && !x.comando && x.masivo !== false && nuevo) sel[x.e] = true; }   // al soltarlo, previos.py restaura la selección previa
    else sel[d.e] = nuevo;
    repintarFila();   // respuesta inmediata; seleccion.json confirma en cuanto previos.py lo escribe
    if (!python(['--destino', d.e, nuevo ? 'on' : 'off'])) enviar({ event: 'showAlert', context: ctx });
    log('destino ' + d.e + ' ' + (nuevo ? 'on' : 'off'));
  }
  else if (m.event === 'keyDown') {
    const p = teclas.has(ctx) && pieza(teclas.get(ctx));
    if (p && p.generico) {   // «Volver al player genérico»: los players marcados sueltan la pieza y vuelven a su playlist
      lanzarConRespuesta(ctx, ['--generico'], 'generico');
      return;
    }
    if (!p || !p.num) { enviar({ event: 'showAlert', context: ctx }); return; }
    log('saltar ' + p.num);
    lanzarConRespuesta(ctx, ['--saltar', String(Number(p.num))], 'saltar ' + p.num);
  }
}

if (require.main === module && args.port) {
  let dispositivos = [];
  try { dispositivos = JSON.parse(args.info).devices || []; } catch (_) {}
  const xl = dispositivos.filter(d => d.type === 2);
  if (xl.length === 1) xlId = xl[0].id;
  conectar();
  empezarControl({
    log,
    terminator,
    buscar: (columna, fila) => {
      if (!xlId) return null;
      const coincidencias = [...teclas].filter(([, t]) => t.dispositivo === xlId
        && t.posicion?.column === columna && t.posicion?.row === fila);
      if (coincidencias.length !== 1) return null;
      const [context, t] = coincidencias[0];
      const p = t.tipo === 'pieza' ? pieza(t) : null;
      const objetivo = t.tipo === 'destino' ? destinoEn(t.slot)?.e
        : t.tipo === 'flecha' ? String(pag)
        : p?.generico ? 'generico' : String(p?.num || '');
      return {accion: t.accion, ajustes: JSON.parse(t.ajustes), objetivo, pulsar: () =>
        recibir({event: 'keyDown', origen: 'Gemelo', context, action: t.accion, payload: {settings: JSON.parse(t.ajustes)}})};
    }
  });
  setInterval(() => { recargar(false); leerSeleccion(false); leerPreviosVivos(); repintarFila(); }, 400);
  setTimeout(() => recargar(true), 300);
}
module.exports = { trama, pieza: (v, s) => { vivas = v; return pieza(s); } };
