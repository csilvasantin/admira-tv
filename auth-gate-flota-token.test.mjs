// Encargo #8073: los paneles leen la flota (api.admira.store/signage/screens|now) con el token de su sesión;
// el resto de peticiones no se tocan y sin token la lectura sale igual.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('./auth-gate.js', import.meta.url), 'utf8');
const bloque = src.slice(src.indexOf('  (function () {\n    var f0 = window.fetch;'), src.indexOf('  // ===== CONFIG ====='));

function monta(respuestaToken) {
  const vistas = [];
  const fetch0 = async (url, init = {}) => {
    vistas.push({ url: String(url), auth: new Headers(init.headers || {}).get('Authorization') });
    if (String(url) === '/auth/api-token') return respuestaToken();
    return new Response('{}');
  };
  const ctx = vm.createContext({ Headers, Response, Promise, Date, Object, String, Number, Math });
  ctx.window = ctx; ctx.window.fetch = fetch0;
  vm.runInContext(bloque, ctx);
  return { f: ctx.window.fetch, vistas };
}
const exp = () => Math.floor(Date.now() / 1000) + 900;

test('las lecturas de flota llevan el token, que se pide una vez', async () => {
  const { f, vistas } = monta(() => Response.json({ ok: true, token: 'tok-1', exp: exp() }));
  await f('https://api.admira.store/signage/screens', { cache: 'no-store' });
  await f('https://api.admira.store/signage/now?screen=x');
  const flota = vistas.filter((v) => v.url.startsWith('https://api.admira.store'));
  assert.deepEqual(flota.map((v) => v.auth), ['Bearer tok-1', 'Bearer tok-1']);
  assert.equal(vistas.filter((v) => v.url === '/auth/api-token').length, 1);
});

test('otras peticiones, escrituras y la flota sin token no se tocan', async () => {
  const { f, vistas } = monta(() => new Response('{}', { status: 401 }));
  await f('https://api.admira.store/stock/list?limit=1');
  await f('https://api.admira.store/signage/now', { method: 'POST', body: '{}' });
  await f('https://api.admira.store/signage/screens');
  assert.ok(vistas.every((v) => !v.auth));
  assert.equal(vistas.filter((v) => v.url === '/auth/api-token').length, 1, 'sólo la lectura de flota lo intenta');
});
