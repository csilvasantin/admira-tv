'use strict';

const {randomUUID} = require('node:crypto');

const RELEASE = Object.freeze({
  '01': 'admiranext01-vigilante', '02': 'admiranext02-vigilante',
  '03': 'admiranext03-vigilante', '04': 'admiranext04-vigilante',
  '05': 'admiranext05-vigilante', MBP14: 'macbookpronegro14-vigilante',
  MBP16: 'macbookpro16-vigilante'
});
const VERTICAL = new Set(['01', '03', '05']);
const SCENES = Object.freeze(['Players', 'Terminator', 'Voces', 'Show PortAventuraNeXT']);
const ROOM = Object.freeze(['Philips', 'Pizarra Terminator']);
const EXIT = {label: 'Volver', action: 'volver'};
const TEXT = {
  pendiente: 'Pendiente', enviando: 'Enviando', enviado: 'Enviado',
  recibido: 'Recibido', verificado: 'Verificado', fallo: 'Error',
  sin_acuse: 'Sin acuse'
};

function crearTerminator({liberar, sala, actualizar = () => {}, ahora = Date.now}) {
  let abierta = false, operador = null, revision = randomUUID();
  let curso = null, escena = null, seleccion = [...ROOM], armado = null, ultima = null;
  let resultados = {};

  function cambiar() {
    revision = randomUUID();
    actualizar();
  }

  function estado() {
    const teclas = {
      '0,3': EXIT,
      '1,3': {label: 'Tomar mando', action: 'mando', detail: operador || 'Libre'},
      '2,3': {label: 'Liberar todos', action: 'liberar', detail: armado ? 'Confirmar' : '2 pulsaciones'},
      '3,3': {label: ROOM[0], action: 'destino:0', detail: seleccion.includes(ROOM[0]) ? 'Seleccionada' : 'Sin seleccionar'},
      '4,3': {label: 'Pizarra', action: 'destino:1', detail: seleccion.includes(ROOM[1]) ? 'Seleccionada' : 'Sin seleccionar'},
      '6,3': {label: 'Escena activa', detail: escena === null ? 'Sin verificar' : SCENES[escena]},
      '7,3': {label: 'Sala', detail: sala ? 'Configurada' : 'Sin conexión'}
    };
    SCENES.forEach((label, n) => {
      teclas[(n + 1) + ',0'] = {label, action: sala ? 'escena:' + n : undefined,
        detail: escena === n ? 'Verificada' : sala ? 'Lanzar' : 'Sin conexión'};
    });
    Object.keys(RELEASE).forEach((id, n) => {
      const vertical = VERTICAL.has(id);
      const base = resultados[id] || {estado: 'pendiente'};
      teclas[n + ',1'] = {
        label: vertical ? id + ' / ' + id + 'V' : id,
        action: base.reintentar ? 'reintentar:' + id : undefined,
        detail: TEXT[base.estado],
        result: vertical && base.estado === 'recibido' ? 'Recibido · ' + id + 'V sin verificar'
          : vertical && base.estado === 'verificado' ? 'admira.com en ' + id + 'V' : undefined
      };
    });
    ROOM.forEach((label, index) => {
      const r = resultados[label];
      teclas[index + ',2'] = {
        label, detail: TEXT[r?.estado || 'pendiente'] || 'Pendiente',
        action: r?.reintentar ? 'escena:' + r.modo + ':' + index : undefined
      };
    });
    teclas['3,2'] = {label: 'Orden', detail: curso?.etiqueta || 'Sin orden'};
    return {abierta, operador, revision, curso, escena, teclas, confirmando: Boolean(armado)};
  }

  function navegar(abrir) {
    if (abierta === abrir) return false;
    abierta = abrir;
    armado = null;
    cambiar();
    return true;
  }

  function cancelarConfirmacion() {
    if (!armado) return;
    armado = null;
    cambiar();
  }

  function tomar(origen) {
    if (curso) return {error: 'Hay una orden en curso'};
    if (operador !== origen) {
      operador = origen;
      armado = null;
      cambiar();
    }
    return {ok: true};
  }

  function iniciar(etiqueta, accion, origen, trabajo, alFallar) {
    if (curso) return {error: 'Hay una orden en curso'};
    if (ultima?.accion === accion && ahora() - ultima.cuando < 1800) return {error: 'La orden ya se ha enviado'};
    operador ||= origen;
    curso = {id: randomUUID(), etiqueta};
    ultima = {accion, cuando: ahora()};
    cambiar();
    Promise.resolve().then(trabajo).catch(alFallar).finally(() => {
      curso = null;
      cambiar();
    });
    return {ok: true};
  }

  function lanzarLiberacion(ids, accion, origen) {
    const slug = Object.fromEntries(ids.map(id => [RELEASE[id], id]));
    return iniciar(ids.length === 1 ? 'Liberar ' + ids[0] : 'Liberar todos', accion, origen, async () => {
      for (const id of ids) resultados[id] = {estado: 'enviando'};
      cambiar();
      await liberar(Object.keys(slug), ({destino, estado: recibido}) => {
        const id = slug[destino];
        if (!id) return;
        const verificado = VERTICAL.has(id) && recibido === 'verified-admira-com';
        const estados = {
          enviado: 'enviado', executed: 'recibido', failed: 'fallo', ignored: 'fallo',
          'verified-admira-com': verificado ? 'verificado' : 'recibido',
          'error de envío': 'fallo', 'sin confirmación': 'sin_acuse'
        };
        const estado = estados[recibido] || 'recibido';
        resultados[id] = {estado, reintentar: ['fallo', 'sin_acuse'].includes(estado)
          || (estado === 'recibido' && VERTICAL.has(id))};
        cambiar();
      });
      for (const id of ids) {
        if (['enviando', 'enviado'].includes(resultados[id].estado)) {
          resultados[id] = {estado: 'sin_acuse', reintentar: true};
        }
      }
    }, () => {
      for (const id of ids) {
        if (['enviando', 'enviado'].includes(resultados[id]?.estado)) {
          resultados[id] = {estado: 'sin_acuse', reintentar: true};
        }
      }
    });
  }

  function pulsar(accion, origen) {
    if (accion === 'mando') return tomar(origen);
    if (accion === 'volver') return {ok: navegar(false)};
    if (curso) return {error: 'Hay una orden en curso'};
    if (operador && operador !== origen) return {error: 'Toma el mando primero'};
    if (accion === 'liberar') {
      if (ultima?.accion === accion && ahora() - ultima.cuando < 1800) return {error: 'La orden ya se ha enviado'};
      if (armado?.origen === origen && ahora() < armado.caduca) {
        armado = null;
        return lanzarLiberacion(Object.keys(RELEASE), accion, origen);
      }
      const solicitud = {origen, caduca: ahora() + 4000};
      armado = solicitud;
      cambiar();
      setTimeout(() => {
        if (armado !== solicitud) return;
        armado = null;
        cambiar();
      }, 4000).unref();
      return {confirmar: true};
    }
    cancelarConfirmacion();
    const [tipo, id, solo] = accion.split(':');
    if (tipo === 'reintentar' && Object.hasOwn(RELEASE, id) && resultados[id]?.reintentar) {
      return lanzarLiberacion([id], accion, origen);
    }
    if (tipo === 'destino' && ROOM[Number(id)]) {
      const label = ROOM[Number(id)];
      seleccion = seleccion.includes(label) ? seleccion.filter(d => d !== label) : [...seleccion, label];
      cambiar();
      return {ok: true};
    }
    if (tipo !== 'escena' || !/^[0-3]$/.test(id)) return {error: 'Acción no disponible'};
    if (!sala) return {error: 'Controlador de sala sin configurar'};
    const modo = Number(id);
    const destinos = solo === undefined ? [...seleccion] : [ROOM[Number(solo)]];
    if (!destinos.length || !destinos.every(d => ROOM.includes(d))) return {error: 'Selecciona una pantalla'};
    return iniciar(SCENES[modo], accion, origen, async () => {
      for (const d of destinos) resultados[d] = {estado: 'enviando', modo};
      cambiar();
      const verificada = await sala({modo, destinos, id: curso.id}, (destino, estado) => {
        if (!destinos.includes(destino) || !['enviado', 'recibido', 'verificado'].includes(estado)) return;
        resultados[destino] = {estado, modo, reintentar: estado !== 'verificado'};
        cambiar();
      });
      for (const d of destinos) {
        if (['enviando', 'enviado'].includes(resultados[d].estado)) {
          resultados[d] = {estado: 'sin_acuse', modo, reintentar: true};
        }
      }
      if (verificada !== false && ROOM.every(d => resultados[d]?.modo === modo && resultados[d].estado === 'verificado')) {
        escena = modo;
      } else if (escena !== modo) {
        escena = null;
      }
    }, () => {
      for (const d of destinos) {
        if (resultados[d]?.estado !== 'verificado') {
          resultados[d] = {estado: 'fallo', modo, reintentar: true};
        }
      }
      if (escena !== modo) escena = null;
    });
  }

  return {estado, navegar, pulsar, cancelarConfirmacion};
}

module.exports = {crearTerminator};
