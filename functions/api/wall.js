// Paredes de aparatos: modo compartido que los players consultan.
//   GET  ?group=trio|iphone-galleon → {group, mode: own|sync|extended, screen, devices, box, updatedAt}
//   GET  ?screen=<pantalla> → la pared que manda para esa pantalla (espejo sync preferido al mural extended).
//   POST (mismo origen + sesión con permiso de reproductor) {group, mode} → 202.
import { accessFor, authHeaders, sessionEmail } from '../_auth-session.js';
import { WALLS, defaultWallMode, resolveWall, validWallMode, wallBox, wallsOf } from '../../assets/wall.mjs';

const reply = (data, status = 200) => Response.json(data, { status, headers: authHeaders() });

async function read(db, slot) {
  const row = await db.prepare('SELECT payload FROM apple_watch_state WHERE slot = ?').bind(slot).first();
  return row ? JSON.parse(row.payload) : null;
}
function write(db, slot, payload) {
  return db.batch([
    db.prepare('CREATE TABLE IF NOT EXISTS apple_watch_state (slot TEXT PRIMARY KEY, at INTEGER NOT NULL, payload TEXT NOT NULL)'),
    db.prepare('INSERT OR REPLACE INTO apple_watch_state (slot, at, payload) VALUES (?, ?, ?)').bind(slot, Date.now(), JSON.stringify(payload)),
  ]);
}

export function describe(group, state) {
  const wall = WALLS[group];
  const stored = state?.mode && validWallMode(state.mode) ? state.mode : null;
  return { group, mode: stored || defaultWallMode(group), screen: wall.screen, devices: wall.devices, box: wallBox(wall), updatedAt: Number(state?.updatedAt) || 0 };
}

async function stateOf(env, group) {
  try {
    return await read(env.PROGRAMACION_DB, 'wall:' + group);
  } catch (error) {
    if (String(error).includes('no such table')) return null;
    throw error;
  }
}

export async function onRequestGet({ request, env }) {
  const params = new URL(request.url).searchParams;
  const requested = params.get('group');
  const screen = String(params.get('screen') || '').trim().toLowerCase();
  try {
    if (!requested && screen) {
      const groups = wallsOf(screen);
      if (!groups.length) return reply({ error: 'screen' }, 404);
      const states = {};
      for (const group of groups) states[group] = await stateOf(env, group);
      const chosen = resolveWall(screen, group => describe(group, states[group]).mode);
      return reply(describe(chosen.group, states[chosen.group]));
    }
    const group = requested || 'trio';
    if (!Object.hasOwn(WALLS, group)) return reply({ error: 'group' }, 404);
    return reply(describe(group, await stateOf(env, group)));
  } catch (_) {
    return reply({ error: 'unavailable' }, 503);
  }
}

export async function onRequestPost({ request, env }) {
  if (request.headers.get('Origin') !== new URL(request.url).origin) return reply({ error: 'origin' }, 403);
  const email = await sessionEmail(request, env);
  if (!email) return reply({ error: 'login' }, 401);
  if (!(await accessFor(env, email, 'digitalsignage-player', false)).allowed) return reply({ error: 'access' }, 403);
  let body;
  try { body = await request.json(); } catch { return reply({ error: 'invalid_json' }, 400); }
  const group = String(body?.group || 'trio');
  if (!Object.hasOwn(WALLS, group)) return reply({ error: 'group' }, 404);
  if (!validWallMode(body?.mode)) return reply({ error: 'invalid_mode' }, 400);
  const state = { mode: body.mode, updatedAt: Date.now(), by: email };
  await write(env.PROGRAMACION_DB, 'wall:' + group, state);
  return reply(describe(group, state), 202);
}
