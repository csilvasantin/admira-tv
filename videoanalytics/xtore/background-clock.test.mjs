import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createBackgroundClock} from './background-clock.mjs';

const read = name => readFileSync(new URL(name, import.meta.url), 'utf8');

test('el analizador ya no se pausa al ocultar la pestaña y el bucle usa el reloj del Worker', () => {
  const app = read('./xtore.mjs');
  assert.match(app, /const sourceVisible=\(\)=>true;/);
  assert.doesNotMatch(app, /suspendAnalysis\('hidden'/);
  assert.match(app, /loopTimer=clock\.set\(\(\)=>loop\(token\)/);
  assert.match(app, /createBackgroundClock\(\{onPulse:/);
  assert.match(app, /if\(analyzing&&lastInferenceAt&&Date\.now\(\)-lastInferenceAt<60000\)heartbeat\.frame\(\)/);
  assert.match(read('./background-clock-worker.mjs'), /MessageChannel/);
});

test('sin Worker el reloj usa setTimeout y respeta la cancelación', async () => {
  const clock = createBackgroundClock({WorkerImpl: undefined});
  assert.equal(clock.workerDriven, false);
  let fired = 0;
  clock.set(() => fired++, 5);
  const cancelled = clock.set(() => fired += 10, 5);
  clock.clear(cancelled);
  await new Promise(r => setTimeout(r, 40));
  assert.equal(fired, 1);
});

test('con Worker los avisos y el pulso del latido llegan desde el worker', async () => {
  const listeners = {};
  const posted = [];
  class FakeWorker {
    constructor() { FakeWorker.instance = this; }
    postMessage(m) {
      posted.push(m);
      if (m.pulseEvery) return;
      if (m.cancel) return;
      setTimeout(() => this.onmessage?.({data: m.id}), m.delay);
    }
  }
  let pulses = 0;
  const clock = createBackgroundClock({WorkerImpl: FakeWorker, onPulse: () => pulses++});
  assert.equal(clock.workerDriven, true);
  assert.deepEqual(posted[0], {pulseEvery: 5000});
  let fired = false;
  clock.set(() => fired = true, 5);
  const cancelled = clock.set(() => { throw new Error('cancelado'); }, 5);
  clock.clear(cancelled);
  FakeWorker.instance.onmessage({data: {pulse: true}});
  await new Promise(r => setTimeout(r, 30));
  assert.equal(fired, true);
  assert.equal(pulses, 1);
});
