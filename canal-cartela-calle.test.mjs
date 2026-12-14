import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const html = readFileSync(new URL('./canal.html', import.meta.url), 'utf8');
const pairedCode = html.slice(html.indexOf('function philips07Paired(){'), html.indexOf('function audienceRemoteApply(d){'));
const cartelaCode = html.slice(html.indexOf('function startCartelaCalle(){'), html.indexOf('pairingReady.then(startCartelaCalle);'));
const counts = { ok: true, persona: 12345, coche: 1, bici: 3, moto: 0 };
const success = data => ({ ok: true, json: async () => data });
const flush = () => new Promise(resolve => setImmediate(resolve));

function player({ screen = 'p7-mupi', source = { screen: 'xtore-virtual-zapatillas', mode: 'conditional' }, parent = false, search = '', instant = '2026-12-11T10:40:00Z' } = {}) {
  const box = { hidden: true }, now = { textContent: 'Ahora: nadie' };
  const date = { value: '', writes: 0, get textContent() { return this.value; }, set textContent(value) { this.value = value; this.writes++; } };
  const totals = {
    children: [], writes: 0,
    get textContent() { return this.children.map(node => node.textContent ?? node).join(''); },
    replaceChildren(fragment) { this.children = fragment.children; this.writes++; },
  };
  const aviso = { hidden: true, textContent: '' };
  const nodes = { cartelaCalleAviso: aviso, cartelaCalle: box, cartelaCalleTotales: totals, cartelaCalleAhora: now, cartelaCalleFecha: date };
  const remote = {};
  const timers = new Map(), intervals = new Map(), requests = [];
  const document = {
    hidden: false,
    addEventListener(name, fn) { this[name] = fn; },
    createElement: tagName => ({
      tagName, children: [], offsetTop: 0,
      classList: { toggle(name, active) { this[name] = active; } },
      get firstElementChild() { return this.children.find(node => node.tagName); },
      get textContent() { return this.children.map(node => node.textContent ?? node).join(''); },
      set textContent(value) { this.children = [value]; },
      append(node) { this.children.push(node); },
    }),
    createDocumentFragment: () => ({ children: [], append(node) { this.children.push(node); } }),
  };
  let id = 0;
  const context = {
    AbortController, document, AUD_REMOTE: remote, $: key => nodes[key],
    Date: { now: () => Date.parse(instant), parse: Date.parse },
    XTORE_PARENT: parent, scr: { screen },
    window: { AdmiraPlayerPairing: { source }, addEventListener(name, fn) { this[name] = fn; } },
    qs: new URLSearchParams(search),
    fetch: (url, options) => new Promise(resolve => requests.push({ url, options, resolve })),
    setTimeout: (fn, ms) => timers.set(++id, { fn, ms }) && id,
    setInterval: (fn, ms) => intervals.set(++id, { fn, ms }) && id,
    clearTimeout: key => timers.delete(key),
    clearInterval: key => intervals.delete(key),
  };
  runInNewContext(pairedCode + cartelaCode + '\nstartCartelaCalle();', context);
  return { box, totals, now, date, aviso, remote, requests, timers, intervals, document, window: context.window, setInstant: value => { instant = value; } };
}

test('cartela visible únicamente en el Philips07 emparejado, con opción para ocultarla', () => {
  assert.match(html, /id="cartelaCalle" hidden aria-hidden="true"/);
  assert.match(html, /EN LA CALLE · HOY/);
  assert.match(html, /pairingReady\.then\(startCartelaCalle\)/);
  assert.match(html, /AUD_REMOTE\.last=r;\s+try\{ AUD_REMOTE\.renderCartela\?\.\(\)/);
  for (const screen of ['p7-mupi', 'terminator-philips']) {
    assert.equal(player({ screen }).box.hidden, false);
  }
  for (const options of [
    { source: null }, { screen: 'xtore-virtual-zapatillas' }, { screen: 'virtual-otro' },
    { screen: 'otra' }, { parent: true }, { search: '?cartela=0' },
    { source: { screen: 'xtore-virtual-zapatillas', mode: 'base' } },
  ]) {
    const p = player(options);
    assert.equal(p.box.hidden, true);
    assert.equal(p.requests.length, 0);
    assert.equal(p.intervals.size, 0);
    assert.equal(p.date.writes, 0);
  }
});

test('cartela formatea cantidades y etiqueta fresca; conserva el resultado válido tras un fallo', async () => {
  const p = player();
  const tick = [...p.intervals.values()][0].fn;
  assert.equal(p.totals.textContent, '');
  assert.equal(p.now.textContent, 'Ahora: nadie');
  p.requests[0].resolve({ ok: false });
  await flush();
  assert.equal(p.totals.textContent, '');

  tick();
  p.requests[1].resolve(success(counts));
  await flush();
  assert.equal(p.totals.textContent, '12.345 personas · 1 coche · 3 bicis');

  tick();
  p.requests[2].resolve(success({ ...counts, persona: 1, coche: 4, bici: 1, moto: 2 }));
  await flush();
  const expected = '1 persona · 4 coches · 1 bici · 2 motos';
  assert.equal(p.totals.textContent, expected);
  assert.ok(p.totals.children.every(node => node.tagName === 'span'));
  assert.deepEqual(p.totals.children.map(node => node.textContent),
    ['1 persona', ' · 4 coches', ' · 1 bici', ' · 2 motos']);
  const separator = p.totals.children[3].firstElementChild;
  assert.equal(separator.textContent, ' · ');
  assert.equal(separator.classList.sinSeparador, false);
  p.totals.children[3].offsetTop = 24;
  p.window.resize();
  assert.equal(separator.classList.sinSeparador, true);
  const writes = p.totals.writes;
  tick();
  p.requests[3].resolve(success({ ...counts, persona: 1, coche: 4, bici: 1, moto: 2 }));
  await flush();
  assert.equal(p.totals.writes, writes);
  tick();
  p.requests[4].resolve({ ok: false });
  await flush();
  assert.equal(p.totals.textContent, expected);
  for (const [kind, label] of [['person', 'persona'], ['car', 'coche'], ['motorcycle', 'moto'], ['bicycle', 'bici']]) {
    p.remote.last = { kind, fresh: true };
    p.remote.renderCartela();
    assert.equal(p.now.textContent, 'Ahora: ' + label);
  }
  p.remote.last.fresh = false;
  p.remote.renderCartela();
  assert.equal(p.now.textContent, 'Ahora: nadie');
});

test('cartela sondea cada 15 s, con un solo vuelo, límite de 4 s y pausa en segundo plano', async () => {
  const p = player();
  const [interval] = p.intervals.values(), [timeout] = p.timers.values();
  assert.equal(interval.ms, 15000);
  assert.equal(timeout.ms, 4000);
  assert.equal(p.requests[0].url, '/videoanalytics/api/pasos-hoy');
  assert.equal(p.requests[0].options.credentials, 'omit');
  interval.fn();
  assert.equal(p.requests.length, 1);
  timeout.fn();
  assert.equal(p.requests[0].options.signal.aborted, true);
  p.requests[0].resolve(success(counts));
  await flush();
  assert.equal(p.totals.textContent, '');

  interval.fn();
  p.document.hidden = true;
  p.document.visibilitychange();
  assert.equal(p.intervals.size, 0);
  assert.equal(p.requests[1].options.signal.aborted, true);
  p.requests[1].resolve({ ok: false });
  await flush();
  interval.fn();
  assert.equal(p.requests.length, 2);

  p.document.hidden = false;
  p.document.visibilitychange();
  assert.equal(p.requests.length, 3);
  assert.equal([...p.intervals.values()].filter(timer => timer.ms === 15000).length, 1);
});

test('la fecha encabeza la cartela y usa la hora de Madrid en medianoche y el cambio de hora', () => {
  assert.match(html, /id="cartelaCalle"[^>]*>\s*<div id="cartelaCalleFecha"><\/div>\s*<div id="cartelaCalleTitulo">EN LA CALLE · HOY/);
  for (const [instant, expected] of [
    ['2026-12-11T10:40:00Z', '11/12/2026 · 11:40'],
    ['2026-12-11T23:00:00Z', '12/12/2026 · 00:00'],
    ['2026-10-25T00:59:59Z', '25/10/2026 · 02:59'],
    ['2026-10-25T01:00:00Z', '25/10/2026 · 02:00'],
  ]) assert.equal(player({ instant }).date.textContent, expected);
});

test('el reloj solo escribe si cambia el minuto y mantiene un único temporizador visible', () => {
  const p = player();
  const clocks = () => [...p.intervals.values()].filter(timer => timer.ms <= 5000);
  assert.equal(clocks().length, 1);
  const tick = clocks()[0].fn;
  tick();
  assert.equal(p.date.writes, 1);
  p.setInstant('2026-12-11T10:41:00Z');
  tick();
  assert.equal(p.date.textContent, '11/12/2026 · 11:41');
  assert.equal(p.date.writes, 2);
  p.document.hidden = true;
  p.document.visibilitychange();
  assert.equal(clocks().length, 0);
  p.setInstant('2026-12-11T10:42:00Z');
  tick();
  assert.equal(p.date.writes, 2);
  p.document.hidden = false;
  p.document.visibilitychange();
  p.document.visibilitychange();
  assert.equal(clocks().length, 1);
  assert.equal(p.date.textContent, '11/12/2026 · 11:42');
  assert.equal(p.date.writes, 3);
});

test('estadísticas a la derecha y separadores dentro de los recuentos indivisibles', () => {
  assert.match(html, /#cartelaCalle\{[^}]*right:1\.5vw; bottom:1\.5vw;[^}]*1\.1vw/);
  assert.match(html, /#cartelaCalleTotales span\{\s*white-space:nowrap;/);
  assert.match(html, /#cartelaCalleTotales b\.sinSeparador\{\s*visibility:hidden;/);
});

const pairedStartup = html.slice(html.indexOf('pairingReady.then(startCartelaCalle);'),
  html.indexOf('loadStores(); screenLbl();'));
const versionCode = html.slice(html.indexOf('let _releaseRef='), html.indexOf('// opt.transient:'));

function pairedPlayer({ source, clean = false } = {}) {
  const wrap = { children: [] }, intervals = [], timers = [], requests = [];
  let report, observerOptions, reloads = 0, instant = 1000, version = 'v.1';
  const context = {
    XTORE_PARENT: false, scr: { screen: 'p7-mupi' }, __adtvClean: clean,
    window: { AdmiraPlayerPairing: { source: source === undefined ? { screen: 'xtore-virtual-zapatillas', mode: 'conditional' } : source } },
    document: { createElement: () => ({}), head: { appendChild() {} } },
    $: key => key === 'wrap' ? wrap : null,
    MutationObserver: class {
      constructor(callback) { report = callback; }
      observe(target, options) { assert.equal(target, wrap); observerOptions = options; }
    },
    pairingReady: Promise.resolve(), startCartelaCalle() {},
    setTimeout: (fn, ms) => timers.push({ fn, ms }),
    setInterval: (fn, ms) => intervals.push({ fn, ms }),
    flashCli() {}, Date: { now: () => instant }, _dl: new Set(),
    _forcedTagPlayback: null, _asapItemId: null,
    location: { reload() { reloads++; } },
    fetch: async (url, options) => {
      requests.push({ url, options });
      return success({ version });
    },
  };
  runInNewContext(pairedCode + versionCode + pairedStartup, context);
  return {
    wrap, context, intervals, timers, requests,
    get observerOptions() { return observerOptions; },
    notify: records => report(records),
    get reloads() { return reloads; },
    setVersion(value) { version = value; instant++; },
    waitOutDeadline() { instant += 16 * 60000; },
  };
}

function diagnostic(wrap, textContent) {
  const declarations = new Map(), priorities = new Map();
  const style = {
    get right() { return this.getPropertyValue('right'); },
    getPropertyValue: key => declarations.get(key) || '',
    getPropertyPriority: key => priorities.get(key) || '',
    setProperty(key, value, priority) { declarations.set(key, value); priorities.set(key, priority); },
    removeProperty(key) { declarations.delete(key); priorities.delete(key); },
    set cssText(value) {
      declarations.clear();
      priorities.clear();
      for (const declaration of value.split(';')) this.setProperty(...declaration.split(':'));
    },
  };
  const node = { parentNode: wrap, tagName: 'DIV', nodeType: 1, textContent, style };
  style.cssText = 'position:fixed;bottom:10%;right:5%;background:#026b62';
  wrap.children.push(node);
  return node;
}

test('el rótulo de Philips07 queda a la izquierda al aparecer, recrearse o cambiar de estilo', async () => {
  const p = pairedPlayer();
  const used = '07 · USADA · 7 · BASE · –';
  const existing = diagnostic(p.wrap, used);
  await flush();
  assert.equal(p.observerOptions.childList, true);
  assert.equal(p.observerOptions.subtree, true);
  assert.equal(p.observerOptions.characterData, true);
  assert.equal(p.observerOptions.attributes, true);
  assert.equal(p.observerOptions.attributeFilter.join(','), 'style');
  function assertPinned(node, label) {
    assert.equal(node.style.right, '');
    assert.equal(node.style.getPropertyValue('left'), '5%');
    assert.equal(node.style.getPropertyPriority('left'), 'important');
    assert.equal(node.style.getPropertyValue('bottom'), '10%');
    assert.equal(node.style.getPropertyValue('background'), '#026b62');
    assert.equal(node.textContent, label);
    assert.equal(node.parentNode, p.wrap);
    assert.ok(p.wrap.children.includes(node));
  }
  assertPinned(existing, used);
  p.wrap.children.pop();
  existing.parentNode = null;
  const recreated = diagnostic(p.wrap, '');
  const unrelated = diagnostic(p.wrap, '07 · REINTENTO');
  p.notify([{ target: p.wrap, addedNodes: [recreated, unrelated] }]);
  assert.equal(recreated.style.right, '5%');
  const ready = '07 · LISTA · 0 · XPL · person';
  recreated.textContent = ready;
  p.notify([{ target: recreated, addedNodes: [] }]);
  assertPinned(recreated, ready);
  recreated.style.cssText = 'position:fixed;bottom:1%;right:5%;background:#026b62';
  p.notify([{ target: recreated, addedNodes: [] }]);
  assertPinned(recreated, ready);
  assert.equal(unrelated.style.right, '5%');
});

test('Philips07 emparejada sin modo limpio vigila versiones y espera a la transición sin orden activa', async () => {
  const p = pairedPlayer();
  await flush();
  assert.deepEqual(p.timers.map(timer => timer.ms), [15000]);
  assert.deepEqual(p.intervals.map(timer => timer.ms), [60000]);
  await p.timers[0].fn();
  assert.equal(p.requests[0].url, '/version.json?vw=1000');
  assert.equal(p.requests[0].options.cache, 'no-store');
  assert.equal(p.context.kioskReloadIfDue(), false);
  p.setVersion('v.2');
  await p.intervals[0].fn();
  assert.equal(p.reloads, 0);
  p.waitOutDeadline();
  for (const order of ['_forcedTagPlayback', '_asapItemId']) {
    p.context[order] = {};
    assert.equal(p.context.kioskReloadIfDue(), false);
    p.context[order] = null;
  }
  assert.equal(p.context.kioskReloadIfDue(), true);
  assert.equal(p.reloads, 1);
});

test('el modo limpio mantiene un solo sondeo y otras pantallas sin modo limpio no lo inician', async () => {
  const clean = pairedPlayer({ clean: true }), unpaired = pairedPlayer({ source: null });
  await flush();
  assert.equal(clean.intervals.length, 1);
  assert.equal(clean.timers.length, 1);
  assert.equal(unpaired.observerOptions, undefined);
  assert.equal(unpaired.intervals.length, 0);
  await unpaired.context.kioskVersionCheck();
  assert.equal(unpaired.requests.length, 0);
});

test('la cartela avisa solo cuando pasos-hoy señala una parada en horario', async () => {
  const p = player();
  const tick = [...p.intervals.values()][0].fn;
  assert.equal(p.aviso.hidden, true);
  for (const [index, [estado, aviso, ultimoLatido, label]] of [
    ['parado', 'analisis_parado', '2026-12-11T10:17:00Z', '⚠ Análisis de la cámara parado desde 11:17'],
    ['analizando', null, null, null],
    ['parado', 'analisis_parado', null, '⚠ Análisis de la cámara parado hoy'],
    ['desconocido', null, null, null],
    ['parado', null, null, null],
  ].entries()) {
    if (index) tick();
    p.requests[index].resolve(success({ ...counts, aviso, analisis: { estado, ultimoLatido } }));
    await flush();
    assert.equal(p.aviso.hidden, !label);
    if (label) assert.equal(p.aviso.textContent, label);
  }
});
