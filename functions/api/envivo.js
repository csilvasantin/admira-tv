import { autorizarLectura } from './_programacion/acceso.js';
import { bindingForScope, readBoundPlaylist } from './_programacion/xpace-playlist.js';
import { automaticItems } from './xpace-playlists.js';
import { loadStock } from './playlist.js';
import { ENVIVO_SCOPE, envivoHeaders, projectEnvivo, readEnvironment } from './_envivo.js';

const json = (body, status = 200) => Response.json(body, { status, headers: envivoHeaders() });

export async function onRequestGet({ request, env }, deps = {}) {
  const access = await (deps.authorize || autorizarLectura)(request, env);
  if (!access.ok) return json({ ok: false, error: access.error }, access.status);
  // No request parameter can change the venue, channel or physical destination.
  if ([...new URL(request.url).searchParams].length) return json({ ok: false, error: 'unsupported_parameters' }, 400);
  const db = env.PROGRAMACION_DB;
  if (!db) return json({ ok: false, error: 'playlist_unavailable' }, 503);
  try {
    const binding = await (deps.bindingForScope || bindingForScope)(db, ENVIVO_SCOPE);
    if (!binding) return json({ ok: false, error: 'playlist_not_connected' }, 409);
    if (binding.state !== 'active') return json({ ok: false, error: 'playlist_initializing' }, 409);
    const [auto, stock, signal] = await Promise.all([
      (deps.automaticItems || automaticItems)(binding, readEnvironment(env)),
      (deps.loadStock || loadStock)().catch(() => []),
      (async () => {
        try {
          const response = await (deps.fetcher || fetch)('https://api.admira.store/signage/now?screen=' + encodeURIComponent(binding.source_screen), {
            method: 'GET', cache: 'no-store', headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(4500),
          });
          if (!response.ok) return null;
          const body = await response.json();
          return body?.ok === true ? body : null;
        } catch { return null; }
      })(),
    ]);
    // Re-read the authoritative revision after resolving automatic additions.
    // This applies the latest exclusions/managed empty state even if an editor
    // removed a track while Stock was loading; no legacy queue is substituted.
    const read = await (deps.readBoundPlaylist || readBoundPlaylist)(db, binding, auto);
    if (!read.ok) return json({ ok: false, error: 'playlist_initializing' }, read.status || 409);
    return json(projectEnvivo(read, signal, stock, (deps.now || Date.now)(), signal !== null));
  } catch {
    return json({ ok: false, error: 'playlist_unavailable' }, 503);
  }
}

export function onRequest() {
  return new Response(null, { status: 405, headers: envivoHeaders({ Allow: 'GET' }) });
}
