// GET/POST /api/admirito-eink/ratings — Valoraciones 👍 / 👎 + nota de Carlos sobre ideas de Admirito.
// Lectura pública (CORS *) para que el visor y el entrenador diario de admira.live puedan leerlas.
// Escritura protegida por sesión SSO de admira.tv (readSession + accessFor) o Bearer token.
import { accessFor, readSession } from '../../_auth-session.js';
import { RATINGS_KEY, cleanTextWordSafe } from './_lib.js';

const MAX_RATINGS = 200;

const READ_CORS = {
  'content-type': 'application/json; charset=utf-8',
  'cache-control': 'no-store',
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET, POST, OPTIONS',
  'access-control-allow-headers': 'Content-Type, Authorization',
  'x-content-type-options': 'nosniff',
};

function json(data, status = 200, headers = READ_CORS) {
  return new Response(JSON.stringify(data), { status, headers });
}

function ctEq(a, b) {
  const s1 = String(a || '');
  const s2 = String(b || '');
  if (!s1 || s1.length !== s2.length) return false;
  let diff = 0;
  for (let i = 0; i < s1.length; i++) diff |= s1.charCodeAt(i) ^ s2.charCodeAt(i);
  return diff === 0;
}

function bearerAutorizado(request, env) {
  const auth = request.headers.get('Authorization') || '';
  const m = auth.match(/^Bearer\s+(.+)$/i);
  if (!m) return false;
  const tok = m[1].trim();
  const candidates = [env?.ADMIRITO_RATING_TOKEN, env?.FLEET_TOKEN].filter(Boolean);
  return candidates.some((c) => ctEq(tok, c));
}

function resumirPorIdea(lista) {
  const map = {};
  for (const r of lista) {
    if (!r || !r.ideaId) continue;
    if (!map[r.ideaId]) map[r.ideaId] = { up: 0, down: 0, ultimoVoto: null, ultimaNota: '' };
    if (r.voto === 'up') map[r.ideaId].up++;
    else if (r.voto === 'down') map[r.ideaId].down++;
    if (!map[r.ideaId].ultimoVoto) {
      map[r.ideaId].ultimoVoto = r.voto;
      map[r.ideaId].ultimaNota = r.nota || '';
    }
  }
  return map;
}

export async function onRequestOptions() {
  return new Response(null, { status: 204, headers: READ_CORS });
}

export async function onRequestGet({ request, env }) {
  const kv = env?.ACCESS;
  const url = new URL(request.url);
  const slug = String(url.searchParams.get('slug') || '').trim().toLowerCase();
  const ideaId = String(url.searchParams.get('ideaId') || '').trim();
  const limit = Math.max(1, Math.min(100, Number(url.searchParams.get('limit')) || 40));

  let lista = [];
  if (kv) {
    try {
      const raw = await kv.get(RATINGS_KEY, { type: 'json' });
      if (Array.isArray(raw)) lista = raw;
    } catch (_) {}
  }

  let filtrada = lista;
  if (slug) filtrada = filtrada.filter((r) => r && r.consejeroSlug === slug);
  if (ideaId) filtrada = filtrada.filter((r) => r && r.ideaId === ideaId);

  return json({
    ok: true,
    total: filtrada.length,
    ratings: filtrada.slice(0, limit),
    resumenPorIdea: resumirPorIdea(lista),
  });
}

export async function onRequestPost({ request, env }) {
  const origin = request.headers.get('Origin');
  if (origin && origin !== new URL(request.url).origin) {
    return json({ ok: false, error: 'origen_no_permitido' }, 403);
  }

  let autor = '';
  if (bearerAutorizado(request, env)) {
    autor = 'token';
  } else {
    const session = await readSession(request, env);
    if (!session) {
      return json({ ok: false, error: 'login_required' }, 401);
    }
    const perm = await accessFor(env, session.email, 'admira-tv', true);
    if (session.lectura || !perm.allowed) {
      return json({ ok: false, error: 'forbidden' }, 403);
    }
    autor = session.email;
  }

  const kv = env?.ACCESS;
  if (!kv) return json({ ok: false, error: 'sin_almacenamiento' }, 503);

  let body;
  try {
    body = await request.json();
  } catch (_) {
    return json({ ok: false, error: 'json_invalido' }, 400);
  }

  const ideaId = cleanTextWordSafe(body?.ideaId, 80);
  const voto = body?.voto === 'up' || body?.voto === 'down' ? body.voto : '';
  if (!ideaId || !voto) {
    return json({ ok: false, error: 'faltan_datos' }, 400);
  }

  let consejeroSlug = cleanTextWordSafe(body?.consejeroSlug, 60).toLowerCase();
  let consejeroPersona = cleanTextWordSafe(body?.consejeroPersona, 80);
  let titulo = cleanTextWordSafe(body?.titulo, 90);
  let textoIdea = cleanTextWordSafe(body?.idea, 220);

  // Completa metadatos desde KV si el cliente solo envió ideaId
  if (!consejeroSlug || !titulo) {
    try {
      const stored = await kv.get('admirito-eink:id:' + ideaId, { type: 'json' });
      if (stored) {
        if (!consejeroSlug && stored.consejero?.slug) consejeroSlug = stored.consejero.slug;
        if (!consejeroPersona && stored.consejero?.persona) consejeroPersona = stored.consejero.persona;
        if (!titulo && stored.titulo) titulo = cleanTextWordSafe(stored.titulo, 90);
        if (!textoIdea && stored.idea) textoIdea = cleanTextWordSafe(stored.idea, 220);
      }
    } catch (_) {}
  }

  const rating = {
    id: 'rat-' + Date.now() + '-' + Math.random().toString(36).slice(2, 7),
    ideaId,
    voto,
    nota: cleanTextWordSafe(body?.nota, 200),
    consejeroSlug: consejeroSlug || 'john-lasseter',
    consejeroPersona: consejeroPersona || '',
    titulo,
    idea: textoIdea,
    autor,
    fecha: new Date().toISOString(),
  };

  let lista = [];
  try {
    const raw = await kv.get(RATINGS_KEY, { type: 'json' });
    if (Array.isArray(raw)) lista = raw;
  } catch (_) {}

  // Si el mismo usuario vuelve a valorar la misma idea, actualiza su voto en vez de duplicar
  const filtrada = lista.filter((r) => !(r && r.ideaId === ideaId && r.autor === autor));
  const nuevaLista = [rating, ...filtrada].slice(0, MAX_RATINGS);
  await kv.put(RATINGS_KEY, JSON.stringify(nuevaLista));

  return json({
    ok: true,
    rating,
    resumen: resumirPorIdea(nuevaLista)[ideaId],
  }, 201);
}
