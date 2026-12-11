import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { guardaPanel } from '../../_panel-gate.js';
import { onRequestGet } from './pasos-hoy.js';

const migration = readFileSync(new URL('../../../drizzle/0000_xtore_passages.sql', import.meta.url), 'utf8');
const request = new Request('https://admira.tv/videoanalytics/api/pasos-hoy?camera=other&from=0&to=1');

for (const [ts, desde] of [
  ['2027-01-21T23:00:00.000Z', '2027-01-21T23:00:00.000Z'],
  ['2027-03-28T15:00:00.000Z', '2027-03-27T23:00:00.000Z'],
  ['2027-10-31T15:00:00.000Z', '2027-10-30T22:00:00.000Z'],
  ['2027-07-14T21:59:59.999Z', '2027-07-13T22:00:00.000Z'],
]) {
  test('pasos-hoy cuenta desde la medianoche de Madrid para ' + ts, async t => {
    const now = Date.parse(ts), start = Date.parse(desde);
    t.mock.method(Date, 'now', () => now);
    const sqlite = new DatabaseSync(':memory:');
    t.after(() => sqlite.close());
    sqlite.exec(migration);
    const insert = sqlite.prepare('INSERT INTO xtore_passages VALUES (?, ?, ?, ?)');
    [
      ['person', start - 1, 'detector'],
      ['person', start, 'detector'],
      ['person', now, 'manual'],
      ['car', now, 'detector'],
      ['motorcycle', now, 'manual'],
      ['bicycle', now, 'detector'],
      ['scooter', now, 'manual'],
      ['car', now + 1, 'detector'],
    ].forEach((row, id) => insert.run(String(id), ...row));
    const env = { VIDEO_ANALYTICS_DB: { prepare: sql => ({
      bind: (...args) => ({ all: async () => ({ results: sqlite.prepare(sql).all(...args) }) }),
    }) } };
    const response = await onRequestGet({ request, env });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('Cache-Control'), 'public, max-age=5');
    assert.deepEqual(await response.json(), { ok: true, desde, ts, persona: 2, coche: 1, moto: 1, bici: 1 });
    sqlite.exec('DELETE FROM xtore_passages');
    const empty = await onRequestGet({ request, env });
    assert.deepEqual(await empty.json(), { ok: true, desde, ts, persona: 0, coche: 0, moto: 0, bici: 0 });
  });
}

test('pasos-hoy es público y la puerta sigue protegiendo Xtore', async () => {
  assert.equal(await guardaPanel(request, {}), null);
  const panel = await guardaPanel(new Request('https://admira.tv/videoanalytics/xtore/index.html'), {});
  assert.equal(panel.status, 401);
});

test('pasos-hoy devuelve 503 si D1 falta o falla', async () => {
  for (const env of [{}, { VIDEO_ANALYTICS_DB: { prepare() { throw new Error('D1'); } } }]) {
    const response = await onRequestGet({ request, env });
    assert.equal(response.status, 503);
    assert.equal(response.headers.get('Cache-Control'), 'no-store');
    assert.deepEqual(await response.json(), { ok: false });
  }
});
