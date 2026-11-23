// Pared de aparatos: geometría en mm, recorte por aparato y /api/wall.
import assert from 'node:assert/strict';
import test from 'node:test';
import { WALLS, defaultWallMode, layerFrame, resolveWall, sliceFor, sourceRect, wallBox, wallOf, wallsOf } from './assets/wall.mjs';
import { onRequestGet, onRequestPost } from './functions/api/wall.js';

test('la pared trío envuelve las tres pantallas y cada una sabe a qué pared pertenece', () => {
  assert.deepEqual(wallBox(WALLS.trio), { w: 288, h: 152 });
  assert.equal(wallOf('samsung-fold'), 'trio');
  assert.equal(wallOf('iphone-pro-max'), 'trio');
  assert.equal(wallOf('macstudio-1'), null);
});

test('en extendido una composición 16:9 cubre la pared y cada aparato recibe su trozo contiguo', () => {
  const fold = sliceFor(WALLS.trio, 'samsung-fold', 1920, 1080);
  const phone = sliceFor(WALLS.trio, 'iphone-pro-max', 1920, 1080);
  const watch = sliceFor(WALLS.trio, 'apple-watch-ultra', 1920, 1080);
  // cover: 288 mm de ancho → escala 0,15 mm/px; el vídeo mide 288 × 162 mm, centrado en 152 de alto (recorta 5 mm arriba y abajo)
  assert.ok(Math.abs(fold.w - 143 / 288) < 1e-9 && Math.abs(fold.h - 152 / 162) < 1e-9);
  assert.ok(Math.abs(fold.x - 145 / 288) < 1e-9 && Math.abs(fold.y - 5 / 162) < 1e-9);
  assert.ok(phone.x + phone.w <= fold.x + 1e-9, 'el iPhone queda a la izquierda del Fold');
  assert.ok(watch.x + watch.w <= phone.x + 1e-9, 'el reloj a la izquierda del iPhone');
  assert.ok(Math.abs((watch.y + watch.h) - (fold.y + fold.h)) < 1e-9, 'alineados por abajo');
  const frame = layerFrame(fold, 1668, 1504);
  assert.ok(Math.abs(frame.w - 1668 / fold.w) < 1e-6 && Math.abs(frame.x + fold.x * frame.w) < 1e-6);
  assert.deepEqual(sourceRect(null, 100, 50), { x: 0, y: 0, w: 100, h: 50 });
  assert.equal(sliceFor(WALLS.trio, 'nevera', 1920, 1080), null);
});

function fakeDb() {
  const rows = new Map();
  const statement = (sql, args = []) => ({ bind: (...b) => statement(sql, b), first: async () => { const r = rows.get(args[0]); return r ? { payload: r } : null; }, run: async () => { if (/INSERT/.test(sql)) rows.set(args[0], args[2]); } });
  return { prepare: sql => statement(sql), batch: async s => { for (const x of s) await x.run(); } };
}
const env = db => ({ PROGRAMACION_DB: db, ACCESS: { get: async key => key.startsWith('admira-tv:auth:session:') ? JSON.stringify({ email: 'csilva@admira.com', expiresAt: Date.now() + 60000 }) : null } });

test('/api/wall: por defecto cada uno a lo suyo; con sesión se cambia a sync o extended y los players lo leen', async () => {
  const db = fakeDb();
  const get = () => onRequestGet({ request: new Request('https://admira.tv/api/wall?group=trio'), env: env(db) });
  let wall = await (await get()).json();
  assert.equal(wall.mode, 'own');
  assert.equal(wall.screen, 'trio');
  assert.deepEqual(wall.box, { w: 288, h: 152 });
  const post = (body, headers = {}) => onRequestPost({ request: new Request('https://admira.tv/api/wall', { method: 'POST', headers, body: JSON.stringify(body) }), env: env(db) });
  assert.equal((await post({ group: 'trio', mode: 'sync' })).status, 403);
  const headers = { Origin: 'https://admira.tv', Cookie: '__Host-atv_session=abc' };
  assert.equal((await post({ group: 'trio', mode: 'raro' }, headers)).status, 400);
  assert.equal((await post({ group: 'trio', mode: 'extended' }, headers)).status, 202);
  wall = await (await get()).json();
  assert.equal(wall.mode, 'extended');
  assert.equal((await onRequestGet({ request: new Request('https://admira.tv/api/wall?group=nevera'), env: env(db) })).status, 404);
});


test('el espejo iPhone·Galleon comparte la playlist del iPhone y no altera el recorte del Fold', () => {
  assert.equal(WALLS['iphone-galleon'].screen, 'iphone-pro-max');
  assert.deepEqual(wallsOf('iphone-pro-max'), ['trio', 'iphone-galleon']);
  assert.equal(wallOf('iphone-pro-max'), 'trio', 'wallOf sigue siendo la primera pared (el mural)');
  assert.equal(wallOf('corsair-galleon-100'), 'iphone-galleon');
  assert.deepEqual(wallsOf('corsair-galleon-100'), ['iphone-galleon']);
  assert.equal(defaultWallMode('iphone-galleon'), 'sync');
  assert.equal(defaultWallMode('trio'), 'own');
  const fold = sliceFor(WALLS.trio, 'samsung-fold', 1920, 1080);
  assert.ok(Math.abs(fold.w - 143 / 288) < 1e-9 && Math.abs(fold.x - 145 / 288) < 1e-9);
  assert.deepEqual(wallBox(WALLS.trio), { w: 288, h: 152 });
  const modes = { trio: 'extended', 'iphone-galleon': 'sync' };
  assert.deepEqual(resolveWall('iphone-pro-max', g => modes[g]), { group: 'iphone-galleon', mode: 'sync' });
  assert.deepEqual(resolveWall('samsung-fold', g => modes[g]), { group: 'trio', mode: 'extended' });
  assert.deepEqual(resolveWall('corsair-galleon-100', g => modes[g]), { group: 'iphone-galleon', mode: 'sync' });
  assert.deepEqual(resolveWall('iphone-pro-max', () => 'own'), { group: 'trio', mode: 'own' });
  assert.equal(resolveWall('nevera'), null);
});

test('/api/wall?screen= resuelve el espejo del iPhone sin cambiar el mural del Fold', async () => {
  const db = fakeDb();
  const envFor = db => env(db);
  const headers = { Origin: 'https://admira.tv', Cookie: '__Host-atv_session=abc' };
  const post = (body) => onRequestPost({ request: new Request('https://admira.tv/api/wall', { method: 'POST', headers, body: JSON.stringify(body) }), env: envFor(db) });
  assert.equal((await post({ group: 'trio', mode: 'extended' })).status, 202);
  const phone = await (await onRequestGet({ request: new Request('https://admira.tv/api/wall?screen=iphone-pro-max'), env: envFor(db) })).json();
  assert.equal(phone.group, 'iphone-galleon');
  assert.equal(phone.mode, 'sync');
  assert.equal(phone.screen, 'iphone-pro-max');
  const fold = await (await onRequestGet({ request: new Request('https://admira.tv/api/wall?screen=samsung-fold'), env: envFor(db) })).json();
  assert.equal(fold.group, 'trio');
  assert.equal(fold.mode, 'extended');
  const galleon = await (await onRequestGet({ request: new Request('https://admira.tv/api/wall?screen=corsair-galleon-100'), env: envFor(db) })).json();
  assert.equal(galleon.group, 'iphone-galleon');
  assert.equal(galleon.mode, 'sync');
  assert.equal(galleon.screen, 'iphone-pro-max');
  const missing = await onRequestGet({ request: new Request('https://admira.tv/api/wall?screen=nevera'), env: envFor(db) });
  assert.equal(missing.status, 404);
  const byGroup = await (await onRequestGet({ request: new Request('https://admira.tv/api/wall?group=iphone-galleon'), env: envFor(db) })).json();
  assert.equal(byGroup.mode, 'sync');
  // Si se apaga el espejo, el iPhone vuelve al mural.
  assert.equal((await post({ group: 'iphone-galleon', mode: 'own' })).status, 202);
  const back = await (await onRequestGet({ request: new Request('https://admira.tv/api/wall?screen=iphone-pro-max'), env: envFor(db) })).json();
  assert.equal(back.group, 'trio');
  assert.equal(back.mode, 'extended');
});
