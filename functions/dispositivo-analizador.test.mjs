import test from 'node:test';
import assert from 'node:assert/strict';
import { onRequestPost as entrar, DESTINO } from './auth/dispositivo.js';
import { readDeviceSession, DEVICE_COOKIE } from './_dispositivo-analizador.js';
import { readSession } from './_auth-session.js';
import { guardaPanel } from './_panel-gate.js';
import { onRequestPost as latido } from './videoanalytics/api/analisis-latido.js';
import { onRequest as camara } from './videoanalytics/api/camara-puerta/[[ruta]].js';

const KEY = 'k'.repeat(20) + 'Z9-xY_' + 'q'.repeat(20);
function kv() { const m = new Map(); return { m, get: async k => m.get(k) ?? null, put: async (k, v) => { m.set(k, v); }, delete: async k => { m.delete(k); } }; }
const envOf = (extra = {}) => ({ ACCESS: kv(), XTORE_ANALIZADOR_KEY: KEY, ...extra });
const form = body => new Request('https://admira.tv/auth/dispositivo', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', origin: 'null' }, body });
async function login(env) {
  const r = await entrar({ request: form('clave=' + encodeURIComponent(KEY)), env });
  assert.equal(r.status, 303);
  assert.equal(r.headers.get('location'), DESTINO);
  const c = r.headers.get('set-cookie');
  assert.match(c, /HttpOnly/); assert.match(c, /Secure/); assert.match(c, /SameSite=Lax/);
  assert.ok(!c.includes(KEY));
  return c.split(';')[0];
}

test('clave mala, ausente o sin configurar: sin cookie', async () => {
  const env = envOf();
  assert.equal((await entrar({ request: form('clave=' + 'x'.repeat(46)), env })).status, 403);
  assert.equal((await entrar({ request: form(''), env })).status, 403);
  assert.equal((await entrar({ request: form('clave=' + KEY), env: { ACCESS: kv() } })).status, 503);
  assert.equal((await entrar({ request: new Request('https://admira.tv/auth/dispositivo', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' }), env })).status, 415);
  assert.equal(env.ACCESS.m.size, 0);
});

test('la cookie del dispositivo no es una sesión de persona', async () => {
  const env = envOf();
  const cookie = await login(env);
  const req = new Request('https://admira.tv/x', { headers: { Cookie: cookie } });
  assert.equal(await readSession(req, env), null);
  assert.ok(await readDeviceSession(req, env));
});

test('revocar o rotar el secreto corta la sesión ya emitida', async () => {
  const env = envOf();
  const cookie = await login(env);
  const req = new Request('https://admira.tv/x', { headers: { Cookie: cookie } });
  assert.equal(await readDeviceSession(req, { ...env, XTORE_ANALIZADOR_KEY: 'n'.repeat(40) }), null);
  assert.equal(await readDeviceSession(req, { ACCESS: env.ACCESS }), null);
});

test('caduca y el latido la renueva', async () => {
  const env = envOf();
  const cookie = await login(env);
  const req = new Request('https://admira.tv/x', { headers: { Cookie: cookie } });
  const now = Date.now();
  assert.equal(await readDeviceSession(req, env, { now: now + 25 * 3600e3 }), null);
  const renewed = await readDeviceSession(req, env, { now: now + 13 * 3600e3, renew: true });
  assert.equal(renewed.renewed, true);
  assert.ok(await readDeviceSession(req, env, { now: now + 30 * 3600e3 }));
});

test('verja: abre solo el árbol del analizador', async () => {
  const env = envOf();
  const cookie = await login(env);
  const get = p => new Request('https://admira.tv' + p, { headers: { Cookie: cookie } });
  assert.equal(await guardaPanel(get('/videoanalytics/xtore/'), env), null);
  assert.equal(await guardaPanel(get('/videoanalytics/xtore/xtore.mjs'), env), null);
  assert.equal((await guardaPanel(get('/cms/'), env)).status, 401);
  assert.equal((await guardaPanel(get('/users/'), env)).status, 401);
});

test('latido con dispositivo: 200; sin cookie: 401', async () => {
  const runs = [];
  const db = { prepare: sql => ({ run: async () => { runs.push(sql); }, bind: () => ({ run: async () => { runs.push(sql); } }) }) };
  const env = envOf({ VIDEO_ANALYTICS_DB: db });
  const cookie = await login(env);
  const now = Date.now();
  const mk = c => new Request('https://admira.tv/videoanalytics/api/analisis-latido', { method: 'POST', headers: { origin: 'https://admira.tv', 'content-type': 'application/json', ...(c ? { Cookie: c } : {}) }, body: JSON.stringify({ state: 'analizando', startedAt: now - 1000, observedAt: now }) });
  assert.equal((await latido({ request: mk(cookie), env })).status, 200);
  assert.equal((await latido({ request: mk(''), env })).status, 401);
});

test('camara-puerta: dispositivo pasa la autorización (sin hub configurado → 503, no 401)', async () => {
  const env = envOf();
  const cookie = await login(env);
  const req = new Request('https://admira.tv/videoanalytics/api/camara-puerta/estado', { headers: { Cookie: cookie } });
  assert.equal((await camara({ request: req, env, params: { ruta: ['estado'] } })).status, 503);
  const anon = new Request('https://admira.tv/videoanalytics/api/camara-puerta/estado');
  assert.equal((await camara({ request: anon, env, params: { ruta: ['estado'] } })).status, 401);
});

test('GET /auth/dispositivo: página con script fijado por hash y sin clave dentro', async () => {
  const { onRequestGet, SCRIPT } = await import('./auth/dispositivo.js');
  const r = await onRequestGet();
  const html = await r.text();
  assert.ok(html.includes(SCRIPT));
  const csp = r.headers.get('content-security-policy');
  const { createHash } = await import('node:crypto');
  assert.ok(csp.includes("'sha256-" + createHash('sha256').update(SCRIPT).digest('base64') + "'"));
  assert.ok(!csp.includes('unsafe-inline') || /style-src 'unsafe-inline'/.test(csp));
});

test('POST vía fetch (x-dispositivo) devuelve JSON con destino y cookie', async () => {
  const env = envOf();
  const r = await entrar({ request: new Request('https://admira.tv/auth/dispositivo', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', 'x-dispositivo': '1' }, body: 'clave=' + KEY }), env });
  assert.equal(r.status, 200);
  assert.equal((await r.json()).destino, DESTINO);
  assert.match(r.headers.get('set-cookie'), /__Host-atv_analizador=/);
});
