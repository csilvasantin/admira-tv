// /api/apple-watch-state: órdenes del gemelo (sesión) y telemetría del reloj físico (reenviada a la flota).
import assert from 'node:assert/strict';
import test from 'node:test';
import { onRequestGet, onRequestPost } from './functions/api/apple-watch-state.js';
import { onRequestGet as deviceGet, onRequestPost as devicePost } from './functions/api/device-state.js';

function fakeDb() {
  const rows = new Map();
  const statement = (sql, args = []) => ({
    bind: (...bound) => statement(sql, bound),
    first: async () => {
      if (!rows.size && /SELECT/.test(sql)) throw new Error('D1_ERROR: no such table: apple_watch_state');
      const row = rows.get(args[0]);
      return row ? { payload: row } : null;
    },
    run: async () => {
      if (/INSERT/.test(sql)) rows.set(args[0], args[2]);
      return { success: true };
    },
  });
  return { rows, prepare: sql => statement(sql), batch: async statements => { for (const s of statements) await s.run(); } };
}

const owner = 'csilva@admira.com';
function env(db) {
  return { PROGRAMACION_DB: db, ACCESS: { get: async key => key.startsWith('admira-tv:auth:session:') ? JSON.stringify({ email: owner, expiresAt: Date.now() + 60000 }) : null } };
}
const post = (body, headers = {}) => new Request('https://admira.tv/api/apple-watch-state', { method: 'POST', headers, body: JSON.stringify(body) });

test('sin tabla todavía el GET responde vacío', async () => {
  const response = await onRequestGet({ env: env(fakeDb()) });
  assert.deepEqual(await response.json(), { state: null, command: null });
});

test('una orden exige mismo origen y sesión; aceptada, queda vigente 30 s para el reloj', async () => {
  const db = fakeDb();
  assert.equal((await onRequestPost({ request: post({ action: 'next' }), env: env(db) })).status, 403);
  const headers = { Origin: 'https://admira.tv', Cookie: '__Host-atv_session=abc' };
  assert.equal((await onRequestPost({ request: post({ action: 'next' }, { Origin: 'https://admira.tv' }), env: env(db) })).status, 401);
  assert.equal((await onRequestPost({ request: post({ action: 'mute' }, headers), env: env(db) })).status, 400);
  const accepted = await onRequestPost({ request: post({ action: 'next' }, headers), env: env(db) });
  assert.equal(accepted.status, 202);
  const { nonce } = await accepted.json();
  assert.match(nonce, /^[0-9a-f-]{36}$/);
  const read = await (await onRequestGet({ env: env(db) })).json();
  assert.equal(read.command.action, 'next');
  assert.equal(read.command.nonce, nonce);
  assert.equal(read.state, null);
});

test('la telemetría del reloj sólo se guarda si la flota acepta el latido, y devuelve la orden pendiente', async () => {
  const db = fakeDb();
  const calls = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => { calls.push({ url, body: JSON.parse(init.body) }); return Response.json({ ok: true }); };
  try {
    const headers = { Origin: 'https://admira.tv', Cookie: '__Host-atv_session=abc' };
    const { nonce } = await (await onRequestPost({ request: post({ action: 'toggle' }, headers), env: env(db) })).json();
    const beat = { screen: 'apple-watch-ultra', producer: 'apple-watch-native', role: 'apple-watch', ack: null,
      item: { id: '1795', title: 'Pieza', playback: { paused: false, at: Date.now() }, playlist: { index: 1, total: 3 } }, device: { battery: { level: 0.5 } } };
    const first = await (await onRequestPost({ request: post(beat), env: env(db) })).json();
    assert.equal(first.ok, true);
    assert.equal(first.command.nonce, nonce, 'el reloj recibe la orden que aún no ha aplicado');
    assert.equal(calls[0].url, 'https://api.admira.store/signage/now');
    assert.equal(calls[0].body.screen, 'apple-watch-ultra');
    const second = await (await onRequestPost({ request: post({ ...beat, ack: nonce }), env: env(db) })).json();
    assert.equal(second.command, null, 'aplicada (ack), la orden ya no se repite');
    const read = await (await onRequestGet({ env: env(db) })).json();
    assert.equal(read.state.ack, nonce);
    assert.equal(read.state.index, 0);
    globalThis.fetch = async () => Response.json({ ok: false, error: 'conflict' }, { status: 409 });
    assert.equal((await onRequestPost({ request: post(beat), env: env(db) })).status, 409);
    assert.equal((await onRequestPost({ request: post({ ...beat, role: 'galleon' }), env: env(db) })).status, 403);
  } finally { globalThis.fetch = realFetch; }
});

test('/api/device-state sirve al iPhone Pro Max con sus propias ranuras y rechaza pantallas desconocidas', async () => {
  const db = fakeDb();
  const realFetch = globalThis.fetch;
  globalThis.fetch = async () => Response.json({ ok: true });
  try {
    const get = screen => deviceGet({ request: new Request('https://admira.tv/api/device-state?screen=' + screen), env: env(db) });
    assert.equal((await get('nevera')).status, 404);
    const headers = { Origin: 'https://admira.tv', Cookie: '__Host-atv_session=abc' };
    const order = await devicePost({ request: new Request('https://admira.tv/api/device-state', { method: 'POST', headers, body: JSON.stringify({ screen: 'iphone-pro-max', action: 'prev' }) }), env: env(db) });
    assert.equal(order.status, 202);
    const { nonce } = await order.json();
    assert.equal((await (await get('iphone-pro-max')).json()).command.nonce, nonce);
    assert.equal((await (await get('apple-watch-ultra')).json()).command, null, 'la orden del iPhone no llega al reloj');
    const beat = { screen: 'iphone-pro-max', producer: 'iphone-native', role: 'iphone', item: { id: '7', title: 'Pieza', playback: { paused: false, at: Date.now() }, playlist: { index: 1, total: 1 } } };
    const reply = await (await devicePost({ request: new Request('https://admira.tv/api/device-state', { method: 'POST', body: JSON.stringify(beat) }), env: env(db) })).json();
    assert.equal(reply.command.nonce, nonce);
    assert.equal((await (await get('iphone-pro-max')).json()).state.id, '7');
    assert.equal((await (await onRequestGet({ env: env(db) })).json()).state, null, 'el reloj sigue sin latido');
    assert.equal((await onRequestPost({ request: post(beat), env: env(db) })).status, 403, 'un latido de iPhone en la ruta del reloj no es telemetría ni orden');
  } finally { globalThis.fetch = realFetch; }
});
