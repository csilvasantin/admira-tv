import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { onRequestGet, onRequest } from './functions/api/envivo.js';
import { onRequest as page } from './functions/envivo/_middleware.js';
import { projectEnvivo, safeCover, SIGNAL_MAX_AGE_MS, readEnvironment } from './functions/api/_envivo.js';
import { d1Memoria } from './functions/api/_programacion/_d1-memoria.mjs';
import { guardarPlaylist } from './functions/api/_programacion/almacen.js';

const NOW = Date.UTC(2026, 11, 23, 12);
const TOKEN = 'envivo-test-session';
const READER = 'reader@example.test';
const manual = id => ({ id: 'stock-' + id, stockId: id, title: 'Track ' + id, asset: 'https://stock.admira.store/stock/' + id + '/asset.mp3', assetType: 'audio', seconds: 90 });
const READ = { ok: true, playlist: { rev: 8 }, effectiveItems: [manual('a'), manual('b'), manual('c')] };
const STOCK = [{ id: 'a', poster: 'https://stock.admira.store/stock/a/poster.jpg?v=2' }, { id: 'b', cover: 'https://api.admira.store/stock/asset/b?v=22' }];
const nowSignal = (id = 'stock-a', extra = {}) => ({ ok: true, lastSeen: NOW - 1000, health: { status: 'playing' }, item: { id, startedAt: NOW - 20_000, ts: NOW - 1000, playback: { state: 'playing', observedAt: NOW - 1000, progressAt: NOW - 1000, positionSeconds: 20 }, ...extra } });
function accessStore({ denied = false, expired = false } = {}) {
  const entries = {
    ['admira-tv:auth:session:' + TOKEN]: JSON.stringify({ email: READER, expiresAt: expired ? Date.now() - 1 : Date.now() + 3600_000 }),
    'admira-tv:users:v3': JSON.stringify({ v: 3, users: [{ email: READER, status: 'active', roles: denied ? {} : { 'digitalsignage-player': 'viewer' } }], projects: [{ id: 'digitalsignage-player' }] }),
  };
  return { get: async key => entries[key] || null, put: () => { throw Error('unexpected KV write'); }, delete: () => { throw Error('unexpected KV delete'); } };
}
const request = (path = '/api/envivo', cookie = true, method = 'GET') => new Request('https://admira.tv' + path, { method, headers: cookie ? { Cookie: '__Host-atv_session=' + TOKEN } : {} });
const parsed = async response => ({ status: response.status, headers: response.headers, body: await response.json() });
const failingDB = { prepare: () => { throw Error('must not read D1'); } };
const never = () => { throw Error('must not reach external source'); };
const guards = { bindingForScope: never, automaticItems: never, fetcher: never, loadStock: never };

test('unauthenticated or expired sessions receive 401 before D1 or upstream reads', async () => {
  for (const [env, cookie] of [[{}, false], [{ ACCESS: accessStore({ expired: true }) }, true]]) {
    const result = await parsed(await onRequestGet({ request: request('/api/envivo', cookie), env: { ...env, PROGRAMACION_DB: failingDB } }, guards));
    assert.equal(result.status, 401);
    assert.deepEqual(result.body, { ok: false, error: 'unauthorized' });
    assert.match(result.headers.get('Cache-Control'), /private.*no-store/);
    assert.equal(result.headers.get('Vary'), 'Cookie');
  }
});

test('a valid cookie without the exact project permission receives 403 without source reads', async () => {
  const result = await parsed(await onRequestGet({ request: request(), env: { ACCESS: accessStore({ denied: true }), PROGRAMACION_DB: failingDB } }, guards));
  assert.deepEqual([result.status, result.body.error], [403, 'forbidden']);
});

test('destination parameters cannot select another tenant and non-GET methods are rejected', async () => {
  const result = await parsed(await onRequestGet({ request: request('/api/envivo?screen=other'), env: { ACCESS: accessStore(), PROGRAMACION_DB: failingDB } }, guards));
  assert.deepEqual([result.status, result.body.error], [400, 'unsupported_parameters']);
  const method = onRequest();
  assert.equal(method.status, 405);
  assert.equal(method.headers.get('Allow'), 'GET');
});

test('a missing or preparing binding stays unavailable instead of using a legacy queue', async () => {
  for (const [binding, error] of [[null, 'playlist_not_connected'], [{ state: 'preparing' }, 'playlist_initializing']]) {
    const result = await parsed(await onRequestGet({ request: request(), env: { ACCESS: accessStore(), PROGRAMACION_DB: {} } }, { ...guards, bindingForScope: async (db, scope) => { assert.deepEqual(scope, { projectId: 'starbucks', venueId: 'alsea-sbux-021', channelId: 'music' }); return binding; } }));
    assert.deepEqual([result.status, result.body.error], [409, error]);
  }
});

test('the projection only exposes an authoritative track and next, without actor, IP, media or raw telemetry', () => {
  const signal = { ...nowSignal('a'), ip: '10.99.88.77', device: { email: 'private@example.test' } };
  signal.item.title = 'untrusted title';
  signal.item.url = 'https://secret.example.test/asset?token=private';
  const result = projectEnvivo(READ, signal, STOCK, NOW);
  assert.equal(result.estado, 'live');
  assert.deepEqual(result.current, { id: 'stock-a', title: 'Track a', cover: STOCK[0].poster, seconds: 90, startedAt: NOW - 20_000 });
  assert.equal(result.next.id, 'stock-b');
  assert.equal(result.revision, 8);
  assert.equal(result.trackCount, 3);
  assert.doesNotMatch(JSON.stringify(result), /private@|10\.99|secret\.example|untrusted|source_screen|updatedBy|actor|device/);
});

test('fresh heartbeats keep a long track current; stale, future or unknown signals do not invent one', () => {
  assert.equal(projectEnvivo(READ, nowSignal('default:a'), STOCK, NOW).current.id, 'stock-a');
  assert.equal(projectEnvivo(READ, nowSignal('default:stock-a'), STOCK, NOW).current.id, 'stock-a');
  assert.equal(projectEnvivo(READ, nowSignal('default:not-in-playlist'), STOCK, NOW).current, null);
  const long = nowSignal('stock-a', { startedAt: NOW - 50 * 60_000 });
  assert.equal(projectEnvivo(READ, long, STOCK, NOW).current.id, 'stock-a');
  for (const signal of [
    { ...long, lastSeen: NOW - SIGNAL_MAX_AGE_MS - 1, item: { ...long.item, ts: NOW - SIGNAL_MAX_AGE_MS - 1 } },
    { ...long, lastSeen: NOW + 60_000, item: { ...long.item, ts: NOW + 60_000 } },
    nowSignal('not-in-the-playlist'),
    { ...long, standby: true },
    { ok: true, item: null, lastSeen: NOW },
  ]) {
    const result = projectEnvivo(READ, signal, STOCK, NOW);
    assert.equal(result.current, null);
    assert.equal(result.next.id, 'stock-a');
  }
  assert.equal(projectEnvivo(READ, null, STOCK, NOW, false).estado, 'unknown');
});

test('the last track wraps to the first while a single-item list has no distinct next', () => {
  assert.equal(projectEnvivo(READ, nowSignal('stock-c'), STOCK, NOW).next.id, 'stock-a');
  const result = projectEnvivo({ playlist: { rev: 2 }, effectiveItems: [manual('a')] }, nowSignal(), STOCK, NOW);
  assert.equal(result.current.id, 'stock-a');
  assert.equal(result.next, null);
});

test('intentional empty or removed tracks cannot survive through telemetry', () => {
  const empty = projectEnvivo({ playlist: { rev: 9 }, effectiveItems: [] }, nowSignal(), STOCK, NOW);
  assert.deepEqual([empty.estado, empty.current, empty.next, empty.trackCount, empty.upcoming.length], ['empty', null, null, 0, 0]);
  const removed = projectEnvivo({ playlist: { rev: 9 }, effectiveItems: [manual('b')] }, nowSignal(), STOCK, NOW);
  assert.equal(removed.current, null);
  assert.equal(removed.next.id, 'stock-b');
});

test('artwork rejects credentials, arbitrary hosts and protocols and strips signed query parameters', () => {
  for (const value of ['javascript:alert(1)', 'http://stock.admira.store/stock/a.jpg', 'https://evil.example/stock/a.jpg', 'https://u:secret@stock.admira.store/stock/a.jpg', 'https://stock.admira.store:8443/stock/a.jpg', 'https://api.admira.store/signage/now']) assert.equal(safeCover(value), '');
  assert.equal(safeCover('https://stock.admira.store/stock/a/poster.jpg?token=secret&v=123#secret'), 'https://stock.admira.store/stock/a/poster.jpg?v=123');
  const result = projectEnvivo({ playlist: {}, effectiveItems: [{ ...manual('a'), title: 'Track private@example.test 10.1.2.3 https://secret.example/?token=hello' }] }, nowSignal(), [], NOW);
  assert.equal(result.current.title, 'Track');
});

test('all panel routes and assets require a server session and preserve no-store after login', async () => {
  for (const path of ['/envivo', '/envivo/', '/envivo/index.html', '/envivo/envivo.js']) {
    const result = await page({ request: request(path, false), env: {}, next: never });
    assert.equal(result.status, 401);
    const html = await result.text();
    assert.match(html, /data-auth-server-session/);
    assert.match(html, /\/auth-gate\.js/);
    assert.doesNotMatch(html, /Starbucks|iphone17|ahoraTitulo|siguienteTitulo/);
  }
  const denied = await page({ request: request('/envivo/'), env: { ACCESS: accessStore({ denied: true }) }, next: never });
  assert.equal(denied.status, 403);
  assert.doesNotMatch(await denied.text(), /Starbucks|iphone17/);
  const success = await page({ request: request('/envivo/'), env: { ACCESS: accessStore() }, next: async () => new Response('private-panel', { headers: { 'Cache-Control': 'public,max-age=31536000' } }) });
  assert.equal(await success.text(), 'private-panel');
  assert.match(success.headers.get('Cache-Control'), /private.*no-store/);
  assert.equal(success.headers.get('Vary'), 'Cookie');
  const head = await page({ request: request('/envivo/', false, 'HEAD'), env: {}, next: never });
  assert.equal(head.status, 401);
  assert.equal(await head.text(), '');
  const post = await page({ request: request('/envivo/', false, 'POST'), env: {}, next: never });
  assert.equal(post.status, 405);
});

test('D1 authority, exclusions and revision are read without writes, even when automatic content arrives late', async t => {
  const sql = await Promise.all(['0001.sql', '0002_xpace_playlist.sql'].map(path => readFile(new URL('./migrations/programacion/' + path, import.meta.url), 'utf8')));
  const db = await d1Memoria(sql.join('\n'));
  if (!db) return t.skip('node:sqlite unavailable');
  const saved = await guardarPlaylist(db, { id: 'live-music', nombre: 'Venue music', tipo: 'fija', items: [manual('a'), manual('b')], opciones: { xpace: { excludedStockIds: ['c'], managedEmpty: false } } }, { actor: 'private@example.test' });
  assert.equal(saved.ok, true);
  await db.prepare("INSERT INTO xpace_playlist_binding(id,project_id,venue_id,channel_id,playlist_id,source_screen,channel_kind,auto_mode,state,created_at,created_by) VALUES ('binding','starbucks','alsea-sbux-021','music','live-music','internal-physical-screen','music','screen','active',1,'private@example.test')").run();
  const writes = [];
  const readonly = {
    prepare: sql => {
      if (!/^\s*SELECT\b/i.test(sql)) { writes.push(sql); throw Error('unexpected write'); }
      return db.prepare(sql);
    },
    batch: () => { throw Error('unexpected transaction'); },
  };
  const deps = {
    automaticItems: async () => [manual('c')],
    loadStock: async () => STOCK,
    now: () => NOW,
    fetcher: async (url, init) => {
      assert.equal(url, 'https://api.admira.store/signage/now?screen=internal-physical-screen');
      assert.equal(init.method, 'GET');
      return Response.json(nowSignal());
    },
  };
  const result = await parsed(await onRequestGet({ request: request(), env: { ACCESS: accessStore(), PROGRAMACION_DB: readonly } }, deps));
  assert.equal(result.status, 200);
  assert.equal(result.body.trackCount, 2);
  assert.equal(result.body.current.id, 'stock-a');
  assert.equal(result.body.revision, saved.playlist.rev);
  assert.deepEqual(result.body.upcoming.map(item => item.id), ['stock-a', 'stock-b']);
  assert.deepEqual(writes, []);
  assert.doesNotMatch(JSON.stringify(result.body), /private@|internal-physical-screen/);
  db.sqlite.close();
});

test('upstream failure preserves the real planned list and database failures return generic errors', async () => {
  const env = { ACCESS: accessStore(), PROGRAMACION_DB: {} };
  const deps = { bindingForScope: async () => ({ state: 'active', source_screen: 'hidden-screen' }), automaticItems: async () => [], loadStock: async () => STOCK, readBoundPlaylist: async () => READ, fetcher: async () => { throw Error('token=private'); }, now: () => NOW };
  const result = await parsed(await onRequestGet({ request: request(), env }, deps));
  assert.equal(result.status, 200);
  assert.equal(result.body.estado, 'unknown');
  assert.equal(result.body.current, null);
  assert.equal(result.body.next.id, 'stock-a');
  const failure = await parsed(await onRequestGet({ request: request(), env }, { ...deps, readBoundPlaylist: async () => { throw Error('private@example.test hidden-screen'); } }));
  assert.deepEqual([failure.status, failure.body], [503, { ok: false, error: 'playlist_unavailable' }]);
});


test('the automatic resolver receives only KV reads, with no way to refresh persisted indexes', async () => {
  const original = accessStore();
  const env = readEnvironment({ ACCESS: original, PROGRAMACION_DB: failingDB });
  assert.equal(env.ACCESS.put, undefined);
  assert.equal(env.ACCESS.delete, undefined);
  assert.equal(typeof env.ACCESS.get, 'function');
  assert.equal(await env.ACCESS.get('admira-tv:users:v3'), await original.get('admira-tv:users:v3'));
  assert.equal(env.PROGRAMACION_DB, failingDB);
});


test('paused or stalled playback and a legacy heartbeat cannot confirm a current track', () => {
  for (const state of ['paused', 'stalled', 'waiting', 'standby']) {
    const signal = nowSignal('stock-a', {playback: {state, observedAt: NOW - 1000}});
    signal.health.status = state;
    const result = projectEnvivo(READ, signal, STOCK, NOW);
    assert.equal(result.current, null);
    assert.equal(result.estado, state);
    assert.equal(result.playback.alert, ['paused', 'stalled'].includes(state));
  }
  const legacy = nowSignal(); delete legacy.health; delete legacy.item.playback;
  assert.equal(projectEnvivo(READ, legacy, STOCK, NOW).current, null);
  assert.equal(projectEnvivo(READ, legacy, STOCK, NOW).estado, 'unknown');
});

test('a fresh playing word without measured progress cannot confirm the live track', () => {
  for (const progressAt of [undefined,0,NOW - SIGNAL_MAX_AGE_MS - 1,NOW + 1000]) {
    const signal=nowSignal();signal.item.playback.progressAt=progressAt;
    const result=projectEnvivo(READ,signal,STOCK,NOW);
    assert.equal(result.current,null);assert.equal(result.estado,'unknown');
  }
});
