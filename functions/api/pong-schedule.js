import {accessFor,authHeaders,readSession,parseCookies} from '../_auth-session.js';
import {lecturaBlocksWrite} from '../_lectura-guard.js';
import hourly from '../../assets/pong-hourly.js';
const KEY='admira-tv:pong-hourly:v1', DEVICE='__Host-atv_pong_player';
const TTL=30*24*60*60;
const json=(body,status=200,extra={})=>Response.json(body,{status,headers:authHeaders(extra)});
const physical=new Set(['admiranext01-b','admiranext05-b','p7-mupi']);
const canonical=s=>s==='terminator-philips'?'p7-mupi':s;
async function allowed(request,env,manage=false) {
  const s=await readSession(request,env).catch(()=>null);
  if (!s || s.lectura) return false;
  const a=await accessFor(env,s.email,'digitalsignage-player',manage);
  return a.allowed;
}
async function device(request,env,screen) {
  const token=parseCookies(request.headers.get('Cookie'))[DEVICE] || '';
  if (!/^[a-f0-9]{64}$/.test(token)) return false;
  const d=await env.ACCESS.get('admira-tv:pong-player:'+token,'json');
  return d && d.screen===canonical(screen) && d.expiresAt>Date.now();
}
export async function onRequestGet({request,env}) {
  if (!env.ACCESS) return json({ok:false,error:'storage_unavailable'},503);
  const screen=new URL(request.url).searchParams.get('screen') || '';
  if (!(await allowed(request,env)) && !(await device(request,env,screen))) return json({ok:false,error:'login_required'},401);
  const raw=await env.ACCESS.get(KEY,'json');
  try {return json({ok:true,schedule:hourly.config(raw || hourly.DEFAULT),now:Date.now()});}
  catch (_) {return json({ok:false,error:'invalid_stored_schedule'},503);}
}
export async function onRequestPost({request,env}) {
  if (!env.ACCESS) return json({ok:false,error:'storage_unavailable'},503);
  if (request.headers.get('Origin')!==new URL(request.url).origin) return json({ok:false,error:'origin'},403);
  if (await lecturaBlocksWrite(request,env) || !(await allowed(request,env,true))) return json({ok:false,error:'forbidden'},403);
  let body;try {body=await request.json();} catch (_) {return json({ok:false,error:'json'},400);}
  // Enrolment is done once ON the player, with an authenticated manager session.
  // Cookie is HttpOnly, screen-scoped by server storage, and cannot edit settings.
  if (body.action==='enrol') {
    const screen=canonical(String(body.screen || '').toLowerCase());
    if (!physical.has(screen)) return json({ok:false,error:'screen'},400);
    const token=Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,'0')).join('');
    await env.ACCESS.put('admira-tv:pong-player:'+token,JSON.stringify({screen,expiresAt:Date.now()+TTL*1000}),{expirationTtl:TTL});
    return json({ok:true,screen},200,{'Set-Cookie':DEVICE+'='+token+'; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age='+TTL});
  }
  let schedule;try {schedule=hourly.config(body);} catch (_) {return json({ok:false,error:'invalid_schedule'},400);}
  await env.ACCESS.put(KEY,JSON.stringify(schedule));
  return json({ok:true,schedule});
}
