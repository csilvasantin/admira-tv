// AdmiraDesk · plugin del Stream Deck XL: pinta lo que dice el servidor y manda cada tecla a pulsar (sin lógica propia).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const { crearLanzadera, svgDataUrl, posDe } = createRequire(import.meta.url)('./bin/plugin.js');

const cara = (svg) => ({ ok: true, teclas: [{ pos: '0,0', svg }, { pos: '1,3', svg: '<svg>b</svg>' }] });

test('pinta cada tecla por su posición y no repite la misma imagen', async () => {
  const enviados = [], llamadas = [];
  const lz = crearLanzadera({ enviar: (m) => enviados.push(m), api: 'https://x/api/lanzadera/', claveMaquina: 'sc_k', registro: () => {},
    fetcher: async (url, init) => { llamadas.push([url, init.headers.Authorization]); return Response.json(cara('<svg>a</svg>')); } });
  lz.recibir({ event: 'willAppear', context: 'c1', payload: { coordinates: { column: 0, row: 0 } } });
  lz.recibir({ event: 'willAppear', context: 'c2', payload: { coordinates: { column: 1, row: 3 } } });
  await lz.cara(); await lz.cara();
  assert.deepEqual(llamadas[0], ['https://x/api/lanzadera/cara', 'Bearer sc_k']);
  assert.equal(enviados.length, 2);
  assert.deepEqual(enviados[0], { event: 'setImage', context: 'c1', payload: { image: svgDataUrl('<svg>a</svg>'), target: 0 } });
});

test('keyDown manda la posición a pulsar y pinta la respuesta; un error muestra la alerta', async () => {
  const enviados = []; let cuerpo = null, falla = false;
  const lz = crearLanzadera({ enviar: (m) => enviados.push(m), api: 'https://x/', claveMaquina: 'sc_k', registro: () => {},
    fetcher: async (url, init) => { cuerpo = init.body; return falla ? Response.json({ ok: false }, { status: 401 }) : Response.json({ ...cara('<svg>p</svg>'), respuesta: { resultado: 'hecho' }, ordenes: [] }); } });
  lz.recibir({ event: 'willAppear', context: 'c1', payload: { coordinates: { column: 0, row: 0 } } });
  await lz.recibir({ event: 'keyDown', context: 'c1' });
  assert.deepEqual(JSON.parse(cuerpo), { tecla: '0,0' });
  assert.equal(enviados.at(-1).payload.image, svgDataUrl('<svg>p</svg>'));
  falla = true; await lz.recibir({ event: 'keyDown', context: 'c1' });
  assert.deepEqual(enviados.at(-1), { event: 'showAlert', context: 'c1' });
  assert.equal(posDe({ column: 7, row: 3 }), '7,3'); assert.equal(posDe(null), null);
});

test('el manifiesto declara una sola acción y el plugin no lleva ni claves ni la configuración de teclas', async () => {
  const fs = await import('node:fs');
  const man = JSON.parse(fs.readFileSync(new URL('./manifest.json', import.meta.url)));
  assert.deepEqual(man.Actions.map((a) => a.UUID), ['com.admira.admiradesk.tecla']);
  const src = fs.readFileSync(new URL('./bin/plugin.js', import.meta.url), 'utf8');
  assert.doesNotMatch(src, /sc_[a-f0-9]{64}/i);
  assert.doesNotMatch(src, /"paginas"|Show Control|Encender/, 'las teclas vienen del servidor (lanzadera.json), no del plugin');
});
