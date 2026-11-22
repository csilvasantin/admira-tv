// Estado cruzado entre un aparato físico con app nativa (Apple Watch Ultra, iPhone Pro Max) y su gemelo 3D.
// Misma mecánica para todos (misión «Apple Watch Ultra Digital Twin», ampliada al iPhone el 22-nov-2026):
//   GET  ?screen=… → {state, command}: telemetría del aparato (< 30 s) y la última orden del gemelo aún vigente.
//   POST (orden, mismo origen + sesión con permiso de reproductor): {screen, action: toggle|next|prev} → 202 {nonce}.
//   POST (telemetría, role del aparato): se reenvía a /signage/now (el latido en la flota, con su concesión de
//        productor) y, sólo si la flota lo acepta, se guarda para el gemelo. Trae `ack` con el nonce de la última
//        orden aplicada. Sin clave: el aparato no lleva secretos (como el Galleon).
// /api/apple-watch-state sigue existiendo como la misma función fijada al reloj (la app watchOS ya la usa).
import { accessFor, authHeaders, sessionEmail } from '../_auth-session.js';
import { COMMAND_TTL_MS, DEVICES, PHYSICAL_TTL_MS, telemetryOf, validCommand } from '../../assets/apple-watch-sync.mjs';

const reply = (data, status = 200) => Response.json(data, { status, headers: authHeaders() });
const FLEET = 'https://api.admira.store/signage/now';
// El reloj guarda en las ranuras históricas (state/command); cada aparato nuevo, en las suyas.
const slotFor = (screen, kind) => screen === 'apple-watch-ultra' ? kind : screen + ':' + kind;
export const knownDevice = screen => Object.hasOwn(DEVICES, String(screen || ''));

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

export async function readState({ env, screen }) {
  if (!knownDevice(screen)) return reply({ error: 'screen' }, 404);
  try {
    const [state, command] = await Promise.all([read(env.PROGRAMACION_DB, slotFor(screen, 'state')), read(env.PROGRAMACION_DB, slotFor(screen, 'command'))]);
    const now = Date.now();
    return reply({
      state: state && now - Number(state.received) < PHYSICAL_TTL_MS ? state : null,
      command: command && Number(command.expires) > now ? command : null,
    });
  } catch (error) {
    return String(error).includes('no such table') ? reply({ state: null, command: null }) : reply({ error: 'unavailable' }, 503);
  }
}

export async function writeState({ request, env, screen: fixed }) {
  const raw = await request.text();
  if (raw.length > 24000) return reply({ error: 'too_large' }, 413);
  let body;
  try { body = JSON.parse(raw); } catch { return reply({ error: 'invalid_json' }, 400); }
  const screen = fixed || String(body?.screen || new URL(request.url).searchParams.get('screen') || '');
  if (!knownDevice(screen)) return reply({ error: 'screen' }, 404);

  if (body?.role === DEVICES[screen].role) {
    const state = telemetryOf(body, Date.now(), screen);
    if (!state) return reply({ error: 'device' }, 400);
    const upstream = await fetch(FLEET, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: raw });
    if (!upstream.ok) return reply({ error: 'fleet' }, upstream.status);
    const accepted = await upstream.json().catch(() => null);
    if (accepted?.ok !== true) return reply({ error: 'fleet' }, 503);
    await write(env.PROGRAMACION_DB, slotFor(screen, 'state'), state);
    const command = await read(env.PROGRAMACION_DB, slotFor(screen, 'command')).catch(() => null);
    return reply({ ok: true, command: command && Number(command.expires) > Date.now() && command.nonce !== state.ack ? command : null });
  }

  if (request.headers.get('Origin') !== new URL(request.url).origin) return reply({ error: 'origin' }, 403);
  const email = await sessionEmail(request, env);
  if (!email) return reply({ error: 'login' }, 401);
  if (!(await accessFor(env, email, 'digitalsignage-player', false)).allowed) return reply({ error: 'access' }, 403);
  if (!validCommand(body)) return reply({ error: 'invalid_command' }, 400);
  const command = { nonce: crypto.randomUUID(), action: body.action, expires: Date.now() + COMMAND_TTL_MS };
  await write(env.PROGRAMACION_DB, slotFor(screen, 'command'), command);
  return reply({ accepted: true, nonce: command.nonce }, 202);
}

export function onRequestGet({ request, env }) {
  return readState({ env, screen: new URL(request.url).searchParams.get('screen') || 'apple-watch-ultra' });
}
export function onRequestPost({ request, env }) {
  return writeState({ request, env, screen: '' });
}
