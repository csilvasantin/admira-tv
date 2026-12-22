import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizarPrevio, guardarPrevio, resumenPrevio, resumenTodos, tipoImagen, VIEJO_MS, FUERA_MS, MAX_PREVIO_B64 } from './streamdeck-previo.mjs';

const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4, 5, 6]).toString('base64');

test('tipo de imagen: solo JPEG o WebP', () => {
  assert.equal(tipoImagen(JPEG), 'image/jpeg');
  assert.equal(tipoImagen(Buffer.from('RIFF\0\0\0\0WEBPVP8 ').toString('base64')), 'image/webp');
  assert.equal(tipoImagen(Buffer.from('<svg>').toString('base64')), '');
  assert.equal(tipoImagen(Buffer.from([0x89, 0x50, 0x4e, 0x47]).toString('base64')), '');
});

test('un equipo solo sube previos de SUS pantallas (02 no puede firmar el 03; 01 sí el 01V)', () => {
  assert.equal(normalizarPrevio({ pantalla: '03', estado: 'minimizado' }, 1, '02').error, 'equipo');
  assert.equal(normalizarPrevio({ pantalla: '01V', estado: 'vivo', imagenB64: JPEG }, 1, '01').ok, true);
  assert.equal(normalizarPrevio({ pantalla: '05V', estado: 'vivo', imagenB64: JPEG }, 1, '05').ok, true);
  assert.equal(normalizarPrevio({ pantalla: '05V', estado: 'vivo', imagenB64: JPEG }, 1, '01').error, 'equipo');
  assert.equal(normalizarPrevio({ pantalla: '07', estado: 'vivo', imagenB64: JPEG }, 1).error, 'pantalla');
});

test('validación de estado e imagen', () => {
  assert.equal(normalizarPrevio({ pantalla: '01', estado: 'vivo' }).error, 'vivo_sin_imagen');
  assert.equal(normalizarPrevio({ pantalla: '01', estado: 'minimizado', imagenB64: JPEG }).error, 'imagen_sin_vivo');
  assert.equal(normalizarPrevio({ pantalla: '01', estado: 'raro' }).error, 'estado');
  assert.equal(normalizarPrevio({ pantalla: '01', estado: 'vivo', imagenB64: '/9j/' + 'A'.repeat(MAX_PREVIO_B64) }).error, 'too_large');
  assert.equal(normalizarPrevio(null).error, 'cuerpo');
  const r = normalizarPrevio({ pantalla: '02', estado: 'sin_player', titulo: 'x'.repeat(200) }, 5);
  assert.equal(r.ok, true); assert.equal(r.previo.titulo.length, 80); assert.equal(r.previo.recibido, 5);
});

test('solo se guarda el último fotograma; sin imagen nueva la vieja no pasa por viva', async () => {
  const m = new Map();
  await guardarPrevio(m, normalizarPrevio({ pantalla: '03', estado: 'vivo', imagenB64: JPEG }, 1000).previo);
  assert.equal(m.size, 1);
  assert.equal(resumenPrevio(m.get('03'), 1000 + 3000).semaforo, 'verde');
  // Llega «minimizado» sin imagen: amarillo, aunque quede la última imagen en memoria.
  await guardarPrevio(m, normalizarPrevio({ pantalla: '03', estado: 'minimizado' }, 5000).previo);
  const r = resumenPrevio(m.get('03'), 6000);
  assert.equal(r.semaforo, 'amarillo'); assert.equal(r.estado, 'minimizado'); assert.equal(r.vivo, false);
  assert.equal(m.size, 1);
});

test('imagen de más de 15 s = «imagen_vieja» (amarillo); equipo callado 1 min = rojo', async () => {
  const m = new Map();
  await guardarPrevio(m, normalizarPrevio({ pantalla: '05', estado: 'vivo', imagenB64: JPEG }, 0).previo);
  assert.equal(resumenPrevio(m.get('05'), VIEJO_MS).semaforo, 'verde');
  const v = resumenPrevio(m.get('05'), VIEJO_MS + 1);
  assert.equal(v.estado, 'imagen_vieja'); assert.equal(v.semaforo, 'amarillo'); assert.equal(v.vivo, false);
  const f = resumenPrevio(m.get('05'), FUERA_MS + 1);
  assert.equal(f.semaforo, 'rojo'); assert.equal(f.estado, 'fuera_de_linea');
  assert.deepEqual(Object.keys(resumenTodos(m, 0)), ['01', '02', '03', '04', '05', '01V', '05V']);
  assert.equal(resumenTodos(m, 0)['04'].semaforo, 'rojo');
});
