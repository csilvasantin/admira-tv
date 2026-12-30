// GET /api/admirito-eink/image — PNG 480x800 BWRY para la SY11-ab. ?pantalla=samsung → 1200x1600 (EM13DX), escala 2× centrada.
import { getIdeaByIdOrMinute } from './_lib.js';
import { renderIdeaPng } from './_render.js';

export async function onRequestOptions() {
  return new Response(null, {
    status: 204,
    headers: {
      'access-control-allow-origin': '*',
      'access-control-allow-methods': 'GET, OPTIONS',
    },
  });
}

export async function onRequestGet({ request, env }) {
  const url = new URL(request.url);
  const id = url.searchParams.get('id') || '';
  const minParam = url.searchParams.get('minute');
  const minute = minParam && /^\d+$/.test(minParam) ? Number(minParam) : undefined;
  const force = url.searchParams.get('force') === '1';

  const idea = await getIdeaByIdOrMinute(env, { id, minute, force, origin: url.origin });
  const pantalla = url.searchParams.get('pantalla') === 'samsung' ? 'samsung' : '';
  const png = await renderIdeaPng(idea, { pantalla });

  const pinned = Boolean(id) && !force;
  return new Response(png, {
    status: 200,
    headers: {
      'content-type': 'image/png',
      'cache-control': pinned ? 'public, max-age=3600' : 'no-store',
      'access-control-allow-origin': '*',
      'x-content-type-options': 'nosniff',
      'x-admirito-idea-id': idea.id,
      'x-admirito-source': idea.fuente,
      'x-admirito-minute': String(idea.minute),
    },
  });
}
