import test from 'node:test';
import assert from 'node:assert/strict';
import { fetchOnAir, projectOnAir, safeOnAirText, ONAIR_LIMIT, ONAIR_CONCURRENCY } from './functions/api/_onair.mjs';
import { PLAYBACK_TTL_MS } from './functions/_playback-state.mjs';
import { onRequestGet, onRequest } from './functions/api/en-antena.js';

const NOW = Date.UTC(2026, 11, 24, 11);
const row = (screen = 'real-channel', extra = {}) => ({ screen, role: 'canal', last_seen: NOW - 1000, locName: 'Tienda central', ...extra });
const signal = (state = 'playing', at = NOW - 1000) => ({
  ok: true, lastSeen: at, health: { status: state },
  item: { id: 'real-stock-id', title: 'Pieza en emisión', type: 'video', dur: 30, startedAt: NOW - 10_000,
    poster: 'https://stock.admira.store/stock/real-stock-id/poster.webp?v=12',
    playlist: { name: 'Canal de la tienda' }, ts: at,
    playback: { state, observedAt: at, progressAt: at, positionSeconds: 10 } },
});
const fixture = (rows = [row()], source = signal()) => async url => Response.json(url.endsWith('/screens') ? { screens: rows } : source);
const request = (path = '/api/en-antena', session = '') => new Request('https://admira.tv' + path, { headers: session ? { Cookie: '__Host-atv_session=' + session } : {} });
function accessStore(allowed = true) {
  return { get: async key => key === 'admira-tv:auth:session:test-session' ? JSON.stringify({ email: 'reader@example.test', expiresAt: Date.now() + 60_000 }) : key === 'admira-tv:users:v3' ? JSON.stringify({ v: 3, users: [{ email: 'reader@example.test', status: 'active', roles: allowed ? { 'digitalsignage-player': 'viewer' } : {} }], projects: [{ id: 'digitalsignage-player' }] }) : null };
}
const never = () => { throw Error('unexpected source read'); };

test('server session and exact project permission are required before any upstream read', async () => {
  for (const [req, env, status] of [
    [request(), {}, 401],
    [request('/api/en-antena', 'expired'), { ACCESS: accessStore() }, 401],
    [request('/api/en-antena', 'test-session'), { ACCESS: accessStore(false) }, 403],
  ]) {
    const response = await onRequestGet({ request: req, env }, { fetcher: never });
    assert.equal(response.status, status);
    assert.match(response.headers.get('Cache-Control'), /private.*no-store/);
    assert.equal(response.headers.get('Vary'), 'Cookie');
    assert.doesNotMatch(await response.text(), /Tienda|real-channel|channels|stock/);
  }
  const response = await onRequestGet({ request: request('/api/en-antena', 'test-session'), env: { ACCESS: accessStore() } }, { fetcher: fixture(), now: () => NOW });
  assert.equal(response.status, 200);
  assert.equal((await response.json()).summary.live, 1);
});

test('request parameters cannot select destinations and only GET is supported', async () => {
  for (const path of ['/api/en-antena?screen=other', '/api/en-antena?limit=999', '/api/en-antena?token=secret']) {
    const response = await onRequestGet({ request: request(path, 'test-session'), env: { ACCESS: accessStore() } }, { fetcher: never });
    assert.equal(response.status, 400);
    assert.equal((await response.json()).error, 'unsupported_parameters');
  }
  assert.equal(onRequest().status, 405);
  assert.equal(onRequest().headers.get('Allow'), 'GET');
});

test('live projection follows measured progress and immediately clears current for pause and recovery', async () => {
  const playing = await projectOnAir(row(), signal(), NOW);
  assert.deepEqual([playing.state, playing.current.title, playing.current.seconds, playing.current.type], ['playing', 'Pieza en emisión', 30, 'video']);
  assert.equal(playing.current.cover, 'https://stock.admira.store/stock/real-stock-id/poster.webp?v=12');
  const paused = await projectOnAir(row(), signal('paused'), NOW);
  assert.deepEqual([paused.state, paused.current], ['paused', null]);
  const recovered = await projectOnAir(row(), signal('playing', NOW), NOW);
  assert.deepEqual([recovered.id, recovered.state, recovered.current.title], [playing.id, 'playing', 'Pieza en emisión']);
});

test('presence, old observations, stalled progress and inconsistent snapshots cannot invent live content', async () => {
  const missingProgress = signal(); delete missingProgress.item.playback.progressAt;
  const staleProgress = signal(); staleProgress.item.playback.progressAt = NOW - PLAYBACK_TTL_MS - 1;
  const futureProgress = signal(); futureProgress.item.playback.progressAt = NOW + 1000;
  const inconsistent = signal(); inconsistent.item.playback.state = 'paused';
  const ancient = signal('playing', NOW - PLAYBACK_TTL_MS - 1);
  const heartbeat = { ok: true, lastSeen: NOW, health: { status: 'playing' }, item: { title: 'Unconfirmed', ts: NOW } };
  for (const value of [missingProgress, staleProgress, futureProgress, inconsistent, ancient, heartbeat, { ok: true, item: null, lastSeen: null }]) {
    const channel = await projectOnAir(row(), value, NOW);
    assert.deepEqual([channel.state, channel.current], ['unknown', null]);
  }
  assert.deepEqual((await projectOnAir(row(), signal('stalled'), NOW)).current, null);
});

test('only current physical emission roles with valid destinations are read; duplicates and previews are excluded', async () => {
  const rows = [
    row('canal-live'), row('canal-live'), row('ink-live', { role: 'eink' }), row('galleon-live', { role: 'galleon' }),
    row('virtual-home'), row('VIRTUAL-HOME'), row('xtore-test', { role: 'xtore-game' }), row('worker', { role: 'worker' }),
    row('old', { last_seen: NOW - PLAYBACK_TTL_MS - 1 }), row('future', { last_seen: NOW + 60_000 }),
    row('invalid&token=secret'), row('../other'), row('missing-clock', { last_seen: null }), row('x'.repeat(61)),
  ];
  const calls = [];
  const result = await fetchOnAir(async (url, init) => {
    calls.push({ url, init }); return fixture(rows)(url);
  }, NOW);
  assert.equal(calls.length, 4);
  assert.deepEqual(result.summary, { total: 3, live: 3 });
  for (const { url, init } of calls) {
    assert.match(url, /^https:\/\/api\.admira\.store\/signage\/(screens|now\?screen=(?:canal|ink|galleon)-live)$/);
    assert.equal(init.method, 'GET'); assert.equal(init.cache, 'no-store'); assert.ok(init.signal instanceof AbortSignal);
  }
});

test('network reads have a fixed channel limit and at most six simultaneous requests', async () => {
  const rows = Array.from({ length: 60 }, (_, index) => row('channel-' + index));
  let pending = 0, maximum = 0, signalReads = 0;
  const result = await fetchOnAir(async url => {
    if (url.endsWith('/screens')) return Response.json({ screens: rows });
    signalReads++; pending++; maximum = Math.max(maximum, pending);
    await new Promise(resolve => setImmediate(resolve)); pending--;
    return Response.json(signal());
  }, NOW);
  assert.equal(signalReads, ONAIR_LIMIT); assert.equal(result.channels.length, 24);
  assert.equal(ONAIR_CONCURRENCY, 6); assert.ok(maximum <= 6); assert.ok(maximum > 1);
});

test('inventory read failures return 503 and are never reported as an empty live network', async () => {
  for (const fetcher of [
    async () => new Response('unavailable', { status: 503 }),
    async () => new Response('invalid JSON'),
    async () => Response.json({ ok: true }),
    async () => { throw Error('private upstream details'); },
  ]) {
    const response = await onRequestGet({ request: request(), env: {} }, { authorize: async () => ({ ok: true }), fetcher, now: () => NOW });
    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), { ok: false, error: 'emission_unavailable' });
    assert.equal(response.headers.get('Vary'), 'Cookie');
  }
  assert.deepEqual((await fetchOnAir(fixture([]), NOW)).summary, { total: 0, live: 0 });
});

test('one failed source stays unknown without hiding other confirmed channels or inventing an offline state', async () => {
  for (const bad of [() => new Response('invalid'), () => new Response('', { status: 502 }), () => Response.json({ ok: false }), () => Response.json({ ...signal(), screen: 'wrong-channel' })]) {
    const result = await fetchOnAir(async url => url.endsWith('/screens') ? Response.json({ screens: [row('good'), row('bad')] }) : url.includes('screen=bad') ? bad() : Response.json(signal()), NOW);
    assert.deepEqual(result.summary, { total: 2, live: 1 });
    const failed = result.channels.find(channel => channel.state === 'unknown');
    assert.equal(failed.current, null); assert.equal(failed.updatedAt, null);
    assert.equal(result.channels[0].state, 'playing');
  }
});

test('browser projection contains no destinations, email, IP, token, producer, raw media or telemetry', async () => {
  const privateScreen = 'private-machine-42', token = 'abcdefghijklmnopqrstuvwxyz0123456789SECRET';
  const source = signal();
  source.screen = privateScreen; source.producer = 'private-producer'; source.ip = '192.168.22.11';
  source.device = { token, network: { ip: '192.168.22.11' } };
  source.item.url = 'https://private.example.test/stream?token=' + token;
  source.item.title = 'Pieza privada ' + privateScreen + ' user@example.test 192.168.22.11 https://private.test/?token=oops ' + token;
  source.item.poster += '&token=secret#private';
  source.item.playlist.name = 'Canal privado password=do-not-leak';
  const channel = await projectOnAir(row(privateScreen, { locName: 'Tienda ' + privateScreen + ' user@example.test', machine: 'private-machine' }), source, NOW);
  assert.match(channel.id, /^ch-[a-f0-9]{24}$/);
  assert.equal(channel.current.title, 'Pieza privada');
  assert.equal(channel.label, 'Tienda · Canal privado');
  assert.equal(channel.current.cover, 'https://stock.admira.store/stock/real-stock-id/poster.webp?v=12');
  assert.deepEqual(Object.keys(channel), ['id', 'label', 'state', 'current', 'updatedAt']);
  assert.doesNotMatch(JSON.stringify(channel), /private-machine|user@example|192\.168|SECRET|private-producer|stream|password|token|device|positionSeconds/);
  assert.equal((await projectOnAir(row(privateScreen), signal(), NOW, 8)).id, channel.id);
});

test('titles and artwork reject credential-shaped text and playable media disguised as posters', async () => {
  assert.equal(safeOnAirText('Música 2001:db8:85a3::8a2e:370:7334 token=secret Bearer abcdefghijklmnopqrstuvwxyz0123456789'), 'Música');
  for (const poster of ['https://private.test/poster.png?key=secret', 'https://stock.admira.store/stock/id/asset.mp4', 'https://secret@stock.admira.store/stock/id/poster.jpg', 'javascript:alert(1)']) {
    const source = signal(); source.item.poster = poster;
    assert.equal((await projectOnAir(row(), source, NOW)).current.cover, '');
  }
  const source = signal(); source.item.type = 'private-token'; source.item.dur = Infinity; source.item.startedAt = NOW + 60_000;
  const current = (await projectOnAir(row(), source, NOW)).current;
  assert.deepEqual([current.type, current.seconds, current.startedAt], ['content', 0, null]);
});
