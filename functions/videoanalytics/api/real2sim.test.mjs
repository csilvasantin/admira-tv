import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { limpiar, onRequestGet, onRequestPost } from './real2sim.js';

function makeEnv(t) {
  const sqlite = new DatabaseSync(':memory:');
  t.after(() => sqlite.close());
  const st = (sql, args = []) => ({
    bind: (...a) => st(sql, a),
    all: async () => ({ results: sqlite.prepare(sql).all(...args) }),
    run: async () => { sqlite.prepare(sql).run(...args); return { success: true }; },
  });
  return { sqlite, env: { VIDEO_ANALYTICS_DB: { prepare: sql => st(sql) } } };
}

test('Real 2 Sim solo deja pasar categoría y atributos aproximados, nunca matrícula, sexo, edad ni imágenes', () => {
  assert.deepEqual(limpiar({ kind: 'car', color: 'azul', antiguedad: 'medio' }), { kind: 'car', color: 'azul', antiguedad: 'medio', tipo: null, actitud: null });
  assert.deepEqual(limpiar({ kind: 'bicycle', tipo: 'electrica' }), { kind: 'bicycle', color: null, antiguedad: null, tipo: 'electrica', actitud: null });
  assert.deepEqual(limpiar({ kind: 'person', actitud: 'prisa' }), { kind: 'person', color: null, antiguedad: null, tipo: null, actitud: 'prisa' });
  // Un atributo de otra categoría se ignora (persona sin color, bici sin antigüedad).
  assert.equal(limpiar({ kind: 'person', color: 'rojo' }).color, null);
  for (const malo of [{ kind: 'car', matricula: '1234 KBM' }, { kind: 'car', year: 2017 }, { kind: 'person', sexo: 'mujer' }, { kind: 'person', edad: 'joven' },
    { kind: 'car', imagen: 'data:' }, { kind: 'car', bbox: [0, 0, 1, 1] }, { kind: 'car', color: '#ff0000' }, { kind: 'truck' }, null, [], 'car'])
    assert.equal(limpiar(malo), null, JSON.stringify(malo));
});

test('GET público devuelve solo los envíos de los últimos 15 minutos', async t => {
  const { sqlite, env } = makeEnv(t);
  await onRequestGet({ env });
  const now = Date.now();
  sqlite.prepare("INSERT INTO xtore_real2sim (kind, color, ts) VALUES ('car', 'rojo', ?)").run(now - 20 * 60000);
  sqlite.prepare("INSERT INTO xtore_real2sim (kind, color, ts) VALUES ('car', 'azul', ?)").run(now - 60000);
  const d = await (await onRequestGet({ env })).json();
  assert.equal(d.ok, true);
  assert.equal(d.envios.length, 1);
  assert.deepEqual(Object.keys(d.envios[0]).sort(), ['actitud', 'antiguedad', 'color', 'id', 'kind', 'tipo', 'ts']);
  assert.equal(d.envios[0].color, 'azul');
});

test('POST exige mismo origen, JSON y sesión', async t => {
  const { env } = makeEnv(t);
  const post = headers => onRequestPost({ request: new Request('https://admira.tv/videoanalytics/api/real2sim', { method: 'POST', headers, body: '{"kind":"car"}' }), env });
  assert.equal((await post({ 'content-type': 'application/json', origin: 'https://otro.example' })).status, 403);
  assert.equal((await post({ 'content-type': 'text/plain', origin: 'https://admira.tv' })).status, 403);
  assert.equal((await post({ 'content-type': 'application/json', origin: 'https://admira.tv' })).status, 401);
});
