// GET/POST /api/admirito-eink/current — idea creativa actual de Admirito (firmada por un consejero).
import { getOrCreateIdea, getRecentIdeas } from './_lib.js';

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET, POST, OPTIONS',
  'cache-control': 'no-store',
  'x-content-type-options': 'nosniff',
};

export async function onRequestOptions() {
  return new Response(null, { status: 204, headers: CORS });
}

export async function onRequestGet({ request, env }) {
  const url = new URL(request.url);
  const force = url.searchParams.get('force') === '1';
  const minParam = url.searchParams.get('minute');
  const minute = minParam && /^\d+$/.test(minParam) ? Number(minParam) : undefined;
  const consejeroSlug = url.searchParams.get('consejero') || '';
  const includeHistory = url.searchParams.get('history') === '1';

  const idea = await getOrCreateIdea(env, { origin: url.origin, force, minute, consejeroSlug });
  if (includeHistory) {
    const recientes = await getRecentIdeas(env, 8);
    return Response.json({ ...idea, recientes }, { status: 200, headers: CORS });
  }
  return Response.json(idea, { status: 200, headers: CORS });
}

export async function onRequestPost({ request, env }) {
  const url = new URL(request.url);
  const consejeroSlug = url.searchParams.get('consejero') || '';
  const idea = await getOrCreateIdea(env, { origin: url.origin, force: true, consejeroSlug });
  return Response.json(idea, { status: 200, headers: CORS });
}
