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
      all: async () => ({ results: sqlite.prepare(sql).all() }),
      bind: (...args) => ({ all: async () => ({ results: sqlite.prepare(sql).all(...args) }) }),
    }) } };
    const response = await onRequestGet({ request, env });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('Cache-Control'), 'public, max-age=5');
    const analisis = { estado: 'desconocido', ultimoLatido: null, minutosSinLatido: null };
    assert.deepEqual(await response.json(), { ok: true, desde, ts, persona: 2, coche: 1, moto: 1, bici: 1,
      analisis, ultimoPaso: new Date(now + 1).toISOString(), aviso: null });
    sqlite.exec('DELETE FROM xtore_passages');
    const empty = await onRequestGet({ request, env });
    assert.deepEqual(await empty.json(), { ok: true, desde, ts, persona: 0, coche: 0, moto: 0, bici: 0, analisis, ultimoPaso: null, aviso: null });
  });
}

test('pasos-hoy es pÃºblico y la puerta sigue protegiendo Xtore', async () => {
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

test('pasos-hoy distingue tabla vacía, pausas, caducidad y horario local', async t => {
  let now = Date.parse('2026-07-14T07:00:00Z');
  t.mock.method(Date, 'now', () => now);
  const sqlite = new DatabaseSync(':memory:');
  t.after(() => sqlite.close());
  sqlite.exec(migration);
  sqlite.exec('CREATE TABLE xtore_analysis_heartbeat (heartbeat_at INTEGER, state TEXT, started_at INTEGER)');
  const insert = sqlite.prepare('INSERT OR REPLACE INTO xtore_analysis_heartbeat (rowid, heartbeat_at, state, started_at) VALUES (1, ?, ?, ?)');
  const env = { VIDEO_ANALYTICS_DB: { prepare: sql => ({
    all: async () => ({ results: sqlite.prepare(sql).all() }),
    bind: (...args) => ({ all: async () => ({ results: sqlite.prepare(sql).all(...args) }) }),
  }) } };
  const get = async () => (await onRequestGet({ env })).json();
  assert.equal((await get()).analisis.estado, 'desconocido');
  assert.equal((await get()).aviso, null);
  const last = now - 179_999;
  sqlite.prepare('INSERT INTO xtore_passages VALUES (?, ?, ?, ?)').run('previous', 'car', now - 86400000, 'detector');
  assert.equal((await get()).ultimoPaso, new Date(now - 86400000).toISOString());
  assert.equal((await get()).coche, 0);
  insert.run(last, 'analizando', last);
  assert.deepEqual((await get()).analisis, {
    estado: 'analizando', ultimoLatido: new Date(last).toISOString(), minutosSinLatido: 2,
  });
  assert.equal((await get()).aviso, null);
  now++;
  assert.equal((await get()).analisis.minutosSinLatido, 3);
  assert.equal((await get()).aviso, 'analisis_parado');
  for (const state of ['pausado', 'esperando', 'desconectado']) {
    insert.run(now, state, last);
    assert.equal((await get()).analisis.estado, 'parado');
    assert.equal((await get()).aviso, 'analisis_parado');
  }
  for (const instant of ['2026-07-14T06:59:59Z', '2026-07-14T19:00:00Z']) {
    now = Date.parse(instant);
    insert.run(now, 'pausado', now);
    assert.equal((await get()).aviso, null);
  }
});
