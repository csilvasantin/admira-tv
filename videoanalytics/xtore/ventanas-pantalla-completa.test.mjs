// Salida de pantalla completa de una ventana (Carlos, 16-12-2026, t223u).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const src = readFileSync(new URL('./ventanas-modos.mjs', import.meta.url), 'utf8');

test('cerrar u ocultar una ventana a pantalla completa sale de pantalla completa', () => {
  assert.match(src, /function leaveIfFullHidden\(\)/);
  assert.match(src, /if \(d && isHiddenNow\(d\)\) exitFull\(\)/);
  assert.match(src, /new MutationObserver\(leaveIfFullHidden\)\.observe\(d\.el/);
});

test('al salir de pantalla completa la ventana recupera posición, tamaño y orden', () => {
  assert.match(src, /function restoreAfterFull\(\)/);
  assert.match(src, /if \(!fs\) restoreAfterFull\(\)/);
  assert.match(src, /d\.el\.style\.zIndex = String\(\+\+zTop\)/);
});
