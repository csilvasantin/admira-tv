import test from 'node:test';
import assert from 'node:assert/strict';
import { vecesPedidas, nuevoParpadeo, debeParpadear, fasesParpadeo, faseApagada, faseEncendida, pasosOlaBlanca, LUZ_BLANCA } from './parpadeo-consejero.mjs';
import { rutaDemo } from './demo-previo.mjs';
import { normalizarEscena } from './escena.mjs';

function almacen(inicial = {}) {
  const m = new Map(Object.entries(inicial).map(([k, v]) => [k, structuredClone(v)]));
  return { m, get: async k => structuredClone(m.get(k)), put: async (k, v) => { m.set(k, structuredClone(v)); }, delete: async k => { m.delete(k); } };
}
const ctx = { normalizarEscena, informe: { revision: 5 }, usuario: 'win95' };
const JOBS = { modo: 'independiente', ids: { 1: ['jobs'], 2: ['v1'] } };
const WOZ = { modo: 'independiente', ids: { 1: ['woz'], 2: ['v2'] } };
const LUZ_05 = { efecto: 'fijo', brillo: 4, colores: [[255, 255, 255]], ventiladores: { 1: { efecto: 'fijo', brillo: 4, colores: [[254, 6, 6]] } } };

test('vecesPedidas', () => {
  assert.equal(vecesPedidas(5), 5);
  assert.equal(vecesPedidas(true), 5);
  assert.equal(vecesPedidas({ veces: 3 }), 3);
  assert.equal(vecesPedidas(undefined), 0);
  assert.equal(vecesPedidas(0), 0);
  assert.equal(vecesPedidas(99), 10);
});

test('activar con parpadeo deja el aviso y sube la revisión; la luz no cambia', async () => {
  const s = almacen({ deseado: { escena: { ...JOBS, epoch: 0 }, luz: LUZ_05, revision: 100 }, demo: { activa: true, desde: 1, previo: null } });
  const r = await rutaDemo(s, { accion: 'activar', escena: WOZ, parpadeo: 5 }, { ...ctx, ahora: 1000 });
  assert.equal(r.status, 200);
  assert.equal(r.cuerpo.deseado.parpadeo.veces, 5);
  assert.ok(r.cuerpo.deseado.revision > 100);
  assert.deepEqual(r.cuerpo.deseado.luz, LUZ_05);
  assert.deepEqual(s.m.get('deseado').parpadeo, r.cuerpo.deseado.parpadeo);
});

test('activar el mismo consejero otra vez con parpadeo sube la revisión para que llegue el aviso', async () => {
  const s = almacen({ deseado: { escena: { ...WOZ, epoch: 0 }, luz: LUZ_05, revision: 100 }, demo: { activa: true, desde: 1, previo: null } });
  const r = await rutaDemo(s, { accion: 'activar', escena: WOZ, parpadeo: 5 }, { ...ctx, ahora: 2000 });
  assert.ok(r.cuerpo.deseado.revision > 100);
  assert.equal(r.cuerpo.deseado.parpadeo.id, 2000);
  assert.deepEqual(r.cuerpo.deseado.luz, LUZ_05);
});

test('activar sin parpadeo (rotación, aprende) no añade aviso ni cambia la revisión si es la misma escena', async () => {
  const s = almacen({ deseado: { escena: { ...WOZ, epoch: 0 }, luz: LUZ_05, revision: 100 }, demo: { activa: true, desde: 1, previo: null } });
  const r = await rutaDemo(s, { accion: 'activar', escena: WOZ }, { ...ctx, ahora: 3000 });
  assert.equal(r.cuerpo.deseado.revision, 100);
  assert.equal(r.cuerpo.deseado.parpadeo, undefined);
});

test('fases: 5 parpadeos; encendida empieza apagando, apagada empieza encendiendo', () => {
  const on = { efecto: 'fijo', brillo: 4, colores: [[255, 255, 255]] };
  const off = { efecto: 'apagado', brillo: 4, colores: [[0, 210, 106]] };
  const f1 = fasesParpadeo(on, 5), f0 = fasesParpadeo(off, 5);
  assert.equal(f1.length, 10); assert.equal(f0.length, 10);
  assert.equal(f1.filter(x => x === 'off').length, 5);
  assert.equal(f1[0], 'off'); assert.equal(f1.at(-1), 'on');
  assert.equal(f0[0], 'on'); assert.equal(f0.at(-1), 'off');
  assert.equal(faseApagada(on).brillo, 0);
  assert.deepEqual(faseEncendida(off), { efecto: 'fijo', brillo: 4, velocidad: 2, colores: [[255, 255, 255]] });
  assert.deepEqual(faseEncendida(on), on);
});

test('debeParpadear: solo aviso nuevo y reciente', () => {
  const p = nuevoParpadeo(5, 10000);
  assert.ok(debeParpadear(p, 0, 12000));
  assert.ok(!debeParpadear(p, 10000, 12000));
  assert.ok(!debeParpadear(p, 0, 10000 + 61000));
  assert.ok(!debeParpadear(null, 0));
});

test('nuevoParpadeo siempre asigna ventilador 1 y ola blanca 2→7 con 1 s de delay', () => {
  const p1 = nuevoParpadeo(5, 1000);
  assert.equal(p1.ventilador, 1);
  assert.deepEqual(p1.olaBlanca, { desde: 2, hasta: 7, delayMs: 1000 });
  assert.deepEqual(pasosOlaBlanca(p1.olaBlanca), [2, 3, 4, 5, 6, 7]);
  assert.deepEqual(LUZ_BLANCA.colores, [[255, 255, 255]]);

  const p2 = nuevoParpadeo({ veces: 5, ventilador: 3, olaBlanca: { desde: 2, hasta: 7, delayMs: 1000 } }, 2000);
  assert.equal(p2.ventilador, 1, 'el parpadeo es siempre en el ventilador 1');
  assert.deepEqual(p2.olaBlanca, { desde: 2, hasta: 7, delayMs: 1000 });
});

test('rutaDemo con objeto parpadeo guarda ventilador 1 y olaBlanca 2→7 (1000 ms)', async () => {
  const s = almacen({ deseado: { escena: { ...JOBS, epoch: 0 }, luz: LUZ_05, revision: 100 }, demo: { activa: true, desde: 1, previo: null } });
  const r = await rutaDemo(s, { accion: 'activar', escena: WOZ, parpadeo: { veces: 5, ventilador: 1, olaBlanca: { desde: 2, hasta: 7, delayMs: 1000 } } }, { ...ctx, ahora: 5000 });
  assert.equal(r.status, 200);
  assert.equal(r.cuerpo.deseado.parpadeo.ventilador, 1);
  assert.deepEqual(r.cuerpo.deseado.parpadeo.olaBlanca, { desde: 2, hasta: 7, delayMs: 1000 });
});
