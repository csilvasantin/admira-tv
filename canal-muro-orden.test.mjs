// muralat-<N>-<T>-<col>-<cols>: muro extendido por orden (demo «Contenido autónomo», Carlos 16-dic-2026).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const canal = await readFile(new URL('./canal.html', import.meta.url), 'utf8');

test('el canal acepta muralat y lo programa como playat (misma hora común)', () => {
  assert.ok(canal.includes("if(cmd.startsWith('muralat-')) return scheduleMuroPlayback(cmd);"));
  assert.ok(canal.includes("scheduleStockPlayback('playat-'+m[1]+'-'+m[2])"));
  const re = /^muralat-([1-9]\d{0,5})-(\d{13})-([0-7])-([1-8])$/;
  assert.ok(re.test('muralat-2203-1797410000000-0-2'));
  assert.ok(!re.test('muralat-2203-1797410000000-0'));
});

test('el recorte usa el mural extendido existente y se quita con otra orden de contenido', () => {
  assert.ok(canal.includes("stage.classList.toggle('extended-tile',on)"));
  assert.ok(canal.includes("if(/^(?:playat-|loop\\d+|play\\d*|generico|volver-generico)/.test(cmd)) muroClear();"));
  assert.ok(canal.includes('sdLockClear(); muroClear();'));
  assert.match(canal, /function muroRestore()/);
});
