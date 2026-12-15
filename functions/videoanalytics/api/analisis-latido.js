import {accessFor, authHeaders, readSession} from '../../_auth-session.js';
import {readDeviceSession} from '../../_dispositivo-analizador.js';

const states = new Set(['analizando', 'pausado', 'desconectado', 'esperando']);
const table = 'xtore_analysis_heartbeat';
const json = (data, status = 200) => Response.json(data, {status, headers: authHeaders()});

export async function onRequestPost({request, env}) {
  if (request.headers.get('origin') !== new URL(request.url).origin ||
      request.headers.get('content-type')?.split(';')[0] !== 'application/json') {
    return json({ok: false}, 403);
  }
  try {
    const session = await readSession(request, env);
    // Dispositivo analizador 24/7: su latido además renueva su sesión (deslizante, 24 h).
    const device = session ? null : await readDeviceSession(request, env, {renew: true});
    if (!session && !device) return json({ok: false}, 401);
    if (session && !(await accessFor(env, session.email, 'admira-tv', true)).allowed) {
      return json({ok: false}, 403);
    }
    const now = Date.now();
    const body = await request.json().catch(() => null);
    const {state, startedAt, observedAt} = body || {};
    if (!states.has(state) || !Number.isSafeInteger(startedAt) ||
        !Number.isSafeInteger(observedAt) || startedAt <= 0 || startedAt > observedAt ||
        Math.abs(observedAt - now) > 60_000 || Object.keys(body).length !== 3) {
      return json({ok: false}, 400);
    }
    const db = env.VIDEO_ANALYTICS_DB;
    await db.prepare(`CREATE TABLE IF NOT EXISTS ${table} (
      heartbeat_at INTEGER NOT NULL, state TEXT NOT NULL, started_at INTEGER NOT NULL
    )`).run();
    // A delayed request from an older observation or session must not replace the latest one.
    await db.prepare(`INSERT INTO ${table} (rowid, heartbeat_at, state, started_at) VALUES (1, ?, ?, ?)
      ON CONFLICT(rowid) DO UPDATE SET heartbeat_at = excluded.heartbeat_at,
        state = excluded.state, started_at = excluded.started_at
      WHERE excluded.started_at >= started_at AND excluded.heartbeat_at >= heartbeat_at`)
      .bind(observedAt, state, startedAt).run();
    return json({ok: true});
  } catch {
    return json({ok: false}, 503);
  }
}
