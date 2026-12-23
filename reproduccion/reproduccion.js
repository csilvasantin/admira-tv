(function (G) {
  'use strict';
  var doc = G.document;
  if (!doc) return;
  var CADA_MS = 15000, data = null, expired = false, failed = false, pending = null, controller = null, timer = null;
  var $ = function (id) { return doc.getElementById(id); };
  var en = function () { return /^en/i.test(doc.documentElement.lang); };
  var text = function (es, english) { return en() ? english : es; };
  var copy = {
    playing: ['Reproduciendo', 'Playing', 'El player confirma reproducción.', 'The player confirms playback.'],
    paused: ['En pausa', 'Paused', 'Alerta: la reproducción está pausada.', 'Alert: playback is paused.'],
    stalled: ['Reproducción atascada', 'Playback stalled', 'Alerta: el contenido ha dejado de avanzar.', 'Alert: content has stopped progressing.'],
    offline: ['Sin conexión', 'Offline', 'Alerta: no se recibe un latido reciente.', 'Alert: no recent heartbeat has been received.'],
    standby: ['En espera', 'Standby', 'La pantalla está apagada de forma intencionada.', 'The display is intentionally switched off.'],
    waiting: ['Esperando contenido', 'Waiting for content', 'El player está disponible, pero todavía no reproduce.', 'The player is available but is not playing yet.'],
    unknown: ['Sin confirmar', 'Unconfirmed', 'No hay información suficiente para confirmar la reproducción.', 'There is not enough information to confirm playback.']
  };
  function node(tag, className, value) { var el = doc.createElement(tag); if (className) el.className = className; if (value !== undefined) el.textContent = value; return el; }
  function time(at) { var date = new Date(at); return at && Number.isFinite(date.getTime()) ? date.toLocaleTimeString(en() ? 'en-GB' : 'es-ES', { hour: '2-digit', minute: '2-digit', second: '2-digit' }) : ''; }
  function render() {
    $('playbackSession').hidden = !expired;
    $('playbackSummary').replaceChildren();
    $('playbackDevices').replaceChildren();
    if (failed || !data) {
      $('playbackNotice').textContent = expired ? text('Inicia sesión para continuar.', 'Sign in to continue.') : failed ? text('No se ha podido actualizar. Se reintentará automáticamente.', 'Unable to refresh. Retrying automatically.') : text('Consultando dispositivos…', 'Checking devices…');
      return;
    }
    [[data.summary.total, text('dispositivos', 'devices')], [data.summary.playing, text('reproduciendo', 'playing')], [data.summary.alerts, text('con alerta', 'with alerts')]].forEach(function (metric) {
      var el = node('div', 'metric'); el.append(node('strong', '', metric[0]), node('span', '', metric[1])); $('playbackSummary').append(el);
    });
    data.devices.forEach(function (device) {
      var state = Object.hasOwn(copy, device.state) ? device.state : 'unknown', words = copy[state], alert = ['paused', 'stalled', 'offline'].includes(state);
      var card = node('article', 'device ' + state + (alert ? ' alert' : '')); card.setAttribute('data-device', String(device.id));
      card.append(node('h2', '', device.label && device.label[en() ? 'en' : 'es'] || text('Dispositivo', 'Device')));
      var status = node('p', 'state'); var dot = node('span', 'dot'); dot.setAttribute('aria-hidden', 'true'); status.append(dot, node('span', '', words[en() ? 1 : 0]));
      card.append(status, node('p', 'detail', words[en() ? 3 : 2]));
      var seen = time(device.lastSeen); card.append(node('p', 'seen', seen ? text('Última señal: ', 'Last signal: ') + seen : text('Sin señal registrada.', 'No recorded signal.')));
      $('playbackDevices').append(card);
    });
    $('playbackNotice').textContent = text('Actualizado ', 'Updated ') + time(data.refreshedAt) + text(' · cada 15 segundos', ' · every 15 seconds');
  }
  function refresh() {
    if (pending || expired) return pending || Promise.resolve();
    controller = new G.AbortController();
    var timeout = G.setTimeout(function () { controller.abort(); }, 12000);
    pending = G.fetch('/api/reproduccion', { method: 'GET', credentials: 'same-origin', cache: 'no-store', signal: controller.signal }).then(function (response) {
      if (response.status === 401 || response.status === 403) { expired = true; G.clearInterval(timer); throw Error('session'); }
      if (!response.ok) throw Error('read');
      return response.json();
    }).then(function (value) {
      if (!value || value.ok !== true || !Array.isArray(value.devices) || !value.summary) throw Error('read');
      data = value; failed = false;
    }).catch(function () { data = null; failed = true; }).finally(function () { G.clearTimeout(timeout); pending = null; controller = null; render(); });
    return pending;
  }
  function start() {
    refresh(); timer = G.setInterval(refresh, CADA_MS);
    $('playbackRefresh').addEventListener('click', refresh);
    doc.addEventListener('admira:languagechange', render);
    doc.addEventListener('visibilitychange', function () { if (!doc.hidden) refresh(); });
    G.addEventListener('pagehide', function () { G.clearInterval(timer); if (controller) controller.abort(); });
    G.addEventListener('pageshow', function (event) { if (event.persisted && !expired) { refresh(); timer = G.setInterval(refresh, CADA_MS); } });
  }
  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', start); else start();
})(window);
