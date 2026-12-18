import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { limpiar, onRequestGet, onRequestPost, FOTO_MAX } from './real2sim.js';
import { payloadDe } from '../../../videoanalytics/xtore/real2sim-boton.mjs';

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

const FOTO_OK = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAA==';
const FOTO_WEBP = 'data:image/webp;base64,UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQ//73v/+BiOh/AAA=';

test('Real 2 Sim solo deja pasar categoría, atributos aproximados y foto JPEG/WebP acotada', () => {
  assert.deepEqual(limpiar({ kind: 'car', color: 'azul', antiguedad: 'medio' }), { kind: 'car', color: 'azul', antiguedad: 'medio', tipo: null, actitud: null, foto: null });
  assert.deepEqual(limpiar({ kind: 'car', color: 'rojo', foto: FOTO_OK }), { kind: 'car', color: 'rojo', antiguedad: null, tipo: null, actitud: null, foto: FOTO_OK });
  assert.deepEqual(limpiar({ kind: 'motorcycle', foto: FOTO_WEBP }), { kind: 'motorcycle', color: null, antiguedad: null, tipo: null, actitud: null, foto: FOTO_WEBP });
  assert.deepEqual(limpiar({ kind: 'bicycle', tipo: 'electrica' }), { kind: 'bicycle', color: null, antiguedad: null, tipo: 'electrica', actitud: null, foto: null });
  assert.deepEqual(limpiar({ kind: 'person', actitud: 'prisa' }), { kind: 'person', color: null, antiguedad: null, tipo: null, actitud: 'prisa', foto: null });
  // Un atributo de otra categoría se ignora (persona sin color, bici sin antigüedad).
  assert.equal(limpiar({ kind: 'person', color: 'rojo' }).color, null);
  for (const malo of [
    { kind: 'car', matricula: '1234 KBM' }, { kind: 'car', year: 2017 }, { kind: 'person', sexo: 'mujer' }, { kind: 'person', edad: 'joven' },
    { kind: 'car', imagen: 'data:' }, { kind: 'car', bbox: [0, 0, 1, 1] }, { kind: 'car', color: '#ff0000' }, { kind: 'truck' },
    { kind: 'car', foto: 'https://evil.example/a.jpg' },
    { kind: 'car', foto: 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=' },
    { kind: 'car', foto: 'data:image/png;base64,iVBORw0KGgo=' },
    { kind: 'car', foto: 'data:image/jpeg;base64,' + 'A'.repeat(FOTO_MAX) },
    null, [], 'car',
  ]) assert.equal(limpiar(malo), null, JSON.stringify(malo).slice(0, 80));
});

test('payloadDe en Xtore incluye foto válida y descarta foto inválida', () => {
  assert.deepEqual(payloadDe({ kind: 'car', attrs: { color: 'rojo' }, foto: FOTO_OK }), { kind: 'car', color: 'rojo', foto: FOTO_OK });
  assert.deepEqual(payloadDe({ kind: 'car', attrs: { color: 'rojo' }, foto: 'data:image/svg+xml;base64,AAAA' }), { kind: 'car', color: 'rojo' });
});

test('GET público devuelve solo los envíos de los últimos 15 minutos con foto y migra tablas antiguas', async t => {
  const { sqlite, env } = makeEnv(t);
  // Simular tabla existente sin columna foto (como en producción antes del cambio)
  sqlite.prepare('CREATE TABLE xtore_real2sim (id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT NOT NULL, color TEXT, antiguedad TEXT, tipo TEXT, actitud TEXT, ts INTEGER NOT NULL)').run();
  await onRequestGet({ env });
  const now = Date.now();
  sqlite.prepare("INSERT INTO xtore_real2sim (kind, color, foto, ts) VALUES ('car', 'rojo', ?, ?)").run(FOTO_OK, now - 20 * 60000);
  sqlite.prepare("INSERT INTO xtore_real2sim (kind, color, foto, ts) VALUES ('car', 'azul', ?, ?)").run(FOTO_OK, now - 60000);
  const d = await (await onRequestGet({ env })).json();
  assert.equal(d.ok, true);
  assert.equal(d.envios.length, 1);
  assert.deepEqual(Object.keys(d.envios[0]).sort(), ['actitud', 'antiguedad', 'color', 'foto', 'id', 'kind', 'tipo', 'ts']);
  assert.equal(d.envios[0].color, 'azul');
  assert.equal(d.envios[0].foto, FOTO_OK);
});

test('POST exige mismo origen, JSON y sesión', async t => {
  const { env } = makeEnv(t);
  const post = headers => onRequestPost({ request: new Request('https://admira.tv/videoanalytics/api/real2sim', { method: 'POST', headers, body: '{"kind":"car"}' }), env });
  assert.equal((await post({ 'content-type': 'application/json', origin: 'https://otro.example' })).status, 403);
  assert.equal((await post({ 'content-type': 'text/plain', origin: 'https://admira.tv' })).status, 403);
  assert.equal((await post({ 'content-type': 'application/json', origin: 'https://admira.tv' })).status, 401);
});
