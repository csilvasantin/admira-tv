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

function player({ screen = 'p7-mupi', source = { screen: 'xtore-virtual-zapatillas', mode: 'conditional' }, parent = false, search = '' } = {}) {
  const box = { hidden: true }, totals = { textContent: '' }, now = { textContent: 'Ahora: nadie' };
  const nodes = { cartelaCalle: box, cartelaCalleTotales: totals, cartelaCalleAhora: now };
  const remote = {};
  const timers = new Map(), intervals = new Map(), requests = [];
  const document = { hidden: false, addEventListener(name, fn) { this[name] = fn; } };
  let id = 0;
  const context = {
    AbortController, document, AUD_REMOTE: remote, $: key => nodes[key],
    XTORE_PARENT: parent, scr: { screen }, window: { AdmiraPlayerPairing: { source } },
    qs: new URLSearchParams(search),
    fetch: (url, options) => new Promise(resolve => requests.push({ url, options, resolve })),
    setTimeout: (fn, ms) => timers.set(++id, { fn, ms }) && id,
    setInterval: (fn, ms) => intervals.set(++id, { fn, ms }) && id,
    clearTimeout: key => timers.delete(key),
    clearInterval: key => intervals.delete(key),
  };
  runInNewContext(pairedCode + cartelaCode + '\nstartCartelaCalle();', context);
  return { box, totals, now, remote, requests, timers, intervals, document };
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
  let writes = 0;
  Object.defineProperty(p.totals, 'textContent', { get: () => expected, set: () => { writes++; } });
  tick();
  p.requests[3].resolve(success({ ...counts, persona: 1, coche: 4, bici: 1, moto: 2 }));
  await flush();
  assert.equal(writes, 0);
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
  assert.equal(p.intervals.size, 1);
});
