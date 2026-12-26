// Paredes de aparatos: modo compartido que los players consultan.
//   GET  ?group=trio|iphone-galleon|xpaceos → estado de la pared
//   GET  ?screen=<pantalla> → la pared que manda para esa pantalla (espejo sync preferido al mural extended).
//   POST (mismo origen + sesión con permiso de reproductor, o Bearer VOLCADO_WIN95_TOKEN para group=xpaceos) → 202.
import { accessFor, authHeaders, sessionEmail } from '../_auth-session.js';
import { WALLS, defaultWallMode, resolveWall, validWallMode, wallBox, wallsOf } from '../../assets/wall.mjs';

const reply = (data, status = 200) => Response.json(data, { status, headers: authHeaders() });

const ID_RE = /^[a-z0-9][a-z0-9._-]{0,63}$/i;
const STOCK_ID_RE = /^[a-z0-9][a-z0-9_-]{1,79}$/i;
const XPACEOS_TTL_DEFAULT = 90_000;
const XPACEOS_TTL_MIN = 15_000;
const XPACEOS_TTL_MAX = 180_000;

function constantEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length || !a.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function bearerToken(request) {
  const h = request.headers.get('Authorization') || '';
  const m = /^Bearer\s+(\S+)$/i.exec(h.trim());
  return m ? m[1] : '';
}

function hasWin95Token(request, env) {
  const expected = String(env?.VOLCADO_WIN95_TOKEN || '');
  if (expected.length < 16) return false;
  return constantEqual(bearerToken(request), expected);
}

function normalizeXpaceosMode(mode) {
  const m = String(mode || '').trim().toLowerCase();
  if (m === 'sincro' || m === 'sync') return 'sync';
  if (m === 'extendido' || m === 'extended') return 'extended';
  if (m === 'individual' || m === 'own' || m === '') return 'own';
  return null;
}

function safeStockMediaUrl(raw) {
  if (typeof raw !== 'string' || !raw) return '';
  try {
    const u = new URL(raw);
    if (u.protocol !== 'https:' || u.username || u.password) return '';
    if (u.origin === 'https://stock.admira.store' && u.pathname.startsWith('/stock/')) return u.href;
    if (u.origin === 'https://api.admira.store' && u.pathname.startsWith('/stock/')) return u.href;
    return '';
  } catch { return ''; }
}

function validateXpaceosPayload(body) {
  const mode = normalizeXpaceosMode(body?.mode ?? body?.modo);
  if (!mode) return { error: 'invalid_mode' };
  if (mode === 'own') return { mode: 'own' };

  const planoRaw = body?.plano;
  const pw = Array.isArray(planoRaw) ? Number(planoRaw[0]) : Number(planoRaw?.w);
  const ph = Array.isArray(planoRaw) ? Number(planoRaw[1]) : Number(planoRaw?.h);
  if (!Number.isSafeInteger(pw) || !Number.isSafeInteger(ph) || pw <= 0 || ph <= 0 || pw > 500000 || ph > 500000) {
    return { error: 'invalid_plano' };
  }

  const zonasRaw = body?.zonas;
  if (!zonasRaw || typeof zonasRaw !== 'object' || Array.isArray(zonasRaw)) return { error: 'invalid_zonas' };
  const zonas = {};
  const entries = Object.entries(zonasRaw);
  if (!entries.length || entries.length > 24) return { error: 'invalid_zonas' };
  for (const [screenId, z] of entries) {
    const key = String(screenId || '').trim().toLowerCase();
    if (!ID_RE.test(key) || !z || typeof z !== 'object') return { error: 'invalid_zona' };
    const x = Number(z.x), y = Number(z.y), w = Number(z.w), h = Number(z.h);
    const rot = z.rot === 90 ? 90 : 0;
    if (![x, y, w, h].every(n => Number.isSafeInteger(n)) || x < 0 || y < 0 || w <= 0 || h <= 0 || x + w > pw || y + h > ph) {
      return { error: 'invalid_zona_bounds' };
    }
    zonas[key] = { x, y, w, h, rot };
  }

  const mRaw = body?.media;
  if (!mRaw || typeof mRaw !== 'object') return { error: 'invalid_media' };
  let media = null;
  if (mRaw.kind === 'iot') {
    const lista = Array.isArray(mRaw.lista) ? mRaw.lista : [];
    const tiempos = Array.isArray(mRaw.tiempos) ? mRaw.tiempos.map(Number) : [];
    if (!lista.length || lista.length > 32 || lista.length !== tiempos.length) return { error: 'invalid_media_iot' };
    if (!lista.every(id => typeof id === 'string' && STOCK_ID_RE.test(id))) return { error: 'invalid_media_iot' };
    if (!tiempos.every(ms => Number.isSafeInteger(ms) && ms >= 1000 && ms <= 3600000)) return { error: 'invalid_media_iot' };
    const total = tiempos.reduce((a, b) => a + b, 0);
    const avance = Number(mRaw.avance ?? 0);
    if (!Number.isSafeInteger(avance) || avance < 0 || avance >= total) return { error: 'invalid_media_avance' };
    media = { kind: 'iot', lista, tiempos, avance };
  } else if (mRaw.kind === 'single') {
    const url = safeStockMediaUrl(mRaw.url);
    if (!url) return { error: 'invalid_media_url' };
    const tipo = mRaw.tipo === 'image' ? 'image' : 'video';
    const startedAt = Number.isFinite(Number(mRaw.startedAt)) ? Math.round(Number(mRaw.startedAt)) : Date.now();
    const durationMs = Number.isFinite(Number(mRaw.durationMs)) && Number(mRaw.durationMs) > 0 ? Math.round(Number(mRaw.durationMs)) : 0;
    media = { kind: 'single', url, tipo, startedAt, durationMs };
  } else {
    return { error: 'invalid_media_kind' };
  }

  const reqTtl = Number(body?.ttlMs);
  const ttlMs = Number.isFinite(reqTtl) ? Math.min(XPACEOS_TTL_MAX, Math.max(XPACEOS_TTL_MIN, Math.round(reqTtl))) : XPACEOS_TTL_DEFAULT;
  return { mode, plano: { w: pw, h: ph }, zonas, media, ttlMs };
}

const SCREEN_ALIASES = Object.freeze({
  'samsung-fold': ['samsung-fold', 'samsung-galaxy-fold-8-mupi'],
  'samsung-galaxy-fold-8-mupi': ['samsung-galaxy-fold-8-mupi', 'samsung-fold'],
  'iphone-duo-fisico': ['iphone-duo', 'iphone-duo-fisico'],
  'iphone-duo': ['iphone-duo', 'iphone-duo-fisico'],
  'iphone-14-pro-max-macstudio': ['iphone14', 'iphone-14-pro-max-macstudio'],
  iphone14: ['iphone14', 'iphone-14-pro-max-macstudio'],
});

export function describeXpaceos(state, screen = '', now = Date.now()) {
  const active = Boolean(
    state &&
    (state.mode === 'sync' || state.mode === 'extended') &&
    Number(state.expiresAt) > now &&
    state.plano &&
    state.zonas &&
    state.media
  );
  if (!active) {
    return { group: 'xpaceos', active: false, mode: 'own', now, updatedAt: Number(state?.updatedAt) || 0 };
  }
  const out = {
    group: 'xpaceos',
    active: true,
    mode: state.mode,
    now,
    plano: state.plano,
    zonas: state.zonas,
    media: state.media,
    updatedAt: Number(state.updatedAt) || 0,
    expiresAt: Number(state.expiresAt) || 0,
  };
  if (screen) {
    const candidates = SCREEN_ALIASES[screen] || [screen];
    const matched = candidates.find(k => Object.hasOwn(state.zonas, k));
    out.screen = screen;
    out.zona = matched ? state.zonas[matched] : null;
  }
  return out;
}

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
    if (requested === 'xpaceos') {
      const state = await stateOf(env, 'xpaceos');
      return reply(describeXpaceos(state, screen, Date.now()));
    }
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
  let body;
  try { body = await request.json(); } catch { return reply({ error: 'invalid_json' }, 400); }
  const group = String(body?.group || 'trio');

  if (group === 'xpaceos') {
    let actor = '';
    if (hasWin95Token(request, env)) {
      actor = 'xpaceos-win95';
    } else {
      if (request.headers.get('Origin') !== new URL(request.url).origin) return reply({ error: 'origin' }, 403);
      const email = await sessionEmail(request, env);
      if (!email) return reply({ error: 'login' }, 401);
      if (!(await accessFor(env, email, 'digitalsignage-player', false)).allowed) return reply({ error: 'access' }, 403);
      actor = email;
    }
    const parsed = validateXpaceosPayload(body);
    if (parsed.error) return reply({ error: parsed.error }, 400);
    const now = Date.now();
    const state = parsed.mode === 'own'
      ? { group: 'xpaceos', mode: 'own', active: false, updatedAt: now, expiresAt: 0, by: actor }
      : { group: 'xpaceos', mode: parsed.mode, active: true, plano: parsed.plano, zonas: parsed.zonas, media: parsed.media, updatedAt: now, expiresAt: now + parsed.ttlMs, by: actor };
    await write(env.PROGRAMACION_DB, 'wall:xpaceos', state);
    return reply(describeXpaceos(state, '', now), 202);
  }

  if (request.headers.get('Origin') !== new URL(request.url).origin) return reply({ error: 'origin' }, 403);
  const email = await sessionEmail(request, env);
  if (!email) return reply({ error: 'login' }, 401);
  if (!(await accessFor(env, email, 'digitalsignage-player', false)).allowed) return reply({ error: 'access' }, 403);
  if (!Object.hasOwn(WALLS, group)) return reply({ error: 'group' }, 404);
  if (!validWallMode(body?.mode)) return reply({ error: 'invalid_mode' }, 400);
  const state = { mode: body.mode, updatedAt: Date.now(), by: email };
  await write(env.PROGRAMACION_DB, 'wall:' + group, state);
  return reply(describe(group, state), 202);
}
