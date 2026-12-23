import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFile } from 'node:fs/promises';
import { createPlaybackObserver, PLAYBACK_STALL_MS } from './assets/playback-snapshot.mjs';

const START = 1_798_000_000_000;
const sample = (position = 0, extra = {}) => ({
  key: 'track-a|1', element: 'audio-a', active: true, kind: 'audio',
  media: { connected: true, currentTime: position, paused: false, ended: false, readyState: 4, ...extra },
});

test('a live presence and selected item remain waiting, then stalled without measured media progress', () => {
  const observe = createPlaybackObserver();
  assert.equal(observe(sample(), START).state, 'waiting');
  assert.equal(observe(sample(), START + 11_999).state, 'waiting');
  const stalled = observe(sample(), START + PLAYBACK_STALL_MS);
  assert.deepEqual(stalled, { state: 'stalled', observedAt: START + 12_000, progressAt: 0, positionSeconds: 0 });
  const playing = observe(sample(0.75), START + 14_000);
  assert.equal(playing.state, 'playing');
  assert.equal(playing.progressAt, START + 14_000);
  assert.equal(observe(sample(0.75), START + 25_999).state, 'playing');
  assert.equal(observe(sample(0.75), START + 26_000).state, 'stalled');
});

test('autoplay rejection, seeking and ended media never count as playback from position alone', () => {
  for (const flags of [{ paused: true }, { seeking: true }, { ended: true }, { readyState: 1 }, { error: true }, { connected: false }]) {
    const observe = createPlaybackObserver();
    assert.equal(observe(sample(0, flags), START).state, 'waiting');
    assert.equal(observe(sample(5, flags), START + 12_000).state, 'stalled');
    assert.equal(observe(sample(6), START + 14_000).state, 'playing');
  }
});

test('intentional pause preserves the last real progress and resume needs new media motion', () => {
  const observe = createPlaybackObserver();
  observe(sample(), START);
  const playing = observe(sample(1), START + 1000);
  assert.equal(playing.state, 'playing');
  const pause = { ...sample(1, { paused: true }), operatorPaused: true };
  assert.equal(observe(pause, START + 2000).state, 'paused');
  assert.equal(observe(pause, START + 60_000).progressAt, playing.progressAt);
  const resumed = observe(sample(1), START + 61_000);
  assert.equal(resumed.state, 'waiting');
  assert.equal(resumed.progressAt, 0);
  assert.equal(observe(sample(2), START + 62_000).state, 'playing');
  assert.equal(observe({ ...sample(2), standby: true }, START + 63_000).state, 'standby');
});

test('loaded images are playing only while the real editorial slot remains active', () => {
  const image = { key: 'image-a|1', element: 'image-a', active: true, kind: 'image', imageReady: true, slotActive: true };
  const observe = createPlaybackObserver();
  assert.equal(observe(image, START).state, 'playing');
  assert.equal(observe(image, START + 1000).progressAt, START + 1000);
  assert.equal(observe({ ...image, slotActive: false }, START + 2000).state, 'waiting');
  assert.equal(observe({ ...image, slotActive: false }, START + 13_000).state, 'stalled');
  assert.equal(createPlaybackObserver()({ ...image, imageReady: false }, START).state, 'waiting');
  assert.equal(observe({ active: false }, START + 60_000).state, 'waiting');
});

test('new media and unsupported surfaces cannot inherit another track’s progress', () => {
  const observe = createPlaybackObserver();
  observe(sample(), START);
  assert.equal(observe(sample(5), START + 1000).state, 'playing');
  assert.equal(observe({ ...sample(5), key: 'track-b|2' }, START + 2000).state, 'waiting');
  assert.equal(observe({ ...sample(6), element: 'replacement' }, START + 3000).state, 'waiting');
  const unsupported = observe({ active: true, kind: 'interactive', url: 'https://private.example/?token=secret', ip: '192.0.2.1' }, START + 4000);
  assert.equal(unsupported.state, 'unknown');
  assert.deepEqual(Object.keys(unsupported), ['state', 'observedAt', 'progressAt', 'positionSeconds']);
  assert.doesNotMatch(JSON.stringify(unsupported), /private|secret|192\.0/);
});

const html = await readFile(new URL('./canal.html', import.meta.url), 'utf8');
const section = (start, end) => html.slice(html.indexOf(start), html.indexOf(end, html.indexOf(start)));
function telemetryHarness() {
  let now = START;
  const posts = [], intervals = [];
  const media = { isConnected: true, tagName: 'AUDIO', currentTime: 0, paused: false, ended: false, readyState: 4,
    pause() { this.paused = true; }, play() { this.paused = false; return Promise.resolve(); } };
  const context = vm.createContext({
    Date: class extends Date { static now() { return now; } },
    _playbackObserver: createPlaybackObserver(), _playbackPublishedState: '', _playbackLastPostAt: 0,
    _nowKeep: null, _standby: false, paused: false, PREVIEW: { on: false }, XTORE_PARENT: '',
    _nowItem: { id: 'track-a', startedAt: START, ts: START, sinc: {} }, mediaEl: media,
    stage: { querySelector: () => null }, usesAdv: false, timer: null, advTotal: 0, advElapsed: 0, advStart: 0,
    syncOn: false, _extendedAssignment: null, DEFAULT_DRAFT: { managedEmpty: false },
    window: { ADMIRA_VERSION: 'test-release' }, DEVICE_TELEMETRY: {},
    NOW_API: 'https://api.example.test/signage/now', TELEMETRY_PRODUCER: 'test-producer', scr: { screen: 'isolated-test' },
    navigator: { onLine: true }, document: { visibilityState: 'visible', body: { classList: { toggle() {} } } },
    __adtvBootAt: START, guardState: () => ({ stalls: 0, recoveries: 0, source: 'live' }),
    playerAudioState: () => ({ muted: false, level: 100 }), playlistInfo: () => ({}),
    fetch: (_url, init) => { posts.push(JSON.parse(init.body)); return Promise.resolve({ ok: true }); },
    setInterval: (fn, milliseconds) => { intervals.push({ fn, milliseconds }); return 1; },
    setTimeout: () => 1, clearTimeout() {}, stopBar() {}, startBar() {}, save() {}, PAUSE_INTENT_KEY: 'test-pause',
    $: () => ({ textContent: '' }),
  });
  vm.runInContext([
    section('function playbackSnapshot(', '// loc/locName'),
    section('function _postNow(', '// ── GUARDIA DE EMISIÓN'),
    section('function guardHealth()', 'function guardPlayStarted()'),
    section('function _postStandby()', 'function standbyOn('),
    section('function setPaused(p)', '// PLAY REMOTO'),
  ].join('\n'), context);
  return { context, media, posts, intervals, at: value => { now = START + value; } };
}

test('real canal telemetry emits pause immediately, requires recovery progress and keeps health timestamps out', () => {
  const h = telemetryHarness();
  h.context._postNow(h.context._nowItem);
  assert.equal(h.posts.at(-1).health.status, 'waiting');
  h.at(2000); h.media.currentTime = 2; h.context.playbackTick();
  assert.equal(h.posts.at(-1).item.playback.state, 'playing');
  h.at(3000); h.context.setPaused(true);
  assert.equal(h.posts.at(-1).health.status, 'paused');
  assert.equal(h.posts.at(-1).item.playback.progressAt, START + 2000);
  h.at(10_000); h.context.setPaused(false);
  assert.equal(h.posts.at(-1).health.status, 'waiting');
  h.at(12_000); h.media.currentTime = 3; h.context.playbackTick();
  assert.equal(h.posts.at(-1).health.status, 'playing');
  assert.equal(h.posts.at(-1).item.playback.progressAt, START + 12_000);
  assert.equal(h.posts.at(-1).health.observedAt, undefined);
  assert.equal(h.posts.at(-1).health.progressAt, undefined);
  assert.equal(h.posts.at(-1).item.startedAt, START);
});

test('15-second active polling keeps stalled evidence honest and slows paused presence to 60 seconds', () => {
  const h = telemetryHarness();
  h.context._postNow(h.context._nowItem);
  h.context.ensureNowHeartbeat();
  h.context.ensureNowHeartbeat();
  assert.equal(h.intervals.length, 1);
  assert.equal(h.intervals[0].milliseconds, 15_000);
  h.at(15_000); h.intervals[0].fn();
  assert.equal(h.posts.at(-1).health.status, 'stalled');
  assert.equal(h.posts.at(-1).item.playback.progressAt, 0);
  h.at(16_000); h.context.setPaused(true);
  const count = h.posts.length;
  h.at(45_000); h.intervals[0].fn();
  assert.equal(h.posts.length, count);
  h.at(76_000); h.intervals[0].fn();
  assert.equal(h.posts.length, count + 1);
  assert.equal(h.posts.at(-1).health.status, 'paused');
  assert.equal(h.posts.at(-1).item.playback.progressAt, 0);
});

test('standby never publishes an old item as playing through another telemetry refresh', () => {
  const h = telemetryHarness();
  h.context._standby = true;
  h.context._postNow(h.context._nowItem);
  assert.equal(h.posts.length, 1);
  assert.equal(h.posts[0].standby, true);
  assert.equal(h.posts[0].item, null);
  assert.equal(h.posts[0].health.status, 'standby');
});
