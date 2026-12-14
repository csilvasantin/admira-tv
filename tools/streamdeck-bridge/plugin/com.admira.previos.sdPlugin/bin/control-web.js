'use strict';

const fs = require('node:fs');
const {createHash} = require('node:crypto');
const http = require('node:http');
const path = require('node:path');
const {isDeepStrictEqual} = require('node:util');

const HOST = '127.0.0.1:18742';
const PORT = 18742;
const DIR = path.join(process.env.LOCALAPPDATA || '', 'AdmiraStreamDeck');
const HEADERS = {
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
  'Cross-Origin-Resource-Policy': 'same-origin',
  'Content-Security-Policy': "default-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self'; frame-ancestors 'none'; form-action 'none'; base-uri 'none'"
};

function leerEstado(dir) {
  try {
    const estado = JSON.parse(fs.readFileSync(path.join(dir, 'web-state.json'), 'utf8'));
    return Date.now() - estado.actualizado < 12000 && estado.disponible ? estado : null;
  } catch {
    return null;
  }
}

function coincide(esperada, tecla) {
  return esperada && tecla && esperada.accion === tecla.accion
    && esperada.objetivo === tecla.objetivo && isDeepStrictEqual(esperada.ajustes, tecla.ajustes);
}

function crearServidor({buscar, terminator, dir = DIR, log = () => {}}) {
  return http.createServer(async (req, res) => {
    const responder = (code, type, body) => {
      res.writeHead(code, {...HEADERS, 'Content-Type': type});
      res.end(body);
    };
    const json = (code, body) => responder(code, 'application/json; charset=utf-8', JSON.stringify(body));
    if (req.headers.host !== HOST) return json(403, {error: 'Host de control incorrecto'});
    try {
      const ruta = new URL(req.url, 'http://' + HOST).pathname;
      if (req.method === 'GET' && (ruta === '/' || ruta === '/control-web-client.js')) {
        const html = ruta === '/';
        return responder(200, html ? 'text/html; charset=utf-8' : 'text/javascript; charset=utf-8',
          fs.readFileSync(path.join(__dirname, html ? 'control-web.html' : 'control-web-client.js')));
      }
      const estado = leerEstado(dir);
      if (req.method === 'GET' && ruta === '/estado') {
        if (!estado) return json(503, {error: 'Esperando al Stream Deck XL'});
        const sala = terminator?.estado();
        const habilitadas = Object.entries(estado.controles || {}).filter(([pos, esperada]) => {
          const [col, fila] = pos.split(',').map(Number);
          return !estado.reposo && !sala?.abierta && coincide(esperada, buscar(col, fila));
        }).map(([pos]) => pos);
        return json(200, {revision: estado.revision, reposo: estado.reposo, pagina: estado.pageName,
          teclas: estado.keys, habilitadas, terminator: sala});
      }
      if (req.method === 'GET' && ruta === '/cara.png') {
        if (!estado) return json(503, {error: 'Esperando al Stream Deck XL'});
        const version = new URL(req.url, 'http://' + HOST).searchParams.get('v');
        const png = fs.readFileSync(path.join(dir, 'web-face.png'));
        if (version && (version !== estado.revision || createHash('sha256').update(png).digest('hex') !== estado.faceHash)) {
          return json(409, {error: 'La cara cambió durante la actualización'});
        }
        return responder(200, 'image/png', png);
      }
      if (req.method !== 'POST' || !['/pulsar', '/terminator'].includes(ruta)) return json(404, {error: 'Ruta desconocida'});
      if (req.headers.origin !== 'http://' + HOST || req.headers['content-type'] !== 'application/json') {
        return json(403, {error: 'Origen de control incorrecto'});
      }
      const trozos = [];
      let bytes = 0;
      for await (const trozo of req) {
        bytes += trozo.length;
        if (bytes <= 512) trozos.push(trozo);
      }
      if (bytes > 512) return json(413, {error: 'Solicitud demasiado grande'});
      const {revision, revisionMando, pos} = JSON.parse(Buffer.concat(trozos));
      if (typeof pos !== 'string' || !/^[0-7],[0-3]$/.test(pos)) return json(400, {error: 'Posición incorrecta'});
      const actual = leerEstado(dir);
      if (!actual || actual.reposo) return json(409, {error: 'El Stream Deck está en reposo o desconectado'});
      const sala = terminator?.estado();
      if (ruta === '/terminator') {
        if (!sala?.abierta || revision !== sala.revision) return json(409, {error: 'El mando ha cambiado. Revisa la tecla.'});
        const accion = sala.teclas[pos]?.action;
        if (!accion) return json(409, {error: 'Esa tecla no tiene una acción disponible'});
        const feedback = terminator.pulsar(accion, 'Gemelo');
        return json(feedback.error ? 409 : 202, {...feedback, terminator: terminator.estado()});
      }
      if (sala?.abierta) return json(409, {error: 'La página Terminator está abierta'});
      if (revision !== actual.revision) return json(409, {error: 'La cara ha cambiado. Comprueba la tecla y vuelve a pulsar.'});
      const [col, fila] = pos.split(',').map(Number);
      const tecla = buscar(col, fila);
      if (!coincide(actual.controles?.[pos], tecla)) {
        return json(409, {error: 'La tecla exacta ya no está disponible'});
      }
      if (sala && tecla.objetivo === 'Liberar todos' && sala.revision !== revisionMando) {
        return json(409, {error: 'La confirmación ha cambiado. Revisa la tecla.'});
      }
      const feedback = tecla.pulsar();
      log('pulsación web ' + pos + ' · ' + tecla.accion);
      return json(feedback?.error ? 409 : 202, {ok: !feedback?.error, confirmar: !!feedback?.confirmar,
        error: feedback?.error, terminator: terminator?.estado()});
    } catch (error) {
      if (error instanceof SyntaxError) return json(400, {error: 'Solicitud incorrecta'});
      log('control web ' + error.message);
      return json(500, {error: 'Error de control local'});
    }
  });
}

function empezarControl(options) {
  const server = crearServidor(options);
  server.on('error', error => options.log('control web ' + error.message));
  server.listen(PORT, '127.0.0.1', () => options.log('control web http://' + HOST + '/'));
  return server;
}

module.exports = {crearServidor};
module.exports.empezarControl = empezarControl;
