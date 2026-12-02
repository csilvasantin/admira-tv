import test from 'node:test';
import assert from 'node:assert/strict';
import { scriptLimpieza, esFalloDeDevTools, cerrarChromesHuerfanos } from './huerfanos.mjs';

test('el script solo apunta a chrome.exe con la carpeta de perfiles del player', () => {
  const s = scriptLimpieza("C:\\Users\\x\\AppData\\Local\\AdmiraVentiladores\\perfiles");
  assert.match(s, /Name='chrome\.exe'/);
  assert.match(s, /CommandLine\.Contains\(\$r\)/);
  assert.ok(s.includes("$r='C:\\Users\\x\\AppData\\Local\\AdmiraVentiladores\\perfiles'"));
  assert.doesNotMatch(s, /node\.exe/);
});
test('las comillas de la ruta no rompen el script', () => {
  assert.ok(scriptLimpieza("C:\\O'Brien\\perfiles").includes("$r='C:\\O''Brien\\perfiles'"));
});
test('solo actúa ante el fallo de DevTools', () => {
  assert.ok(esFalloDeDevTools(new Error('Chrome no abrió el puerto de DevTools')));
  assert.ok(!esFalloDeDevTools(new Error('USB desconectado')));
});
test('fuera de Windows no hace nada; en Windows cuenta los PID cerrados', async () => {
  assert.equal(await cerrarChromesHuerfanos('/x', { plataforma: 'linux', ejecutar: () => assert.fail('no debe ejecutar') }), 0);
  const n = await cerrarChromesHuerfanos('C:\\p', { plataforma: 'win32', ejecutar: (c, a, o, cb) => cb(null, '123\r\n456\r\n') });
  assert.equal(n, 2);
  assert.equal(await cerrarChromesHuerfanos('C:\\p', { plataforma: 'win32', ejecutar: (c, a, o, cb) => cb(new Error('x')) }), 0);
});
