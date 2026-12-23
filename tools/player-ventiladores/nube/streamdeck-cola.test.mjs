import test from 'node:test';
import assert from 'node:assert/strict';
import { validarOrden, encolar, recoger, acusar, consultar, CADUCA_MS } from './streamdeck-cola.mjs';

const memoria = () => { const m = new Map(); return { get: async (k) => structuredClone(m.get(k)), put: async (k, v) => { m.set(k, structuredClone(v)); } }; };

test('cola #8378: valida tecla, fila y acción', () => {
  assert.deepEqual(validarOrden({ col: 7, fila: 3, pagina: 'p1' }).orden, { accion: 'pulsar', pagina: 'p1', confirmar: false, col: 7, fila: 3 });
  assert.equal(validarOrden({ col: 8, fila: 0 }).error, 'col');
  assert.equal(validarOrden({ col: 0, fila: 4 }).error, 'fila');
  assert.equal(validarOrden({ col: 0, fila: 0, accion: 'borrar' }).error, 'accion');
  assert.deepEqual(validarOrden({ accion: 'despertar' }).orden, { accion: 'despertar', pagina: '', confirmar: false });
  assert.equal(validarOrden([]).error, 'cuerpo');
});

test('cola #8378: gemelo encola, el puente recoge una sola vez y acusa', async () => {
  const s = memoria();
  const e = await encolar(s, { col: 2, fila: 1, pagina: 'pg', confirmar: true }, 'quien@admira', 1000);
  assert.equal(e.status, 202);
  const r1 = await recoger(s, 1500);
  assert.equal(r1.cuerpo.ordenes.length, 1);
  assert.equal(r1.cuerpo.ordenes[0].usuario, undefined, 'el puente no recibe el correo');
  assert.equal(r1.cuerpo.ordenes[0].confirmar, true);
  assert.equal((await recoger(s, 1600)).cuerpo.ordenes.length, 0, 'no se entrega dos veces');
  assert.equal((await acusar(s, { id: e.cuerpo.id, estado: 'executed', detalle: 'web :4751' }, 1700)).status, 200);
  assert.equal((await acusar(s, { id: e.cuerpo.id, estado: 'failed' }, 1800)).status, 409);
  const c = await consultar(s, e.cuerpo.id, 1900);
  assert.equal(c.cuerpo.orden.estado, 'executed');
  assert.equal(c.cuerpo.orden.usuario, undefined);
});

test('cola #8378: lo que nadie recoge caduca y ya no se ejecuta', async () => {
  const s = memoria();
  const e = await encolar(s, { col: 0, fila: 0 }, 'u', 0);
  assert.equal((await recoger(s, CADUCA_MS + 1)).cuerpo.ordenes.length, 0);
  assert.equal((await consultar(s, e.cuerpo.id, CADUCA_MS + 2)).cuerpo.orden.estado, 'caducado');
  assert.equal((await acusar(s, { id: 'nada', estado: 'executed' })).status, 404);
  assert.equal((await acusar(s, { id: e.cuerpo.id, estado: 'raro' })).status, 400);
});
