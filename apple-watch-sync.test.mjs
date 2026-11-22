// Apple Watch Ultra · lógica pura del cruce reloj físico ↔ gemelo (DeepAgent Neo, 22-nov-2026).
import assert from 'node:assert/strict';
import test from 'node:test';
import { DEVICES, controlPhase, deviceScreen, mirrorDecision, physicalOnline, physicalSummary, pickTrack, telemetryOf, validCommand, WATCH_SCREEN } from './assets/apple-watch-sync.mjs';

const now = 1_800_000_000_000;

test('la esfera es la del Ultra (410 × 502) y prefiere la versión vertical del turno', () => {
  assert.deepEqual({ ...WATCH_SCREEN }, { width: 410, height: 502, radius: 92 });
  assert.equal(pickTrack({ portrait: { id: 'v' }, landscape: { id: 'h' } }).id, 'v');
  assert.equal(pickTrack({ landscape: { id: 'h' } }).id, 'h');
  assert.equal(pickTrack(null), null);
});

test('el reloj físico cuenta como en línea sólo con telemetría de menos de 30 s', () => {
  assert.equal(physicalOnline({ received: now - 5000 }, now), true);
  assert.equal(physicalOnline({ received: now - 31000 }, now), false);
  assert.equal(physicalOnline(null, now), false);
});

test('una orden del gemelo pasa de pendiente a confirmada con el eco del reloj, o a fallida al caducar', () => {
  const pending = { nonce: 'n1', action: 'next', expires: now + 30000 };
  assert.equal(controlPhase(null, null, now), 'idle');
  assert.equal(controlPhase(pending, { ack: null }, now), 'pending');
  assert.equal(controlPhase(pending, { ack: 'n1' }, now), 'confirmed');
  assert.equal(controlPhase(pending, { ack: 'otro' }, now + 30000), 'failed');
});

test('el virtual sigue al físico (pausa y pieza) salvo mientras hay una orden sin eco', () => {
  const local = { source: 'playlist', index: 2, total: 5, ids: ['a', 'b', 'c', 'd', 'e'], paused: false };
  const physical = { received: now - 1000, paused: true, index: 4, id: 'e' };
  assert.deepEqual(mirrorDecision({ local, physical, pending: null, now }), ['pause', ['jump', 4]]);
  assert.deepEqual(mirrorDecision({ local, physical, pending: { nonce: 'n', expires: now + 20000 }, now }), []);
  assert.deepEqual(mirrorDecision({ local, physical: { ...physical, received: now - 60000 }, pending: null, now }), []);
  assert.deepEqual(mirrorDecision({ local: { ...local, source: 'playout' }, physical, pending: null, now }), []);
  // Una pieza distinta en la misma posición (playlists desincronizadas) no provoca salto.
  assert.deepEqual(mirrorDecision({ local: { ...local, paused: true }, physical: { ...physical, id: 'zzz' }, pending: null, now }), []);
});

test('la ficha del reloj físico resume estado, batería y pieza', () => {
  assert.equal(physicalSummary(null, now), 'Reloj físico: sin latido todavía');
  assert.equal(physicalSummary({ received: now - 120000 }, now), 'Reloj físico: sin señal desde hace 120 s');
  assert.equal(physicalSummary({ received: now - 2000, paused: false, battery: 0.8, title: 'Así sonaba 1985', index: 1, total: 4 }, now),
    'Reloj físico: en antena · batería 80 % · Así sonaba 1985 (2/4)');
});

test('sólo toggle, next y prev son órdenes; la telemetría exige pantalla, rol y marca de tiempo coherente', () => {
  assert.equal(validCommand({ action: 'next' }), true);
  assert.equal(validCommand({ action: 'mute' }), false);
  const beat = { screen: 'apple-watch-ultra', role: 'apple-watch', ack: 'n1', version: '0.1.0',
    item: { id: '1795', title: 'Pieza', playback: { paused: true, at: now - 500 }, playlist: { index: 3, total: 7 } },
    device: { battery: { level: 0.55 } } };
  const state = telemetryOf(beat, now);
  assert.deepEqual(state, { received: now, at: now - 500, id: '1795', title: 'Pieza', index: 2, total: 7, paused: true, ack: 'n1', battery: 0.55, version: '0.1.0' });
  assert.equal(telemetryOf({ ...beat, role: 'galleon' }, now), null);
  assert.equal(telemetryOf({ ...beat, item: { ...beat.item, playback: { paused: true, at: now - 120000 } } }, now), null);
});

test('el iPhone Pro Max es otro aparato del catálogo: 440 × 956 con Dynamic Island, rol iphone y ficha propia', () => {
  assert.deepEqual(deviceScreen('iphone-pro-max'), { width: 440, height: 956, radius: 110, island: true });
  assert.deepEqual(deviceScreen('lo-que-sea'), { width: 410, height: 502, radius: 92, island: false });
  assert.equal(DEVICES['iphone-pro-max'].role, 'iphone');
  const beat = { screen: 'iphone-pro-max', role: 'iphone', item: { id: '1', title: 'Pieza', playback: { paused: true, at: now }, playlist: { index: 2, total: 2 } } };
  assert.equal(telemetryOf(beat, now, 'iphone-pro-max').index, 1);
  assert.equal(telemetryOf(beat, now), null, 'un latido del iPhone no vale como reloj');
  assert.equal(telemetryOf({ ...beat, role: 'apple-watch' }, now, 'iphone-pro-max'), null, 'ni al revés');
  assert.match(physicalSummary({ received: now - 1000, paused: true, battery: 0.8 }, now, 'iPhone físico'), /^iPhone físico: en pausa · batería 80 %/);
});
