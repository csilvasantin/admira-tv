import test from 'node:test';
import assert from 'node:assert/strict';
import pong from './assets/pong-fondos.js';

test('partida completa: orden directa y orden generica en Philips 07', () => {
  assert.deepEqual(pong.parseCommand('fondos-completo', 'p7-mupi'), { action: 'start', side: 'completo' });
  assert.deepEqual(pong.parseCommand('fondos-on', 'terminator-philips'), { action: 'start', side: 'completo' });
  assert.deepEqual(pong.parseCommand('fondos-off', 'p7-mupi'), { action: 'stop' });
  assert.deepEqual(pong.parseCommand('fondos-on', 'admiranext01-b'), { action: 'start', side: 'norte' });
  assert.equal(pong.displaySide('completo', 'p7-mupi'), 'completo');
});

test('Philips 07 sigue la ultima orden de sus alias y de las verticales', () => {
  const q = (id, commands) => ({ id, data: { commands } });
  const start = q('admiranext01-b', [{ cid: 100, ts: 100, cmd: 'fondonorte' }]);
  assert.equal(pong.latestPhilips07([start]).action, 'start');
  const stop = q('terminator-philips', [{ cid: 101, ts: 101, cmd: 'fondos-off' }]);
  assert.equal(pong.latestPhilips07([start, stop]).action, 'stop');
  const full = q('p7-mupi', [{ cid: 102, ts: 102, cmd: 'fondos-completo' }, { cid: 103, ts: 103, cmd: 'hardreload' }]);
  assert.equal(pong.latestPhilips07([start, stop, full]).action, 'start');
  const other = q('p7-mupi', [{ cid: 104, ts: 104, cmd: 'fondos-off', screen: 'otra' }]);
  assert.equal(pong.latestPhilips07([other]), null);
});
