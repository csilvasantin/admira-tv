import test from 'node:test';
import assert from 'node:assert/strict';
import pong from './assets/pong-fondos.js';
const MATCH = 10 * 60 * 1000;
test('entrada humana mueve la pala y es igual en dos motores', () => {
  const epoch = Math.floor(1798628400000 / MATCH) * MATCH;
  const a = pong.createEngine(), b = pong.createEngine();
  const ev = [
    { tick: 1000, paddle: 'norte', kind: 'claim', at: epoch + 10000 },
    { tick: 1010, paddle: 'norte', kind: 'input', y: 0, at: epoch + 10100 },
    { tick: 3000, paddle: 'norte', kind: 'release', at: epoch + 30000 },
  ];
  a.setTimeline(ev); b.setTimeline(ev);
  const t = epoch + 25000;
  const sa = a.stateAt(t), sb = b.stateAt(t);
  assert.deepEqual(sa, sb);
  assert.ok(a.humanActive(2500, 'norte'));
  assert.ok(!a.humanActive(3500, 'norte'));
  assert.ok(!a.humanActive(2500, 'sur'));
  const top = a.stateAt(epoch + 29000).pNorte;
  const ai = pong.createEngine().stateAt(epoch + 29000).pNorte;
  assert.ok(top < ai, `humana arriba ${top} vs ia ${ai}`);
});
