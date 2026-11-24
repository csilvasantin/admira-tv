import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { cleanOverlay } from './functions/api/_overlay.js';
const canal = readFileSync(new URL('./canal.html', import.meta.url), 'utf8');
test('capa de precio: el player ingiere overlay en cada sondeo y lo pinta encima del vídeo', () => {
  assert.match(canal, /try\{precioOvIngest\(raw\);\}catch\(_\)\{\}\n    const mapped=raw\.map/);
  assert.match(canal, /setInterval\(precioOvSync,250\)/);
  assert.match(canal, /#precioOv\{position:absolute/);
  assert.match(canal, /toLocaleString\('de-DE'/);
  assert.match(canal, /getElementById\('mupi'\)\|\|document\.body/);
});
test('cleanOverlay sanea precio/unidades y etiquetas', () => {
  assert.deepEqual(cleanOverlay({ precio: '65000', unidades: 35000 }), { plantilla: 'precio-unidades', precio: 65000, unidades: 35000, etiquetaPrecio: 'Tesla Model 3', etiquetaUnidades: 'Número de vehículos' });
  assert.equal(cleanOverlay({ precio: 'x', unidades: 1 }), null);
  assert.equal(cleanOverlay({ precio: -1, unidades: 1 }), null);
  assert.equal(cleanOverlay(null), null);
  assert.equal(cleanOverlay({ precio: 1, unidades: 2, etiquetaPrecio: '<b>x</b>' }).etiquetaPrecio, 'bx/b');
});
