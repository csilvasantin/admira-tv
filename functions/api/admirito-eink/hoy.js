// GET /api/admirito-eink/hoy — ideas de Admirito generadas hoy (día de Madrid).
// Lee las claves admirito-eink:m:<minuto> (TTL 24 h) y devuelve la lista cronológica.
import { formatMadridTime } from './_lib.js';

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET, OPTIONS',
  'cache-control': 'no-store',
  'x-content-type-options': 'nosniff',
};

export async function onRequestOptions() {
  return new Response(null, { status: 204, headers: CORS });
}

async function listMinuteKeys(kv) {
  const names = [];
  let cursor;
  for (let i = 0; i < 8; i++) {
    const page = await kv.list({ prefix: 'admirito-eink:m:', cursor, limit: 1000 });
    for (const k of page.keys || []) names.push(k.name);
    if (page.list_complete || !page.cursor) break;
    cursor = page.cursor;
  }
  return names;
}

export async function listIdeasDeHoy(env, nowMs = Date.now()) {
  const kv = env?.ACCESS;
  const hoy = formatMadridTime(new Date(nowMs)).fechaMadrid;
  if (!kv || typeof kv.list !== 'function') return { fechaMadrid: hoy, ideas: [] };
  const names = await listMinuteKeys(kv);
  const ideas = [];
  for (const name of names) {
    try {
      const idea = await kv.get(name, { type: 'json' });
      if (idea && idea.id && idea.titulo && idea.fechaMadrid === hoy) ideas.push(idea);
    } catch (_) {}
  }
  ideas.sort((a, b) => (Number(a.minute) || 0) - (Number(b.minute) || 0) || (Number(a.numero) || 0) - (Number(b.numero) || 0));
  // Una idea por id
  const seen = new Set();
  const unicas = [];
  for (const idea of ideas) {
    if (seen.has(idea.id)) continue;
    seen.add(idea.id);
    unicas.push(idea);
  }
  return { fechaMadrid: hoy, ideas: unicas };
}

export async function onRequestGet({ env }) {
  const { fechaMadrid, ideas } = await listIdeasDeHoy(env);
  return Response.json({
    ok: true,
    fechaMadrid,
    total: ideas.length,
    ideas: ideas.map((idea) => ({
      id: idea.id,
      minute: idea.minute,
      numero: idea.numero,
      titulo: idea.titulo,
      categoria: idea.categoria,
      cliente: idea.cliente,
      idea: idea.idea,
      impacto: idea.impacto,
      horaMadrid: idea.horaMadrid,
      fechaMadrid: idea.fechaMadrid,
      zonaMadrid: idea.zonaMadrid,
      consejero: idea.consejero || null,
      fuente: idea.fuente,
      imageUrl: 'https://admira.tv/api/admirito-eink/image?id=' + encodeURIComponent(idea.id),
      samsungUrl: 'https://admira.tv/api/admirito-eink/image?id=' + encodeURIComponent(idea.id) + '&pantalla=samsung',
    })),
  }, { status: 200, headers: CORS });
}
