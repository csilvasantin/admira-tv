import test from 'node:test';
import assert from 'node:assert/strict';
import { activar, desactivar, mismaEscena, rutaDemo, resumenDemo, pausaAutomatico, DEMO_PAUSA_AUTOMATICO_MS } from './demo-previo.mjs';
import { normalizarEscena } from './escena.mjs';

const DEMO = { modo: 'independiente', ids: { 1: ['jobs'], 2: ['woz'] }, epoch: 0 };
const LISTA = { modo: 'secuencia', piezas: ['a', 'b', 'c'], epoch: 123 };

function almacen(inicial = {}) {
  const m = new Map(Object.entries(inicial).map(([k, v]) => [k, structuredClone(v)]));
  return { m, get: async k => structuredClone(m.get(k)), put: async (k, v) => { m.set(k, structuredClone(v)); }, delete: async k => { m.delete(k); } };
}
const ctx = { normalizarEscena, informe: { revision: 5 }, usuario: 'carlos@example.com' };
const llamar = (s, body, extra = {}) => rutaDemo(s, body, { ...ctx, ...extra });

test('mismaEscena compara modo y piezas por ventilador', () => {
  assert.ok(mismaEscena(DEMO, { ...DEMO, epoch: 9 }));
  assert.ok(!mismaEscena(DEMO, { ...DEMO, ids: { 1: ['jobs'], 2: ['otro'] } }));
  assert.ok(!mismaEscena(DEMO, LISTA));
  assert.ok(!mismaEscena(null, DEMO));
});

test('activar guarda lo de antes y pone la demo; desactivar lo devuelve y borra la instantánea', async () => {
  const s = almacen({ deseado: { escena: LISTA, revision: 10 } });
  const a = await llamar(s, { accion: 'activar', escena: { modo: 'independiente', ids: DEMO.ids } });
  assert.equal(a.cuerpo.resultado, 'activada');
  assert.equal(a.cuerpo.deseado.escena.modo, 'independiente');
  assert.deepEqual(s.m.get('demo').previo, LISTA);
  assert.deepEqual(a.cuerpo.demo, { activa: true, desde: a.cuerpo.demo.desde, conPrevio: true });
  const d = await llamar(s, { accion: 'desactivar' });
  assert.equal(d.cuerpo.resultado, 'restaurada');
  assert.equal(d.cuerpo.deseado.escena.modo, 'secuencia');
  assert.deepEqual(d.cuerpo.deseado.escena.piezas, ['a', 'b', 'c']);
  assert.equal(d.cuerpo.deseado.escena.epoch, 0, 'el puente reinicia el reloj de la playlist');
  assert.ok(d.cuerpo.deseado.revision > a.cuerpo.deseado.revision, 'la revisión sube para que el puente la aplique');
  assert.equal(s.m.has('demo'), false);
  assert.deepEqual(d.cuerpo.demo, { activa: false });
});

test('activar dos veces no pisa la instantánea con la demo', async () => {
  const s = almacen({ deseado: { escena: LISTA, revision: 10 } });
  const body = { accion: 'activar', escena: { modo: 'independiente', ids: DEMO.ids } };
  await llamar(s, body);
  const rev1 = (await s.get('deseado')).revision;
  const b = await llamar(s, body);
  assert.equal(b.cuerpo.resultado, 'ya_activa');
  assert.deepEqual(s.m.get('demo').previo, LISTA);
  assert.equal((await s.get('deseado')).revision, rev1, 'repetir no reinicia los ventiladores');
  const d = await llamar(s, { accion: 'desactivar' });
  assert.deepEqual(d.cuerpo.deseado.escena.piezas, ['a', 'b', 'c']);
});

test('desactivar dos veces: la segunda no toca nada', async () => {
  const s = almacen({ deseado: { escena: LISTA, revision: 10 } });
  await llamar(s, { accion: 'activar', escena: { modo: 'independiente', ids: DEMO.ids } });
  await llamar(s, { accion: 'desactivar' });
  const rev = (await s.get('deseado')).revision;
  const d = await llamar(s, { accion: 'desactivar' });
  assert.equal(d.cuerpo.resultado, 'no_activa');
  assert.equal((await s.get('deseado')).revision, rev);
});

test('si los ventiladores ya mostraban la demo sin instantánea, no se guarda la demo como «previo»', async () => {
  const s = almacen({ deseado: { escena: normalizarEscena({ modo: 'independiente', ids: DEMO.ids }, 7), revision: 10 } });
  const a = await llamar(s, { accion: 'activar', escena: { modo: 'independiente', ids: DEMO.ids } });
  assert.equal(a.cuerpo.resultado, 'activada_sin_previo');
  assert.equal(s.m.get('demo').previo, null);
  const d = await llamar(s, { accion: 'desactivar', previo: LISTA, demo: { modo: 'independiente', ids: DEMO.ids } });
  assert.equal(d.cuerpo.resultado, 'restaurada_cliente', 'usa la del navegador');
  assert.deepEqual(d.cuerpo.deseado.escena.piezas, ['a', 'b', 'c']);
  assert.equal(s.m.has('demo'), false);
});

test('demo activada con la versión vieja (sin instantánea): el previo del navegador lo restaura', async () => {
  const s = almacen({ deseado: { escena: normalizarEscena({ modo: 'independiente', ids: DEMO.ids }, 7), revision: 10 } });
  const d = await llamar(s, { accion: 'desactivar', previo: LISTA, demo: { modo: 'independiente', ids: DEMO.ids } });
  assert.equal(d.cuerpo.resultado, 'restaurada_cliente');
  const sin = await llamar(almacen({ deseado: { escena: LISTA, revision: 1 } }), { accion: 'desactivar' });
  assert.equal(sin.cuerpo.resultado, 'no_activa');
});

test('cuerpos inválidos', async () => {
  const s = almacen();
  assert.equal((await llamar(s, { accion: 'x' })).status, 400);
  assert.equal((await llamar(s, { accion: 'activar' })).status, 400);
  assert.equal((await llamar(s, null)).status, 400);
});

test('sin escena previa (máquina nueva) se activa y desactivar no rompe', async () => {
  const s = almacen();
  const a = await llamar(s, { accion: 'activar', escena: { modo: 'independiente', ids: DEMO.ids } });
  assert.equal(a.cuerpo.resultado, 'activada_sin_previo');
  const d = await llamar(s, { accion: 'desactivar' });
  assert.equal(d.cuerpo.resultado, 'sin_previo');
  assert.equal(s.m.has('demo'), false);
});

test('el estado público no lleva el correo ni la escena guardada; el automático solo espera a una demo reciente', () => {
  const g = { activa: true, desde: 1000, previo: LISTA, por: 'carlos@example.com' };
  assert.deepEqual(resumenDemo(g), { activa: true, desde: 1000, conPrevio: true });
  assert.equal(JSON.stringify(resumenDemo(g)).includes('carlos'), false);
  assert.ok(pausaAutomatico(g, 2000));
  assert.ok(!pausaAutomatico(g, 1000 + DEMO_PAUSA_AUTOMATICO_MS + 1), 'una demo olvidada no frena el automático');
  assert.ok(!pausaAutomatico(null, 2000));
});

test('un previo viejo del navegador nunca pisa una playlist que no es la demo', async () => {
  const s = almacen({ deseado: { escena: normalizarEscena({ modo: 'secuencia', piezas: ['nueva'] }, 7), revision: 10 } });
  const d = await llamar(s, { accion: 'desactivar', previo: LISTA, demo: { modo: 'independiente', ids: DEMO.ids } });
  assert.equal(d.cuerpo.resultado, 'no_activa');
  assert.deepEqual(d.cuerpo.deseado.escena.piezas, ['nueva']);
  const sin = await llamar(s, { accion: 'desactivar', previo: LISTA });
  assert.equal(sin.cuerpo.resultado, 'no_activa', 'sin la escena de la demo tampoco');
});

test('demo activa SIN instantánea (01, activada antes del previo en servidor): cambiar a otra escena de demo guarda lo que se veía y desactivar lo devuelve', async () => {
  const ENTRENO = { modo: 'independiente', ids: { 1: ['jobs'], 2: ['ficha2'] }, epoch: 0 };
  const s = almacen({ deseado: { escena: DEMO, revision: 10 }, demo: { activa: true, desde: 1, previo: null, demo: DEMO } });
  const a = await llamar(s, { accion: 'activar', escena: ENTRENO });
  assert.equal(a.cuerpo.resultado, 'ya_activa');
  assert.equal(a.cuerpo.demo.conPrevio, true);
  assert.ok(mismaEscena(s.m.get('demo').previo, DEMO));
  // repetir la misma escena de entreno no pisa la instantánea
  await llamar(s, { accion: 'activar', escena: ENTRENO });
  assert.ok(mismaEscena(s.m.get('demo').previo, DEMO));
  const d = await llamar(s, { accion: 'desactivar' });
  assert.equal(d.cuerpo.resultado, 'restaurada');
  assert.ok(mismaEscena(d.cuerpo.deseado.escena, DEMO));
});

test('demo activa CON instantánea: cambiar a otra escena de demo conserva la instantánea original', async () => {
  const ENTRENO = { modo: 'independiente', ids: { 1: ['jobs'], 2: ['ficha2'] }, epoch: 0 };
  const s = almacen({ deseado: { escena: DEMO, revision: 10 }, demo: { activa: true, desde: 1, previo: LISTA, demo: DEMO } });
  await llamar(s, { accion: 'activar', escena: ENTRENO });
  assert.deepEqual(s.m.get('demo').previo, LISTA);
  const d = await llamar(s, { accion: 'desactivar' });
  assert.equal(d.cuerpo.deseado.escena.modo, 'secuencia');
  assert.deepEqual(d.cuerpo.deseado.escena.piezas, ['a', 'b', 'c']);
});
