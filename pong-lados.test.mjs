import test from 'node:test';
import assert from 'node:assert/strict';
import pong from './assets/pong-fondos.js';
test('mitades intercambiadas 01V/05V y gemelos', () => {
  assert.equal(pong.displaySide('norte', 'admiranext01-b'), 'sur');
  assert.equal(pong.displaySide('sur', 'admiranext05-b'), 'norte');
  assert.equal(pong.displaySide('norte', 'virtual-admiranext01-vertical'), 'sur');
  assert.equal(pong.displaySide('sur', 'virtual-admiranext05-vertical'), 'norte');
  assert.equal(pong.displaySide('norte', 'otra'), 'norte');
});
