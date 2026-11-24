import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const html = readFileSync(new URL('./canal.html', import.meta.url), 'utf8');
test('fastswap: la lista Por defecto se consulta cada 5 s', () => {
  assert.match(html, /setInterval\(loadDefaultDraft, 5000\)/);
  assert.doesNotMatch(html, /setInterval\(loadDefaultDraft, 30000\)/);
});
test('fastswap: si la pieza en antena sale de la lista, la nueva entra al estar en disco', () => {
  assert.match(html, /fastSwapArm\(\)/);
  assert.match(html, /function fastSwapCheck\(\)/);
  assert.match(html, /if\(_fastSwapId&&String\(it\.id\)===_fastSwapId\) fastSwapCheck\(\);/);
  assert.match(html, /function fastSwapBlocked\(\)\{ return !!\(PREVIEW\.on\|\|syncOn/);
});
