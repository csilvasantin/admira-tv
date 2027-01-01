import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { guardaPanel } from './functions/_panel-gate.js';
import { onRequestGet } from './functions/api/pong-twin.js';

const env = { ACCESS: { get: async () => JSON.stringify({ email: 'test', expiresAt: Date.now() + 60000 }) } };
const req = (path, session = false, method = 'GET') => new Request('https://admira.tv' + path, { method, headers: session ? { cookie: '__Host-atv_session=tok' } : {} });

test('los gemelos verticales, su canal y su demo exigen la misma sesión', async () => {
  const paths = ['/gemelo-vertical', '/gemelo-vertical/', '/gemelo-vertical/index.html',
    '/gemelo-vertical/?screen=virtual-admiranext01-vertical&etiqueta=palacioPrensa',
    '/canal.html?embed=mupi&screen=virtual-admiranext01-vertical',
    '/canal?embed=mupi&screen=virtual-admiranext05-vertical',
    '/canal/?screen=VIRTUAL-ADMIRANEXT05-VERTICAL',
    '/canal?screen=admiranext01-b&screen=virtual-admiranext01-vertical',
    '/demo/gemelos-verticales/'];
  for (const p of paths) {
    const r = await guardaPanel(req(p), {});
    assert.equal(r && r.status, 401, p);
    assert.match(r.headers.get('Cache-Control'), /no-store/);
    assert.equal((await guardaPanel(req(p, false, 'HEAD'), {})).status, 401, p);
    assert.equal(await guardaPanel(req(p, true), env), null, p);
  }
  const expired = { ACCESS: { get: async () => JSON.stringify({ email: 'test', expiresAt: 1 }) } };
  assert.equal((await guardaPanel(req('/gemelo-vertical/', true), expired)).status, 401);
});

test('las pantallas reales y los demás players siguen emitiendo sin sesión', async () => {
  const paths = ['/canal', '/canal.html', '/totem', '/emergencia/', '/version.json', '/sw.js',
    '/canal?screen=xtore-virtual-zapatillas', '/canal?screen=virtual-portada-admira-tv&playerType=virtual'];
  for (const s of ['admiranext01-b', 'admiranext05-b', 'admiranext02-b', 'admiranext03-b', 'admiranext04-b', 'p7-mupi', 'terminator-philips']) {
    paths.push('/canal.html?embed=mupi&screen=' + s, '/canal?embed=mupi&screen=' + s);
  }
  for (const p of paths) {
    const noStorage = { ACCESS: { get: async () => { throw new Error('el player no debe consultar sesiones'); } } };
    assert.equal(await guardaPanel(req(p), noStorage), null, p);
  }
});

test('la lectura privada de órdenes exige sesión y no habilita CORS', async () => {
  assert.equal((await onRequestGet({ request: req('/api/pong-twin?ids=admiranext01-b'), env: {} })).status, 401);
  assert.equal((await onRequestGet({ request: req('/api/pong-twin?ids=p7-mupi', true), env })).status, 400);
  const original = globalThis.fetch;
  globalThis.fetch = async () => Response.json({ commands: [{ cid: 1, cmd: 'fondonorte' }, { cid: 2, cmd: 'tag-private' }] });
  try {
    const r = await onRequestGet({ request: req('/api/pong-twin?ids=admiranext01-b', true), env });
    assert.equal(r.status, 200);
    assert.equal(r.headers.get('Access-Control-Allow-Origin'), null);
    assert.deepEqual((await r.json()).queues[0].commands.map(c => c.cmd), ['fondonorte']);
  } finally { globalThis.fetch = original; }
});

test('el espejo autenticado solo se usa en los gemelos', async () => {
  const src = fs.readFileSync(new URL('./assets/pong-fondos.js', import.meta.url), 'utf8');
  const from = src.indexOf('    function startTwinMirror() {');
  const to = src.indexOf('    // Philips 07: recibe su propia orden', from);
  assert.ok(from > 0 && to > from);
  const pong = (await import('node:module')).createRequire(import.meta.url)('./assets/pong-fondos.js');
  async function run(screen, response) {
    const calls = [], actions = [];
    let tick;
    const ctx = {
      screen, mirrorSourceFor: pong.mirrorSourceFor, parseCommand: pong.parseCommand,
      mirrorSince: 0, mirrorInitialized: false, mirrorFence: 0, scheduleRunner: null, mirrorTimer: null,
      fetch: async (url, init) => { calls.push({ url, init }); return response(); },
      setInterval: (fn) => { tick = fn; return 1; },
      start: (side) => actions.push('start:' + side), stop: () => actions.push('stop'),
    };
    vm.createContext(ctx);
    vm.runInContext(src.slice(from, to) + '\nstartTwinMirror();', ctx);
    await new Promise(r => setImmediate(r));
    return { calls, actions, tick: async () => { if (tick) tick(); await new Promise(r => setImmediate(r)); } };
  }
  for (const s of ['admiranext01-b', 'admiranext05-b', 'p7-mupi', 'terminator-philips']) {
    const t = await run(s, () => Response.json({}));
    assert.equal(t.calls.length, 0, s);
  }
  let commands = [{ cid: 10, ts: 10, cmd: 'fondonorte', screen: '' }];
  const t = await run('virtual-admiranext01-vertical', () => Response.json({ ok: true, queues: [{ id: 'admiranext01-b', commands }] }));
  assert.match(t.calls[0].url, /^\/api\/pong-twin\?ids=admiranext01-b/);
  assert.equal(t.calls[0].init.credentials, 'same-origin');
  commands = [...commands, { cid: 11, ts: 11, cmd: 'fondos-off', screen: '' }];
  await t.tick();
  assert.deepEqual(t.actions, ['start:norte', 'stop']);
  const denied = await run('virtual-admiranext05-vertical', () => Response.json({ ok: false }, { status: 401 }));
  assert.deepEqual(denied.actions, []);
});

test('los gemelos no están en el sitemap', () => {
  const sitemap = fs.readFileSync(new URL('./sitemap.xml', import.meta.url), 'utf8');
  assert.doesNotMatch(sitemap, /gemelo-vertical|gemelos-verticales|virtual-admiranext0[15]-vertical/);
});
