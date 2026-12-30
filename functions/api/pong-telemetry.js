import { canonicalScreen } from '../_screen-aliases.js';
import { autorizarLectura } from './_programacion/acceso.js';
import { authHeaders } from '../_auth-session.js';

const SCREENS = ['p7-mupi', 'admiranext01-b', 'admiranext05-b', 'virtual-admiranext01-vertical', 'virtual-admiranext05-vertical'];
const MODES = new Set(['playlist', 'previo', 'pong', 'pong-completo', 'cartela', 'anuncio', 'unknown']);
const TTL = 7 * 86400;
const key = (s, source) => `admira-tv:pong-telemetry:v2:${s}:${source}`;
const json = (body, status = 200) => Response.json(body, {status, headers: authHeaders({'X-Robots-Tag':'noindex, nofollow'})});

async function save({request, env}) {
  const u = new URL(request.url);
  let b;
  try {
    if (request.method === 'POST') {
      const raw = await request.text();
      if (raw.length > 1024) return json({ok:false,error:'too_large'},413);
      b = JSON.parse(raw);
    } else b = Object.fromEntries(u.searchParams);
  } catch { return json({ok:false,error:'invalid_json'},400); }
  if (!b || typeof b !== 'object') return json({ok:false,error:'invalid_report'},400);
  const screen = canonicalScreen(b.screen);
  if (!SCREENS.includes(screen)) return json({ok:false,error:'screen'},400);
  // Old emitters cannot claim a physical record; their preview flag remains useful diagnostics.
  const source = b.previo === true || String(b.previo) === '1' ? 'preview' : b.source;
  if (!['player','preview','virtual'].includes(source)) return json({ok:false,error:'source'},400);
  if (source !== 'preview' && screen.startsWith('virtual-') !== (source === 'virtual')) return json({ok:false,error:'source'},400);
  if (typeof b.v !== 'string' || !/^v\.[0-9A-Za-z.:-]{1,60}$/.test(b.v)) return json({ok:false,error:'version'},400);
  const mode = source === 'preview' ? 'previo' : b.mode;
  if (!MODES.has(mode) || (mode === 'pong-completo' && b.side !== 'completo')) return json({ok:false,error:'mode'},400);
  if (!env?.ACCESS) return json({ok:false,error:'storage_unavailable'},503);
  const rec = {screen, source, version:b.v, mode, previo:source === 'preview',
    pong:['on','off','sin-script'].includes(b.pong)?b.pong:'sin-script',
    side:['norte','sur','completo'].includes(b.side)?b.side:'', at:Date.now(), basis:'self-reported'};
  try { await env.ACCESS.put(key(screen, source), JSON.stringify(rec), {expirationTtl:TTL}); }
  catch { return json({ok:false,error:'storage_unavailable'},503); }
  return json({ok:true});
}

export const onRequestPost = save;
export async function onRequestGet(ctx, deps = {}) {
  const u = new URL(ctx.request.url);
  if (u.searchParams.get('read') !== '1' && u.searchParams.has('v')) return save(ctx);
  const access = await (deps.authorize || autorizarLectura)(ctx.request, ctx.env);
  if (!access.ok) return json({ok:false,error:access.error},access.status);
  const want = u.searchParams.get('screen'), screen = canonicalScreen(want);
  if (want && !SCREENS.includes(screen)) return json({ok:false,error:'screen'},400);
  if (!ctx.env?.ACCESS) return json({ok:false,error:'storage_unavailable'},503);
  const now=Date.now(), out={}, previews={};
  try {
    for (const id of want?[screen]:SCREENS) {
      for (const source of [id.startsWith('virtual-')?'virtual':'player','preview']) {
        const raw=await ctx.env.ACCESS.get(key(id,source));
        const rec=raw?JSON.parse(raw):null;
        const value=rec?{...rec,ageMs:Math.max(0,now-rec.at),fresh:now-rec.at<=90000}:null;
        (source==='preview'?previews:out)[id]=value;
      }
    }
  } catch { return json({ok:false,error:'storage_unavailable'},503); }
  if (!want || screen === 'p7-mupi') {
    out['terminator-philips']=out['p7-mupi']?{...out['p7-mupi'],aliasOf:'p7-mupi'}:null;
    previews['terminator-philips']=previews['p7-mupi'];
  }
  return json({ok:true,screens:out,previews,now,ttlSeconds:TTL});
}
