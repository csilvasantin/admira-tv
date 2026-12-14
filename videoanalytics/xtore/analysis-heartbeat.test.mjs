import test from 'node:test';
import assert from 'node:assert/strict';
import {createAnalysisHeartbeat} from './analysis-heartbeat.mjs';

test('heartbeat throttles successful frames and preserves session across temporary suspension', () => {
  let now = 100_000;
  const sent = [];
  const heartbeat = createAnalysisHeartbeat({clock: () => now, send: async (_, {body}) => {
    sent.push(JSON.parse(body));
    throw new Error('offline');
  }});
  heartbeat.stop('desconectado');
  heartbeat.frame();
  now += 29_999;
  heartbeat.frame();
  assert.equal(sent.length, 1);
  now++;
  heartbeat.frame();
  heartbeat.stop('esperando');
  heartbeat.stop('esperando');
  now += 500;
  heartbeat.frame();
  heartbeat.stop('pausado');
  heartbeat.frame();
  assert.deepEqual(sent.map(row => row.state),
    ['analizando', 'analizando', 'esperando', 'analizando', 'pausado', 'analizando']);
  assert.ok(sent.slice(0, -1).every(row => row.startedAt === 100_000));
  assert.ok(sent.at(-1).startedAt > sent.at(-2).observedAt);
});
