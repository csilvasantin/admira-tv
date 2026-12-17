// Telemetría del iPhone Duo ↔ sus gemelos digitales (Carlos, 25-nov-2026 11:09: «son gemelos y actúan iguales,
// principio de telemetría»). Un canal pequeño por pantalla: el aparato físico (app «Windows 11» del Duo) publica su
// estado y los gemelos de ainimation.studio publican órdenes; todos leen con long-poll (≤ 15 s, se despierta en
// ≤ 0,35 s cuando llega algo). El aparato físico manda: los gemelos se alinean con su estado; las órdenes de un
// gemelo las aplica el Duo (y los demás gemelos si el Duo no está en línea).
//   GET  ?screen=iphone-duo&since=N&wait=1 → { cursor, events:[{seq,at,kind,from,client,action,arg,state}], state, now }
//   POST {screen, kind:'cmd', from:'twin'|'duo', client, action, arg} → 202 {seq}
//   POST {screen, kind:'state', from:'duo', client, state:{…}} → 202 {seq}
// Seguridad: la página del gemelo es pública (noindex) y no lleva secretos, así que lo que puede escribir está acotado:
// sólo pantallas de TWIN_SCREENS, sólo órdenes inocuas del player (ACTIONS), argumentos validados, cuerpo ≤ 2 KB,
// origen permitido (o app nativa sin Origin), tope de órdenes por pantalla y nada de IPs, MACs, tokens ni cookies:
// no se guarda quién escribe, sólo un id de cliente aleatorio por pestaña. Los eventos caducan a los 10 minutos.
export const TWIN_SCREENS = Object.freeze(['iphone-duo']);
export const ACTIONS = Object.freeze(['key', 'next', 'prev', 'togglepause', 'pause', 'resume', 'seek', 'first', 'last',
  'mute', 'unmute', 'stop', 'start', 'win', 'tv', 'info', 'infoclose',
  // Fuente de la tapa del Duo (Carlos, 25-nov-2026, t1383u): player de admira.tv ⇄ Win95 Xperience (admira.live/windows95).
  'fuente-tv', 'fuente-win95', 'skin', 'layout', 'pad']);
// El servicio no recibe la clave ni las coordenadas del trackpad. El Duo solo
// procesa sobres GCM autenticados dentro de una sesión iniciada en la tapa.
const padPacket = v => typeof v === 'string' && v.length >= 52 && v.length <= 512 &&
  v.length % 4 === 0 && /^[A-Za-z0-9+/]+={0,2}$/.test(v);
const SKINS = Object.freeze(['thinkpad','beige95','ibm5150','c64','mac128k','amiga500','azul98','naranja99','titanio01','plataxp']);
export const SOURCES = Object.freeze(['tv', 'win95']);
export const ORIGINS = Object.freeze(['https://www.ainimation.studio', 'https://ainimation.studio', 'https://admira.tv', 'https://www.admira.tv']);
export const LIMITS = Object.freeze({ body: 2048, cmdPer10s: 40, statePer10s: 40, keepMs: 10 * 60 * 1000, waitMs: 15000, stepMs: 350, batch: 50 });

const corsFor = (request) => {
  const o = request.headers.get('Origin') || '';
  const ok = ORIGINS.includes(o) || /^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(o);
  return ok ? { 'Access-Control-Allow-Origin': o, 'Vary': 'Origin', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Max-Age': '600' } : { 'Vary': 'Origin' };
};
const reply = (request, data, status = 200) => Response.json(data, { status, headers: {
  'Cache-Control': 'no-store, private', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', ...corsFor(request) } });

const str = (v, n) => String(v ?? '').replace(/[\u0000-\u001f]/g, ' ').slice(0, n);
const int = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi ? v : null;

/** Orden válida: acción conocida y argumento acotado (key 0–9, seek ±600 s); el resto sin argumento. */
export function cleanCommand(b) {
  if (!b || typeof b !== 'object' || !ACTIONS.includes(b.action)) return null;
  let arg = null;
  if (b.action === 'pad') { if (b.from !== 'twin' || !padPacket(b.arg)) return null; arg=b.arg; }
  if (b.action === 'skin') { if (!SKINS.includes(b.arg)) return null; arg = b.arg; }
  if (b.action === 'layout') { arg = int(b.arg, 0, 1); if (arg === null) return null; }
  if (b.action === 'key') { arg = int(b.arg, 0, 9); if (arg === null) return null; }
  if (b.action === 'seek') { arg = int(b.arg, -600, 600); if (arg === null || arg === 0) return null; }
  return { action: b.action, arg };
}
/** Estado del aparato físico: sólo campos de reproducción, recortados. */
export function cleanState(s) {
  if (!s || typeof s !== 'object') return null;
  return {
    on: !!s.on, stopped: !!s.stopped, muted: !!s.muted, paused: !!s.paused, info: !!s.info,
    key: int(s.key, 1, 9), index: int(s.index, -1, 10000) ?? -1, total: int(s.total, 0, 10000) ?? 0,
    id: str(s.id, 120), title: str(s.title, 160), time: Number.isFinite(s.time) ? Math.max(0, Math.min(86400, Math.round(s.time * 10) / 10)) : null,
    version: str(s.version, 40),
    ...(padPacket(s.pad) ? {pad:s.pad} : {}),
    ...(SKINS.includes(s.skin) ? {skin:s.skin} : {}),
    ...(typeof s.fullScreen === 'boolean' ? {fullScreen:s.fullScreen} : {}),
    source: SOURCES.includes(s.source) ? s.source : 'tv',
  };
}
const cleanClient = (c) => /^[A-Za-z0-9_-]{6,40}$/.test(String(c || '')) ? String(c) : null;

const SCHEMA = [
  'CREATE TABLE IF NOT EXISTS twin_sync (seq INTEGER PRIMARY KEY AUTOINCREMENT, screen TEXT NOT NULL, at INTEGER NOT NULL, kind TEXT NOT NULL, origin TEXT NOT NULL, client TEXT NOT NULL, body TEXT NOT NULL)',
  'CREATE INDEX IF NOT EXISTS twin_sync_screen ON twin_sync (screen, seq)',
];
const listas = new WeakSet();   // tabla creada (una vez por aislamiento y base)
async function ensure(db) { if (listas.has(db)) return; await db.batch(SCHEMA.map(q => db.prepare(q))); listas.add(db); }
const rowOut = (r) => { const b = JSON.parse(r.body); return { seq: r.seq, at: r.at, kind: r.kind, from: r.origin, client: r.client, ...b }; };

async function lastState(db, screen) {
  const r = await db.prepare("SELECT seq, at, kind, origin, client, body FROM twin_sync WHERE screen = ? AND kind = 'state' ORDER BY seq DESC LIMIT 1").bind(screen).first();
  return r ? rowOut(r) : null;
}

export async function onRequestOptions({ request }) { return new Response(null, { status: 204, headers: corsFor(request) }); }

export async function onRequestGet({ request, env }) {
  const u = new URL(request.url), screen = u.searchParams.get('screen') || '';
  if (!TWIN_SCREENS.includes(screen)) return reply(request, { error: 'screen' }, 404);
  const db = env.PROGRAMACION_DB;
  try {
    await ensure(db);
    const since = Number.parseInt(u.searchParams.get('since') || '-1', 10);
    const wait = u.searchParams.get('wait') === '1';
    if (!Number.isFinite(since) || since < 0) {           // primera lectura: el último estado y el cursor actual, sin historia
      const max = await db.prepare('SELECT MAX(seq) AS m FROM twin_sync WHERE screen = ?').bind(screen).first();
      return reply(request, { cursor: Number(max?.m || 0), events: [], state: await lastState(db, screen), now: Date.now() });
    }
    const until = Date.now() + (wait ? LIMITS.waitMs : 0);
    for (;;) {
      const { results } = await db.prepare('SELECT seq, at, kind, origin, client, body FROM twin_sync WHERE screen = ? AND seq > ? ORDER BY seq LIMIT ?')
        .bind(screen, since, LIMITS.batch).all();
      if (results.length || Date.now() >= until || request.signal?.aborted) {
        const events = results.map(rowOut);
        const cursor = events.length ? events[events.length - 1].seq : since;
        return reply(request, { cursor, events, state: events.some(e => e.kind === 'state') ? null : await lastState(db, screen), now: Date.now() });
      }
      await new Promise(r => setTimeout(r, LIMITS.stepMs));
    }
  } catch (e) {
    return reply(request, { error: 'unavailable' }, 503);
  }
}

export async function onRequestPost({ request, env }) {
  const origin = request.headers.get('Origin');
  if (origin && !ORIGINS.includes(origin) && !/^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(origin)) return reply(request, { error: 'origin' }, 403);
  const raw = await request.text();
  if (raw.length > LIMITS.body) return reply(request, { error: 'too_large' }, 413);
  let b; try { b = JSON.parse(raw); } catch { return reply(request, { error: 'invalid_json' }, 400); }
  const screen = String(b?.screen || '');
  if (!TWIN_SCREENS.includes(screen)) return reply(request, { error: 'screen' }, 404);
  const from = b.from === 'duo' ? 'duo' : b.from === 'twin' ? 'twin' : null;
  const client = cleanClient(b.client);
  if (!from || !client) return reply(request, { error: 'from' }, 400);
  if (from === 'duo' && origin) return reply(request, { error: 'origin' }, 403);   // el Duo es la app nativa (sin Origin); un navegador no se hace pasar por él
  let kind, body;
  if (b.kind === 'state') {
    if (from !== 'duo') return reply(request, { error: 'state_from_duo_only' }, 403);
    const state = cleanState(b.state); if (!state) return reply(request, { error: 'invalid_state' }, 400);
    kind = 'state'; body = { state, ack: Number.isInteger(b.ack) ? b.ack : null };
  } else {
    const cmd = cleanCommand(b); if (!cmd) return reply(request, { error: 'invalid_command' }, 400);
    kind = 'cmd'; body = cmd;
  }
  const db = env.PROGRAMACION_DB;
  try {
    await ensure(db);
    const now = Date.now();
    const n = await db.prepare('SELECT COUNT(*) AS n FROM twin_sync WHERE screen = ? AND kind = ? AND at > ?').bind(screen, kind, now - 10000).first();
    if (Number(n?.n || 0) >= (kind === 'cmd' ? LIMITS.cmdPer10s : LIMITS.statePer10s)) return reply(request, { error: 'rate_limited' }, 429);
    const res = await db.batch([
      db.prepare('DELETE FROM twin_sync WHERE at < ?').bind(now - LIMITS.keepMs),
      db.prepare('INSERT INTO twin_sync (screen, at, kind, origin, client, body) VALUES (?, ?, ?, ?, ?, ?)').bind(screen, now, kind, from, client, JSON.stringify(body)),
    ]);
    return reply(request, { accepted: true, seq: Number(res?.[1]?.meta?.last_row_id || 0) }, 202);
  } catch (e) {
    return reply(request, { error: 'unavailable' }, 503);
  }
}
