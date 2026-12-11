import { accessFor, authHeaders, sessionEmail } from '../_auth-session.js';

const LIVE_ORIGINS = new Set(['https://www.admira.live', 'https://admira.live']);
export function origenLivePermitido(origin) {
  return LIVE_ORIGINS.has(String(origin || ''));
}
function corsExtra(request) {
  const origin = request && request.headers ? String(request.headers.get('Origin') || '') : '';
  if (!origenLivePermitido(origin)) return {};
  return {
    'access-control-allow-origin': origin,
    'access-control-allow-credentials': 'true',
    'access-control-allow-headers': 'content-type',
    'access-control-allow-methods': 'POST, OPTIONS',
    'vary': 'Origin',
  };
}
export function onRequestOptions({ request }) {
  return new Response(null, { status: 204, headers: authHeaders(corsExtra(request)) });
}

// RELÉ DE AUDIENCIA DEL PLAYER VIRTUAL (FLT-100400, Carlos 13-sep-2026: «sincronízalo con el player
// exterior que está emitiendo el Xtanco, condicionado por la cámara de la tienda de zapatillas»).
// El analizador de Xtore decide en el navegador el tipo de pasante y lo manda a su iframe; ese enlace
// no cruza dispositivos. Este relé lleva SOLO esa categoría al bus de audiencia de mcp-tv, en la
// pantalla del player virtual, para que los dispositivos físicos emparejados con él (assets/
// player-pairing.js) cambien de carril a la vez. Nunca viajan imágenes, cajas, identidad, sexo ni
// edad. La clave de flota vive en el servidor (XTORE_AUDIENCE_FLEET_KEY); el portal no la ve.
const virtualID = s => typeof s === 'string' && /^(?:xtore-)?virtual-[a-z0-9][a-z0-9-]{2,47}$/.test(s);
const KINDS = new Set(['person', 'car', 'motorcycle', 'bicycle', 'none']);
// TOPICS ANÓNIMOS (Jobs #3275 · FLT-100418, 14-sep-2026): el bus v2.2 ya lleva sex y age_band. Por
// defecto siguen fijos a «u»/«unknown» (decisión del 13-sep: nunca viajan sexo ni edad). Solo si el
// servidor declara XTORE_AUDIENCE_TOPICS con «sex» y/o «age_band» se aceptan esos dos campos, con el
// vocabulario de segmentación de Pixeria (SEG_AUD/SEG_AGE) más «u»/«unknown». Nunca imágenes, cajas,
// identidad ni confianza por cara: el productor decide en el borde y aquí solo viaja la etiqueta.
const SEXES = new Set(['f', 'm', 'u']);
const AGE_BANDS = new Set(['nino', 'joven', 'adulto', 'senior', 'vejez', 'unknown']);
const topicsAllowed = env => new Set(String(env.XTORE_AUDIENCE_TOPICS || '').split(',').map(s => s.trim()).filter(Boolean));
const BUS = 'https://mcp-tv.admira.store/audience/';
const json = (body, status = 200, request) => Response.json(body, { status, headers: authHeaders(corsExtra(request)) });

const end07=Date.parse('2026-12-11T10:45:00Z');
const cache07=request=>new Request(new URL('/api/audiencia-virtual?probe=xtore07',request.url));
export async function onRequestGet({request,env}){
  if(Date.now()>end07||new URL(request.url).search!=='?estado=xtore07')return json({},404,request);
  const actor=await sessionEmail(request,env);
  if(!actor)return json({},401,request);
  const a=await accessFor(env,actor,'digitalsignage-player');
  if(!a.allowed||a.role!=='owner')return json({},403,request);
  const hit=await caches.default.match(cache07(request));
  return json({result:hit?await hit.json():null},200,request);
}
export async function onRequestPost(context){
  if(Date.now()>=end07||!context.waitUntil)return relay07(context);
  const scope=await context.request.clone().json().catch(()=>null);
  if(scope?.screen!=='xtore-virtual-zapatillas'||scope.kind==='none')return relay07(context);
  const res=await relay07(context);
  if(Date.now()<end07&&context.waitUntil)context.waitUntil((async()=>{
    try{
      const data=await res.clone().json();
      if(data.relayed===false)return;
      const out={at:Date.now(),code:res.status,upstream:data.status||0,error:data.error||null};
      await caches.default.put(cache07(context.request),Response.json(out,{headers:{'Cache-Control':'public, max-age=60'}}));
    }catch{}
  })());
  return res;
}
async function relay07({ request, env, fetchImpl = fetch }) {
  const jsonR = (body, status = 200) => json(body, status, request);
  const origin = request.headers.get('Origin');
  const self = new URL(request.url).origin;
  if (origin && origin !== self && !origenLivePermitido(origin)) return jsonR({ ok: false, error: 'invalid_origin' }, 403);
  const actor = await sessionEmail(request, env);
  if (!actor) return jsonR({ ok: false, error: 'unauthorized' }, 401);
  const access = await accessFor(env, actor, 'digitalsignage-player');
  if (!access.allowed || !['owner', 'admin', 'editor', 'operator'].includes(access.role)) return jsonR({ ok: false, error: 'forbidden' }, 403);
  let body;
  try { body = await request.json(); } catch (_) { return jsonR({ ok: false, error: 'invalid_json' }, 400); }
  if (!body || typeof body !== 'object' || Array.isArray(body)) return jsonR({ ok: false, error: 'invalid_request' }, 400);
  const allowed = topicsAllowed(env);
  const extra = Object.keys(body).filter(k => k !== 'screen' && k !== 'kind' && !(allowed.has(k) && (k === 'sex' || k === 'age_band')));
  if (extra.length) return jsonR({ ok: false, error: allowed.size ? 'only_screen_kind_and_topics' : 'only_screen_and_kind' }, 400);   // nada de imágenes ni identidad
  if (!virtualID(body.screen) || !KINDS.has(body.kind)) return jsonR({ ok: false, error: 'invalid_audience' }, 400);
  if (body.sex !== undefined && !SEXES.has(body.sex)) return jsonR({ ok: false, error: 'invalid_sex' }, 400);
  if (body.age_band !== undefined && !AGE_BANDS.has(body.age_band)) return jsonR({ ok: false, error: 'invalid_age_band' }, 400);
  // Los topics solo tienen sentido sobre una persona: para coches, motos y bicis se anulan.
  const sex = body.kind === 'person' && allowed.has('sex') && SEXES.has(body.sex) ? body.sex : 'u';
  const age_band = body.kind === 'person' && allowed.has('age_band') && AGE_BANDS.has(body.age_band) ? body.age_band : 'unknown';
  if (!env.XTORE_AUDIENCE_FLEET_KEY) return jsonR({ ok: false, error: 'relay_unconfigured' }, 503);
  if (env.VIRTUAL_PLAYERS) {
    const player = await env.VIRTUAL_PLAYERS.getByName(body.screen).readPlayer().catch(() => null);
    if (!player) return jsonR({ ok: false, error: 'virtual_player_not_registered' }, 404);
  }
  // «none» no se publica: el bus caduca solo (TTL 2 s) y el player vuelve a su playlist.
  if (body.kind === 'none') return jsonR({ ok: true, relayed: false, kind: 'none' });
  const label = { kind: body.kind, sex, age_band, confidence: 1, source: 'xtore-analizador', ts: new Date().toISOString() };
  let response;
  try {
    response = await fetchImpl(BUS + body.screen, { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + env.XTORE_AUDIENCE_FLEET_KEY }, body: JSON.stringify(label) });
  } catch (_) { return jsonR({ ok: false, error: 'bus_unreachable' }, 502); }
  const data = await response.json().catch(() => null);
  if (!response.ok || !data || data.ok === false) return jsonR({ ok: false, error: 'bus_rejected', status: response.status }, 502);
  return jsonR({ ok: true, relayed: true, kind: body.kind, sex, age_band, lane: data.decision?.lane || null });
}
