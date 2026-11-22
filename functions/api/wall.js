// Pared de aparatos (reloj + iPhone + Fold): modo compartido que los tres players consultan (último hito de la misión
// «Apple Watch Ultra Digital Twin», 22-nov-2026).
//   GET  ?group=trio → {group, mode: own|sync|extended, screen: 'trio', devices, box, updatedAt}
//   POST (mismo origen + sesión con permiso de reproductor) {group, mode} → 202. Igual que las órdenes del gemelo.
import { accessFor, authHeaders, sessionEmail } from '../_auth-session.js';
import { WALLS, validWallMode, wallBox } from '../../assets/wall.mjs';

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
  return { group, mode: state?.mode && validWallMode(state.mode) ? state.mode : 'own', screen: wall.screen, devices: wall.devices, box: wallBox(wall), updatedAt: Number(state?.updatedAt) || 0 };
}

export async function onRequestGet({ request, env }) {
  const group = new URL(request.url).searchParams.get('group') || 'trio';
  if (!Object.hasOwn(WALLS, group)) return reply({ error: 'group' }, 404);
  try {
    return reply(describe(group, await read(env.PROGRAMACION_DB, 'wall:' + group)));
  } catch (error) {
    return String(error).includes('no such table') ? reply(describe(group, null)) : reply({ error: 'unavailable' }, 503);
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
