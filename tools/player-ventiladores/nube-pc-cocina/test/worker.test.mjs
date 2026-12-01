import test from 'node:test';
import assert from 'node:assert/strict';
import worker, { Supercomputer, VERSION } from './worker.bundle.mjs';

function montar(env, indice) {
  const mapa = new Map(), espera = [];
  const ctx = { storage: { get: async k => structuredClone(mapa.get(k)), put: async (k, v) => { mapa.set(k, structuredClone(v)); } },
    waitUntil: p => espera.push(p), abort: () => { throw new Error('abort'); } };
  globalThis.fetch = async url => { assert.match(String(url), /stock\/index\.json/); return new Response(JSON.stringify(indice())); };
  const doo = new Supercomputer(ctx, env);
  const stubEnv = { ...env, MAQUINA_KEY: 'sc_k', PROXY_KEY: 'px', SUPERCOMPUTER: { idFromName: n => n, get: () => ({ fetch: r => doo.fetch(r) }) } };
  return { mapa, espera, doo, llamar: (path, init = {}) => worker.fetch(new Request('https://w' + path, init), stubEnv) };
}
const maquina = (llamar, escena) => llamar('/maquina', { method: 'POST', headers: { authorization: 'Bearer sc_k' },
  body: JSON.stringify({ informe: { escena, revision: 1 }, miniaturas: {} }) });
const estado = async llamar => (await llamar('/estado', { headers: { 'x-proxy-key': 'px' } })).json();

test('apagado: el aviso del puente no lee el Stock ni cambia nada', async () => {
  const m = montar({ AUTOMATICO_TAGS: '0' }, () => { throw new Error('no debe leer'); });
  const r = await (await maquina(m.llamar, { modo: 'secuencia', piezas: ['1788881198640-0u7en4'] })).json();
  assert.equal(r.deseado.escena.modo, 'secuencia');
  assert.equal(m.espera.length, 0);
  const e = await estado(m.llamar);
  assert.equal(e.version, VERSION); assert.equal(e.tags, 'con-automatico'); assert.equal(e.luces, 'con-galahad');
  assert.equal(e.automatico.activo, false);
});

test('encendido: no dispara lo viejo; un superdirecto nuevo llega en el aviso siguiente', async () => {
  let items = [{ id: '1700000000000-viejo', type: 'video', url: 'https://x/v.mp4', tags: ['admiranext05', 'ventilador4'], createdAt: '2026-11-01T00:00:00Z' }];
  const m = montar({ AUTOMATICO_TAGS: '1' }, () => ({ builtAt: 'b', items }));
  await maquina(m.llamar, { modo: 'secuencia', piezas: ['1788881198640-0u7en4'] });
  await Promise.all(m.espera);
  let e = await estado(m.llamar);
  assert.equal(e.deseado.escena.modo, 'secuencia', 'encender no cambia la escena');
  assert.equal(e.automatico.activo, true); assert.ok(e.automatico.iniciado);
  items = items.concat({ id: '1796130000000-nuevo', type: 'image', url: 'https://x/i.jpg', tags: ['AdmiraNeXT05', 'ventilador', '3'], createdAt: '2026-12-01T12:00:00Z' });
  m.doo.revisado = 0;   // pasa el intervalo
  await maquina(m.llamar, { modo: 'secuencia' });
  await Promise.all(m.espera);
  const r = await (await maquina(m.llamar, { modo: 'secuencia' })).json();
  assert.equal(r.deseado.escena.modo, 'independiente');
  assert.deepEqual(r.deseado.escena.ids['3'], ['1796130000000-nuevo']);
  assert.deepEqual(r.deseado.escena.ids['4'], ['1788881198640-0u7en4'], 'el viejo #ventilador4 no se disparó');
  assert.equal(r.deseado.por, 'automatico-tags');
  e = await estado(m.llamar);
  assert.deepEqual(e.automatico.fijos, { 3: '1796130000000-nuevo' });
});

test('un índice roto no toca la escena y queda el error en /estado', async () => {
  const m = montar({ AUTOMATICO_TAGS: '1' }, () => ({ items: [] }));
  await maquina(m.llamar, { modo: 'secuencia', piezas: ['p-1'] });
  await Promise.all(m.espera);
  const e = await estado(m.llamar);
  assert.equal(e.deseado.escena.modo, 'secuencia');
  assert.match(e.automatico.error, /vacío/);
});

test('un DO con versión vieja se reinicia', async () => {
  const m = montar({}, () => ({ items: [] }));
  const r = await m.doo.fetch(new Request('https://w/estado', { headers: { 'x-supercomputer-version': '9999' } })).catch(e => e);
  assert.match(String(r.message || ''), /abort/);
});
