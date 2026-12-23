import test from 'node:test';
import assert from 'node:assert/strict';
import { fetchPlaybackSnapshot, projectPlayback, PLAYBACK_DEVICES, PLAYBACK_TTL_MS } from './functions/_playback-state.mjs';
import { onRequestGet, onRequest } from './functions/api/reproduccion.js';
import { onRequest as page } from './functions/reproduccion/_middleware.js';

const NOW = Date.UTC(2026, 11, 23, 18);
const DEVICE = PLAYBACK_DEVICES[0];
const signal = (state = 'playing', at = NOW - 1000) => ({ ok: true, lastSeen: at, health: { status: state }, item: { playback: { state, observedAt: at, progressAt: at, positionSeconds: 30 } } });
const presence = at => ({ screen: DEVICE.screen, last_seen: at });
const project = (value, row = presence(NOW - 1000), available = true) => projectPlayback(DEVICE, value, row, NOW, available);
const stateOf = value => [value.state, value.alert];

test('a pause raises an alert while heartbeats continue, and recovery clears it', () => {
  assert.deepEqual(stateOf(project(signal('playing'))), ['playing', false]);
  assert.deepEqual(stateOf(project(signal('paused'))), ['paused', true]);
  assert.deepEqual(stateOf(project(signal('stalled'))), ['stalled', true]);
  assert.deepEqual(stateOf(project(signal('playing', NOW))), ['playing', false]);
});

test('legacy heartbeats and health words without a measured snapshot never confirm playback', () => {
  for (const value of [
    { ok: true, lastSeen: NOW, item: { id: 'legacy', ts: NOW } },
    { ok: true, lastSeen: NOW, health: { status: 'playing' } },
    { ok: true, lastSeen: NOW, health: { status: 'paused' } },
    { ...signal(), item: { playback: { state: 'paused', observedAt: NOW } } },
  ]) assert.deepEqual(stateOf(project(value)), ['unknown', false]);
});

test('intentional standby and waiting do not raise a stop alert', () => {
  assert.deepEqual(stateOf(project({ ok: true, lastSeen: NOW, standby: true, item: null })), ['standby', false]);
  assert.deepEqual(stateOf(project(signal('waiting'))), ['waiting', false]);
});

test('playing requires fresh measured progress before its observation timestamp', () => {
  for (const progressAt of [undefined,0,NOW - PLAYBACK_TTL_MS - 1,NOW + 1000]) {
    const value=signal('playing',NOW);value.item.playback.progressAt=progressAt;
    assert.deepEqual(stateOf(project(value)),['unknown',false]);
  }
  assert.deepEqual(stateOf(project(signal('playing',NOW))),['playing',false]);
});

test('offline requires historical silence beyond the KV-safe threshold', () => {
  assert.equal(PLAYBACK_TTL_MS, 330_000);
  const at = NOW - PLAYBACK_TTL_MS;
  assert.deepEqual(stateOf(project(signal('playing', at), presence(at))), ['playing', false]);
  assert.deepEqual(stateOf(project(signal('playing', at - 1), presence(at - 1))), ['offline', true]);
  // The now pointer expires at five minutes; the presence registry retains history.
  assert.deepEqual(stateOf(project({ ok: true, item: null, lastSeen: null }, presence(at - 1))), ['offline', true]);
  assert.deepEqual(stateOf(project({ ok: true, item: null, lastSeen: null }, undefined)), ['unknown', false]);
});

test('reader failures, absent data and invalid clocks cannot invent a device outage or playback', () => {
  assert.deepEqual(stateOf(project(signal('playing', NOW - PLAYBACK_TTL_MS - 1), presence(NOW - PLAYBACK_TTL_MS - 1), false)), ['unknown', false]);
  assert.deepEqual(stateOf(project(null, null)), ['unknown', false]);
  assert.deepEqual(stateOf(project(signal('playing', NOW + 60_000), null)), ['unknown', false]);
  assert.deepEqual(stateOf(project({ ...signal(), item: { playback: { state: 'playing', observedAt: NOW - PLAYBACK_TTL_MS - 1 } } })), ['unknown', false]);
  const inconsistent = signal('playing', NOW - 100_000); inconsistent.item.playback.observedAt = NOW;
  assert.deepEqual(stateOf(project(inconsistent, null)), ['unknown', false]);
});

test('only allowlisted values and opaque IDs survive upstream metadata', () => {
  const value = { ...signal(), screen: 'private-screen', ip: '10.20.30.40', producer: 'private@example.test', device: { network: { token: 'secret' } } };
  value.item.url = 'https://private.example.test/asset?token=secret';
  const result = project(value);
  assert.deepEqual(Object.keys(result), ['id', 'label', 'state', 'alert', 'lastSeen', 'updatedAt']);
  assert.equal(result.id, 'd01');
  assert.doesNotMatch(JSON.stringify(result), /private|10\.20|secret|screen|producer|positionSeconds/);
});

test('the shared fetcher is GET-only, bounded to fixed physical routes and returns no raw payload', async () => {
  const calls = [];
  const result = await fetchPlaybackSnapshot(async (url, init) => {
    calls.push({ url, init });
    if (url.endsWith('/screens')) return Response.json({ screens: PLAYBACK_DEVICES.map(device => ({ screen: device.screen, last_seen: NOW - 1000, ip: '10.20.30.40' })) });
    return Response.json(signal());
  }, NOW);
  assert.equal(calls.length, 5);
  for (const { url, init } of calls) {
    assert.match(url, /^https:\/\/api\.admira\.store\/signage\/(screens|now\?screen=[a-z0-9-]+)$/);
    assert.deepEqual([init.method, init.cache, init.headers.Accept], ['GET', 'no-store', 'application/json']);
    assert.ok(init.signal instanceof AbortSignal);
    assert.doesNotMatch(url, /virtual-/);
  }
  assert.deepEqual(result.summary, { total: 4, playing: 4, alerts: 0 });
  assert.doesNotMatch(JSON.stringify(result), /10\.20|macbook|iphone|macstudio|token|producer|https:/);
});

test('upstream HTTP and JSON errors clear stale state without a false offline alert', async () => {
  for (const fail of ['inventory', 'signal', 'json']) {
    const result = await fetchPlaybackSnapshot(async url => {
      if ((fail === 'inventory' && url.endsWith('/screens')) || (fail === 'signal' && url.includes('/now?'))) return new Response('unavailable', { status: 503 });
      if (fail === 'json') return new Response('invalid JSON');
      return Response.json(url.endsWith('/screens') ? { screens: PLAYBACK_DEVICES.map(device => ({ screen: device.screen, last_seen: NOW - 600_000 })) } : signal('playing', NOW - 600_000));
    }, NOW);
    assert.ok(result.devices.every(device => device.state === 'unknown' && !device.alert));
  }
});

const request = (path = '/api/reproduccion', token = '') => new Request('https://admira.tv' + path, { headers: token ? { Cookie: '__Host-atv_session=' + token } : {} });
function accessStore(allowed = true) {
  return { get: async key => key === 'admira-tv:auth:session:test-session' ? JSON.stringify({ email: 'reader@example.test', expiresAt: Date.now() + 60_000 }) : key === 'admira-tv:users:v3' ? JSON.stringify({ v: 3, users: [{ email: 'reader@example.test', status: 'active', roles: allowed ? { 'digitalsignage-player': 'viewer' } : {} }], projects: [{ id: 'digitalsignage-player' }] }) : null };
}
const never = () => { throw Error('unauthorized read'); };

test('the API requires the exact server session and project permission before any source read', async () => {
  for (const [req, env, status] of [[request(), {}, 401], [request('/api/reproduccion', 'expired'), { ACCESS: accessStore() }, 401], [request('/api/reproduccion', 'test-session'), { ACCESS: accessStore(false) }, 403]]) {
    const response = await onRequestGet({ request: req, env }, { fetcher: never });
    assert.equal(response.status, status);
    assert.match(response.headers.get('Cache-Control'), /private.*no-store/);
    assert.equal(response.headers.get('Vary'), 'Cookie');
    assert.doesNotMatch(await response.text(), /d01|macbook|devices/);
  }
});

test('the API forbids selecting destinations and only accepts GET', async () => {
  const response = await onRequestGet({ request: request('/api/reproduccion?screen=other', 'test-session'), env: { ACCESS: accessStore() } }, { fetcher: never });
  assert.equal(response.status, 400);
  assert.equal((await response.json()).error, 'unsupported_parameters');
  assert.equal(onRequest().status, 405);
  assert.equal(onRequest().headers.get('Allow'), 'GET');
});

test('HTML and JavaScript are blocked server-side before login, including HEAD aliases', async () => {
  for (const path of ['/reproduccion', '/reproduccion/', '/reproduccion/index', '/reproduccion/index.html', '/reproduccion/reproduccion.js']) {
    const response = await page({ request: request(path), env: {}, next: never });
    assert.equal(response.status, 401);
    assert.doesNotMatch(await response.text(), /playbackDevices|macbook|iphone/);
  }
  const success = await page({ request: request('/reproduccion/', 'test-session'), env: { ACCESS: accessStore() }, next: async () => new Response('private monitor') });
  assert.equal(await success.text(), 'private monitor');
  assert.match(success.headers.get('Cache-Control'), /private.*no-store/);
  const head = await page({ request: new Request('https://admira.tv/reproduccion/', { method: 'HEAD' }), env: {}, next: never });
  assert.equal(head.status, 401);
  assert.equal(await head.text(), '');
});
