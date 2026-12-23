import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFile } from 'node:fs/promises';

const read = path => readFile(new URL(path, import.meta.url), 'utf8');
const html = await read('./envivo/index.html');
const js = await read('./envivo/envivo.js');
const current = { id: 'song-a', title: 'Starbucks · Soft Morning', cover: 'https://stock.admira.store/stock/a/poster.jpg?v=1', seconds: 193, startedAt: Date.now() - 4000 };
const next = { id: 'song-b', title: 'Starbucks · Flagship Tarde', cover: 'https://api.admira.store/stock/asset/b?v=2', seconds: 401 };
const live = () => ({ ok: true, xpacio: 'Starbucks', estado: 'live', trackCount: 2, current, next, upcoming: [current, next], refreshedAt: Date.now() });
const response = (body, status = 200) => ({ status, ok: status >= 200 && status < 300, json: async () => body });

// A small DOM double exercises rendered behavior without a browser dependency.
// Calls, pending requests and timers are controlled by each test, with no network.
function view(replies = [response(live())]) {
  const elements = new Map(), documentListeners = new Map(), windowListeners = new Map();
  const intervals = new Map(), timeouts = new Map(), calls = [];
  let sequence = 0;
  function element() {
    const attributes = new Map(), listeners = new Map(), classes = new Set();
    const node = {
      textContent: '', hidden: false, alt: '', children: [], className: '',
      getAttribute: name => attributes.get(name) ?? null,
      setAttribute: (name, value) => attributes.set(name, String(value)),
      removeAttribute: name => attributes.delete(name),
      append: (...children) => node.children.push(...children),
      replaceChildren: (...children) => { node.children = children; },
      addEventListener: (name, fn) => listeners.set(name, fn),
      dispatch: name => listeners.get(name)?.(),
      classList: {
        remove: name => classes.delete(name),
        contains: name => classes.has(name),
        toggle: (name, force) => force ? classes.add(name) : classes.delete(name),
      },
    };
    Object.defineProperty(node, 'src', { get: () => attributes.get('src') || '', set: value => attributes.set('src', String(value)) });
    return node;
  }
  const get = id => { if (!elements.has(id)) elements.set(id, element()); return elements.get(id); };
  const document = {
    documentElement: { lang: 'es' }, readyState: 'complete', hidden: false,
    getElementById: get, createElement: element,
    addEventListener: (name, fn) => documentListeners.set(name, fn),
  };
  const window = {
    document, AbortController,
    addEventListener: (name, fn) => windowListeners.set(name, fn),
    setInterval: (fn, ms) => { const id = ++sequence; intervals.set(id, { fn, ms }); return id; },
    clearInterval: id => intervals.delete(id),
    setTimeout: (fn, ms) => { const id = ++sequence; timeouts.set(id, { fn, ms }); return id; },
    clearTimeout: id => timeouts.delete(id),
    fetch: (url, options) => {
      calls.push({ url, options });
      const reply = replies.shift();
      if (reply instanceof Error) return Promise.reject(reply);
      if (typeof reply === 'function') return reply();
      return Promise.resolve(reply || response(live()));
    },
  };
  vm.runInNewContext(js, { window, URL, Number, Date, Promise, Error });
  const flush = () => new Promise(resolve => setImmediate(resolve));
  return {
    window, document, get, calls, intervals, timeouts, flush,
    refresh: async () => { get('envivoRefrescar').dispatch('click'); await flush(); },
    tick: async () => { for (const { fn } of [...intervals.values()]) fn(); await flush(); },
    language: lang => { document.documentElement.lang = lang; documentListeners.get('admira:languagechange')?.(); },
    visible: async () => { document.hidden = false; documentListeners.get('visibilitychange')?.(); await flush(); },
    event: (name, detail) => windowListeners.get(name)?.(detail),
  };
}

test('la página ofrece ES/EN, sesión privada y una única lectura del servidor', async () => {
  assert.match(html, /data-es="Playlist en vivo"/);
  assert.match(html, /data-en="Live playlist"/);
  assert.match(html, /id="ykLangToggle"/);
  assert.match(html, /data-es="Acceso privado · Solo lectura"/);
  const page = view();
  await page.flush();
  assert.equal(page.calls.length, 1);
  assert.equal(page.calls[0].url, '/api/envivo');
  assert.deepEqual({ method: page.calls[0].options.method, credentials: page.calls[0].options.credentials, cache: page.calls[0].options.cache }, { method: 'GET', credentials: 'same-origin', cache: 'no-store' });
  assert.deepEqual([...page.intervals.values()].map(timer => timer.ms), [15000]);
});

test('la pista confirmada, sus portadas y el orden se muestran sin interpretar el título como HTML', async () => {
  const data = live();
  data.current = { ...current, title: '<img src=x onerror=alert(1)> · Soft Morning' };
  data.upcoming = [data.current, next];
  const page = view([response(data)]);
  await page.flush();
  assert.equal(page.get('ahoraTitulo').textContent, data.current.title);
  assert.equal(page.get('siguienteTitulo').textContent, next.title);
  assert.equal(page.get('ahoraPortada').src, current.cover);
  assert.equal(page.get('siguientePortada').src, next.cover);
  assert.equal(page.get('ahoraPortada').hidden, false);
  assert.equal(page.get('ahoraSinPortada').hidden, true);
  assert.equal(page.get('emisionPunto').classList.contains('on'), true);
  assert.equal(page.get('cola').children.length, 2);
  assert.equal(page.get('cola').children[0].children[0].textContent, data.current.title + ' · Ahora');
  assert.match(page.get('ahoraMeta').textContent, /3:13/);
});

test('sin señal actual se conserva la cola real y no se presenta la primera pieza como en emisión', async () => {
  const page = view([response({ ...live(), estado: 'offline', current: null, next: current })]);
  await page.flush();
  assert.equal(page.get('ahoraTitulo').textContent, 'Esperando emisión');
  assert.equal(page.get('ahoraPortada').getAttribute('src'), null);
  assert.equal(page.get('ahoraPortada').hidden, true);
  assert.equal(page.get('emisionPunto').classList.contains('on'), false);
  assert.equal(page.get('siguienteTitulo').textContent, current.title);
  assert.match(page.get('siguienteNota').textContent, /emisión por confirmar/);
  assert.equal(page.get('cola').children.length, 2);
});

test('un fallo después de una lectura válida borra imágenes y datos antiguos y reintenta a los 15 segundos', async () => {
  const page = view([response(live()), new Error('network unavailable'), response(live())]);
  await page.flush();
  assert.equal(page.get('ahoraPortada').src, current.cover);
  await page.tick();
  assert.equal(page.get('ahoraTitulo').textContent, 'No se ha podido actualizar.');
  assert.equal(page.get('ahoraPortada').getAttribute('src'), null);
  assert.equal(page.get('siguientePortada').getAttribute('src'), null);
  assert.equal(page.get('ahoraMeta').textContent, '');
  assert.equal(page.get('siguienteTitulo').textContent, '—');
  assert.equal(page.get('cola').children.length, 0);
  assert.equal(page.get('emisionPunto').classList.contains('on'), false);
  assert.match(page.get('envivoEstado').textContent, /15 segundos/);
  assert.equal(page.intervals.size, 1);
  await page.tick();
  assert.equal(page.get('ahoraTitulo').textContent, current.title);
  assert.equal(page.get('ahoraPortada').src, current.cover);
  assert.equal(page.calls.length, 3);
});

test('401 o 403 elimina los datos y detiene el sondeo incluso al volver a la pestaña o pulsar actualizar', async () => {
  for (const status of [401, 403]) {
    const page = view([response(live()), response({ ok: false }, status)]);
    await page.flush();
    await page.tick();
    assert.equal(page.get('ahoraTitulo').textContent, 'Inicia sesión para continuar.');
    assert.equal(page.get('sesionAviso').hidden, false);
    assert.equal(page.get('ahoraPortada').getAttribute('src'), null);
    assert.equal(page.get('siguientePortada').getAttribute('src'), null);
    assert.equal(page.get('cola').children.length, 0);
    assert.equal(page.intervals.size, 0);
    const count = page.calls.length;
    await page.refresh();
    await page.visible();
    page.event('pageshow', { persisted: true });
    await page.flush();
    assert.equal(page.calls.length, count);
    assert.equal(page.intervals.size, 0);
  }
});

test('cambiar de idioma conserva la lectura actual y traduce sus estados sin nueva petición', async () => {
  const page = view();
  await page.flush();
  const count = page.calls.length;
  // The shared language script translates data-es/data-en placeholders first.
  page.get('ahoraTitulo').textContent = 'Loading…';
  page.get('emisionEstado').textContent = 'Checking playback…';
  page.language('en');
  assert.equal(page.get('ahoraTitulo').textContent, current.title);
  assert.equal(page.get('siguienteTitulo').textContent, next.title);
  assert.equal(page.get('ahoraPortada').src, current.cover);
  assert.equal(page.get('emisionEstado').textContent, 'On air');
  assert.match(page.get('siguienteNota').textContent, /Next in the queue/);
  assert.equal(page.get('cola').children[0].children[0].textContent, current.title + ' · Now');
  assert.match(page.get('envivoEstado').textContent, /auto refresh every 15 s/);
  assert.equal(page.calls.length, count);
  page.language('es');
  assert.equal(page.get('emisionEstado').textContent, 'En emisión');
  assert.equal(page.get('ahoraTitulo').textContent, current.title);
});

test('una petición pendiente no se duplica y se cancela al salir de la página', async () => {
  let finish;
  const page = view([() => new Promise(resolve => { finish = resolve; })]);
  assert.equal(page.calls.length, 1);
  await page.tick();
  await page.refresh();
  assert.equal(page.calls.length, 1);
  const signal = page.calls[0].options.signal;
  page.event('pagehide');
  assert.equal(signal.aborted, true);
  assert.equal(page.intervals.size, 0);
  finish(response(live()));
  await page.flush();
  assert.equal(page.timeouts.size, 0);
});

test('las portadas bloquean hosts ajenos, credenciales y protocolos inseguros', () => {
  const page = view();
  const api = page.window.AdmiraEnvivo;
  for (const value of ['javascript:alert(1)', 'http://stock.admira.store/stock/a.jpg', 'https://evil.example/a.jpg', 'https://user:secret@stock.admira.store/stock/a.jpg', 'https://stock.admira.store:8443/stock/a.jpg']) assert.equal(api.portadaSegura(value), '');
  assert.equal(api.portadaSegura(current.cover), current.cover);
});
