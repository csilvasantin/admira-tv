import { autorizarLectura } from './_programacion/acceso.js';
import { envivoHeaders } from './_envivo.js';
import { fetchPlaybackSnapshot } from '../_playback-state.mjs';

const json = (body, status = 200) => Response.json(body, { status, headers: envivoHeaders() });
export async function onRequestGet({ request, env }, deps = {}) {
  const access = await (deps.authorize || autorizarLectura)(request, env);
  if (!access.ok) return json({ ok: false, error: access.error }, access.status);
  if ([...new URL(request.url).searchParams].length) return json({ ok: false, error: 'unsupported_parameters' }, 400);
  return json(await fetchPlaybackSnapshot(deps.fetcher || fetch, (deps.now || Date.now)()));
}
export function onRequest() {
  return new Response(null, { status: 405, headers: envivoHeaders({ Allow: 'GET' }) });
}
