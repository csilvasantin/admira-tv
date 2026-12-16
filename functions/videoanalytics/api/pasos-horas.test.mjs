import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { onRequestGet, dayRange } from './pasos-horas.js';

const migration = readFileSync(new URL('../../../drizzle/0000_xtore_passages.sql', import.meta.url), 'utf8');
const H = 3600000;

function makeEnv(t, rows) {
  const sqlite = new DatabaseSync(':memory:');
  t.after(() => sqlite.close());
  sqlite.exec(migration);
  const insert = sqlite.prepare('INSERT INTO xtore_passages VALUES (?, ?, ?, ?)');
  rows.forEach((row, id) => insert.run(String(id), ...row));
  return { VIDEO_ANALYTICS_DB: { prepare: sql => ({
    all: async () => ({ results: sqlite.prepare(sql).all() }),
    bind: (...args) => ({ all: async () => ({ results: sqlite.prepare(sql).all(...args) }) }),
  }) } };
}
const get = (env, q = '') => onRequestGet({ request: new Request('https://admira.tv/videoanalytics/api/pasos-horas' + q), env });

test('dayRange respeta la medianoche de Madrid en invierno, verano y cambios de hora', () => {
  assert.equal(new Date(dayRange('2026-12-14').from).toISOString(), '2026-12-13T23:00:00.000Z');
  assert.equal(new Date(dayRange('2026-07-14').from).toISOString(), '2026-07-13T22:00:00.000Z');
  const dst = dayRange('2026-10-25');
  assert.equal((dst.to - dst.from) / H, 25);
  const spring = dayRange('2026-03-29');
  assert.equal((spring.to - spring.from) / H, 23);
  assert.equal(dayRange('2026-02-30'), null);
  assert.equal(dayRange('ayer'), null);
});

test('agrupa por hora de Madrid y clase, y los totales cuadran con el día', async t => {
  const now = Date.parse('2026-12-14T11:30:00Z'); // 12:30 Madrid
  t.mock.method(Date, 'now', () => now);
  const start = Date.parse('2026-12-13T23:00:00Z');
  const env = makeEnv(t, [
    ['person', start - 1, 'detector'],            // día anterior: fuera
    ['person', start + 5 * H, 'detector'],        // 05:00
    ['person', start + 9 * H + 60000, 'detector'],// 09:00
    ['car', start + 9 * H + 120000, 'detector'],
    ['motorcycle', start + 10 * H, 'manual'],
    ['bicycle', start + 12 * H, 'detector'],      // 12:00
    ['scooter', start + 12 * H + 1000, 'manual'],
    ['person', now + 1, 'detector'],              // futuro: fuera
  ]);
  const res = await get(env);
  assert.equal(res.status, 200);
  const d = await res.json();
  assert.equal(d.fecha, '2026-12-14');
  assert.equal(d.esHoy, true);
  assert.equal(d.horas.length, 13);
  assert.equal(d.horas[0].etiqueta, '00:00');
  assert.equal(d.horas.at(-1).hora, 12);
  assert.equal(d.horas.at(-1).actual, true);
  assert.equal(d.horas.filter(h => h.actual).length, 1);
  assert.equal(d.horas[5].clases.person, 1);
  assert.equal(d.horas[9].clases.person, 1);
  assert.equal(d.horas[9].clases.car, 1);
  assert.equal(d.horas[10].clases.motorcycle, 1);
  assert.deepEqual([d.totales.person, d.totales.car, d.totales.motorcycle, d.totales.bicycle, d.totales.scooter, d.totales.total], [2, 1, 1, 1, 1, 6]);
  assert.equal(d.horas.reduce((n, h) => n + h.total, 0), d.totales.total);
  assert.ok(d.clases.includes('scooter'));
});

test('un día anterior devuelve las 24 horas; fechas inválidas o futuras dan 400', async t => {
  t.mock.method(Date, 'now', () => Date.parse('2026-12-14T11:30:00Z'));
  const env = makeEnv(t, [['person', Date.parse('2026-12-13T22:30:00Z'), 'detector']]);
  const d = await (await get(env, '?fecha=2026-12-13')).json();
  assert.equal(d.esHoy, false);
  assert.equal(d.horas.length, 24);
  assert.equal(d.horas[23].clases.person, 1);
  assert.equal(d.totales.person, 1);
  assert.equal(d.aviso, null);
  assert.equal((await get(env, '?fecha=2026-12-15')).status, 400);
  assert.equal((await get(env, '?fecha=14-12-2026')).status, 400);
});

test('«Audiencia» sustituye a «Restaurar ventanas» y abre los pasos por horas; «Real 2 Sim» ocupa el sitio de «Pasos por horas»', () => {
  const read = name => readFileSync(new URL(name, import.meta.url), 'utf8');
  const html = read('../../../videoanalytics/xtore/index.html');
  assert.match(html, /Modo invisible<\/button>\s+<button id="real2sim-send"[^\n]+Real 2 Sim<\/button>\s+<button id="audiencia-open"[^\n]+Audiencia<\/button>/);
  assert.doesNotMatch(html, /Pasos por horas<\/button>|id="horas-open"/);
  assert.match(html, /horas-boton\.mjs/);
  assert.match(html, /real2sim-boton\.mjs/);
  const boton = read('../../../videoanalytics/xtore/horas-boton.mjs');
  assert.match(boton, /getElementById\('audiencia-open'\)/);
  assert.match(boton, /window\.open\('\/videoanalytics\/horas\/', 'videoanalytics-horas', rasgos/);
  assert.match(boton, /popup=yes/);
  assert.doesNotMatch(boton, /location\.(href|assign)/);
  assert.doesNotMatch(read('../../../videoanalytics/xtore/ventanas-modos.mjs'), /Restaurar ventanas'/);
});
