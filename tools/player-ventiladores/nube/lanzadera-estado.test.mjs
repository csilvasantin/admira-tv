import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { lanzaderaEstado } from './lanzadera-estado.mjs';

const memoria = () => { const m = new Map(); return { get: async (k) => m.get(k), put: async (k, v) => { m.set(k, structuredClone(v)); } }; };

test('lanzadera: compare-and-set por revisión', async () => {
  const s = memoria();
  assert.deepEqual((await lanzaderaEstado(s, 'GET')).cuerpo, { ok: true, estado: null, rev: 0 });
  assert.equal((await lanzaderaEstado(s, 'PUT', { estado: { pagina: 'inicio' }, rev: 0 })).cuerpo.rev, 1);
  const viejo = await lanzaderaEstado(s, 'PUT', { estado: { pagina: 'show' }, rev: 0 });
  assert.equal(viejo.status, 409);
  assert.equal((await lanzaderaEstado(s, 'GET')).cuerpo.estado.pagina, 'inicio');
  assert.equal((await lanzaderaEstado(s, 'PUT', { estado: [], rev: 1 })).status, 400);
  assert.equal((await lanzaderaEstado(s, 'DELETE')).status, 405);
});

test('lanzadera: la nube acepta Bearer de máquina o X-Proxy-Key solo en /lanzadera/', () => {
  const w = readFileSync(new URL('./worker.mjs', import.meta.url), 'utf8');
  assert.match(w, /startsWith\('\/lanzadera\/'\) \? bearer \|\| proxy : maquina \? bearer : proxy/);
  assert.match(w, /\/lanzadera\/estado/);
});
