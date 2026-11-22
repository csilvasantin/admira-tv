import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { decodeGif } from './web/taza-gif.mjs';
import { gifFromFrames } from './web/gif-codec.js';

const asset = name => readFileSync(new URL('./web/' + name, import.meta.url));

test('decodifica las piezas 32×16 del player', () => {
  for (const [name, frames] of [['ident-32x16.gif', 1], ['mj-queen/mj-bad-32x16.gif', 30], ['mj-queen/queen-dsmn-32x16.gif', 30]]) {
    const gif = decodeGif(asset(name));
    assert.deepEqual([gif.width, gif.height, gif.frames.length], [32, 16, frames], name);
    assert.equal(gif.frames[0].rgba.length, 32 * 16 * 4);
  }
});

test('recupera los píxeles que escribe el códec del player', () => {
  const rgb = new Uint8Array(32 * 16 * 3);
  rgb.set([252, 252, 255], (5 * 32 + 7) * 3);
  const gif = decodeGif(gifFromFrames(32, 16, [{ rgb, delay: 20 }, { rgb: new Uint8Array(32 * 16 * 3), delay: 20 }]));
  assert.equal(gif.frames.length, 2);
  const o = (5 * 32 + 7) * 4;
  assert.deepEqual([...gif.frames[0].rgba.subarray(o, o + 3)], [252, 252, 255]);
  assert.deepEqual([...gif.frames[1].rgba.subarray(o, o + 3)], [0, 0, 0]);
  assert.equal(gif.frames[0].rgba[0], 0);
});

test('rechaza lo que no es un GIF', () => assert.throws(() => decodeGif(new Uint8Array(20))));
