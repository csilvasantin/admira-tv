// GET/POST /api/admirito-eink/current — idea creativa actual de Admirito (1 nueva cada minuto).
import { getOrCreateIdea } from './_lib.js';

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
  const idea = await getOrCreateIdea(env, { origin: url.origin, force, minute });
  return Response.json(idea, { status: 200, headers: CORS });
}

export async function onRequestPost({ request, env }) {
  const url = new URL(request.url);
  const idea = await getOrCreateIdea(env, { origin: url.origin, force: true });
  return Response.json(idea, { status: 200, headers: CORS });
}
