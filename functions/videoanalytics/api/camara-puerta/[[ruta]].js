import {accessFor, authHeaders, readSession} from '../../../_auth-session.js';
import {readDeviceSession} from '../../../_dispositivo-analizador.js';

// Puerta Cam directa desde el hub MCP de Digital Twin (Carlos / Agus, 14-12-2026).
// El Worker pide al hub una URL HLS firmada (caduca ~12 h) con el secreto DIGITALTWIN_HUB_TOKEN y
// hace de PROXY de la lista maestra, las listas de medios y los segmentos. La URL firmada y el token
// nunca salen del servidor: el navegador solo ve rutas propias con referencias cifradas (AES-GCM,
// clave derivada del propio secreto). Nada de lo que se reenvía contiene la URL firmada.
// Acceso: la misma sesión de administrador que exigen evidencias, proof y el latido del análisis.
const HUB='https://digitaltwin.ieu.ai/hub/mcp';
const SITE='store', DEVICE='puerta_entrada_hikvision';
const UPSTREAM_ORIGIN='https://digitaltwin.ieu.ai';
const PREFIX='/videoanalytics/api/camara-puerta/';
const RENEW_MARGIN_MS=30*60*1000;
const MAX_PLAYLIST=512*1024;
const TOKEN_RE=/^[A-Za-z0-9_-]{16,1024}$/;

const json=(data,status=200)=>Response.json(data,{status,headers:{...authHeaders(),'cache-control':'private, no-store'}});

// Caché por isolate: URL firmada y caducidad. Nunca se serializa hacia fuera.
let cached=null, pending=null;
export function resetCache(){cached=null;pending=null;}

export function parseRpc(text){
  const line=String(text).split('\n').find(l=>l.startsWith('data:'));
  return JSON.parse(line?line.slice(5):text);
}

async function askHub(env,fetchImpl,now){
  const response=await fetchImpl(HUB,{method:'POST',headers:{'Content-Type':'application/json',Accept:'application/json, text/event-stream',Authorization:`Bearer ${env.DIGITALTWIN_HUB_TOKEN}`,'User-Agent':'admira-tv-xtore-hub/1'},
    body:JSON.stringify({jsonrpc:'2.0',id:now,method:'tools/call',params:{name:'get_camera_stream',arguments:{site_id:SITE,device_id:DEVICE}}}),signal:AbortSignal.timeout(10000)});
  if(!response.ok)throw Object.assign(new Error('hub_http'),{code:response.status===401||response.status===403?'hub_unauthorized':'hub_unavailable'});
  const data=parseRpc(await response.text());
  if(data.error||data.result?.isError)throw Object.assign(new Error('hub_rpc'),{code:'hub_rejected'});
  const info=JSON.parse(data.result?.content?.[0]?.text||'{}');
  const url=new URL(String(info.url||''));
  if(url.origin!==UPSTREAM_ORIGIN||!url.pathname.startsWith('/hub/streams/'))throw Object.assign(new Error('hub_url'),{code:'hub_rejected'});
  let expires=Date.parse(info.expires_at);
  if(!Number.isFinite(expires))expires=now+11*60*60*1000;
  return {url:url.href,dir:new URL('./',url).href,expires};
}

async function signed(env,fetchImpl,now,{force=false}={}){
  if(!force&&cached&&cached.expires-RENEW_MARGIN_MS>now)return cached;
  if(!pending)pending=askHub(env,fetchImpl,now).then(v=>(cached=v)).finally(()=>{pending=null;});
  return pending;
}

const enc=new TextEncoder(), dec=new TextDecoder();
const b64u=bytes=>{let s='';for(const b of bytes)s+=String.fromCharCode(b);return btoa(s).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');};
const unb64u=text=>{const s=atob(text.replace(/-/g,'+').replace(/_/g,'/')+'==='.slice((text.length+3)%4));return Uint8Array.from(s,c=>c.charCodeAt(0));};
async function aesKey(secret){
  const material=await crypto.subtle.digest('SHA-256',enc.encode('admira-tv/camara-puerta/refs/v1|'+secret));
  return crypto.subtle.importKey('raw',material,{name:'AES-GCM'},false,['encrypt','decrypt']);
}
// IV determinista (HMAC de la referencia): la misma referencia da siempre el mismo token. Con IV aleatorio,
// cada recarga de la lista cambiaba las URL de los segmentos y hls.js daba «media sequence mismatch»,
// recargaba el flujo y el vídeo parpadeaba en negro cada pocos segundos (Carlos, 14-12-2026).
async function derivedIv(secret,ref){
  const key=await crypto.subtle.importKey('raw',await crypto.subtle.digest('SHA-256',enc.encode('admira-tv/camara-puerta/iv/v1|'+secret)),{name:'HMAC',hash:'SHA-256'},false,['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC',key,enc.encode(ref))).slice(0,12);
}
export async function sealRef(secret,ref){
  const iv=await derivedIv(secret,ref);
  const body=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv},await aesKey(secret),enc.encode(ref)));
  const out=new Uint8Array(iv.length+body.length);out.set(iv);out.set(body,iv.length);
  return b64u(out);
}
export async function openRef(secret,token){
  if(!TOKEN_RE.test(token))return null;
  try{
    const raw=unb64u(token);
    return dec.decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:raw.slice(0,12)},await aesKey(secret),raw.slice(12)));
  }catch{return null;}
}

// Una referencia es «nombre?consulta» relativa a la carpeta del ticket. Solo dentro de esa carpeta.
export function safeRef(ref,dir){
  if(typeof ref!=='string'||!ref||ref.length>2048||/[\r\n]/.test(ref))return null;
  let target;try{target=new URL(ref,dir);}catch{return null;}
  if(target.origin!==UPSTREAM_ORIGIN||!target.href.startsWith(dir)||target.pathname.slice(dir.length).includes('/'))return null;
  return target.href;
}
function refOf(absolute,dir){
  const u=new URL(absolute);
  return u.href.slice(dir.length);
}

export async function rewritePlaylist(text,playlistUrl,dir,secret){
  const out=[];
  const link=async uri=>{
    const abs=safeRef(new URL(uri,playlistUrl).href,dir);
    if(!abs)throw new Error('foreign_uri');
    return PREFIX+'r/'+await sealRef(secret,refOf(abs,dir));
  };
  for(const raw of String(text).split(/\r?\n/)){
    const line=raw.trim();
    if(!line){out.push('');continue;}
    if(line.startsWith('#')){
      let rewritten=line;
      const m=/URI="([^"]*)"/.exec(line);
      if(m)rewritten=line.replace(m[0],`URI="${await link(m[1])}"`);
      out.push(rewritten);continue;
    }
    out.push(await link(line));
  }
  return out.join('\n')+'\n';
}

async function upstream(env,fetchImpl,now,target,{range}={}){
  const headers={'User-Agent':'admira-tv-xtore-hub/1'};
  if(range)headers.Range=range;
  return fetchImpl(target,{headers,signal:AbortSignal.timeout(15000)});
}

export async function onRequest({request,env,params},deps={}){
  const fetchImpl=deps.fetchImpl||fetch, now=(deps.now||Date.now)();
  try{
    if(!['GET','HEAD'].includes(request.method))return json({ok:false,error:'method'},405);
    if(request.headers.get('sec-fetch-site')==='cross-site')return json({ok:false,error:'cross_site'},403);
    const session=await readSession(request,env);
    // Dispositivo analizador 24/7 (sin persona): solo si no hay sesión humana. Ver _dispositivo-analizador.js.
    const device=session?null:await readDeviceSession(request,env);
    if(!session&&!device)return json({ok:false,error:'unauthorized'},401);
    if(session&&(session.lectura||!(await accessFor(env,session.email,'admira-tv',true)).allowed))return json({ok:false,error:'forbidden'},403);
    if(!env.DIGITALTWIN_HUB_TOKEN)return json({ok:false,error:'hub_not_configured'},503);

    const parts=Array.isArray(params?.ruta)?params.ruta:(params?.ruta?[params.ruta]:[]);
    const url=new URL(request.url);
    let kind, ref=null;
    if(parts.length===1&&parts[0]==='index.m3u8')kind='master';
    else if(parts.length===1&&parts[0]==='estado')kind='status';
    else if(parts.length===2&&parts[0]==='r'){kind='ref';ref=await openRef(env.DIGITALTWIN_HUB_TOKEN,parts[1]);if(ref===null)return json({ok:false,error:'invalid_ref'},404);}
    else return json({ok:false,error:'not_found'},404);

    let ticket=await signed(env,fetchImpl,now);
    if(kind==='status')return json({ok:true,fuente:'hub',camara:DEVICE,caduca:new Date(ticket.expires).toISOString()});

    const fetchTarget=async t=>{
      const target=kind==='master'?t.url:safeRef(ref,t.dir);
      if(!target)return {bad:true};
      let response=await upstream(env,fetchImpl,now,target,{range:request.headers.get('range')});
      if([401,403,404,410].includes(response.status)){
        // Ticket caducado o revocado: se pide otro al hub y se reintenta una vez.
        t=await signed(env,fetchImpl,now,{force:true});
        const retry=kind==='master'?t.url:safeRef(ref,t.dir);
        // Una referencia de un ticket anterior no vale con el nuevo: el reproductor recarga la lista maestra.
        if(!retry)return {stale:true};
        response=await upstream(env,fetchImpl,now,retry,{range:request.headers.get('range')});
        return {response,ticket:t,target:retry};
      }
      return {response,ticket:t,target};
    };
    const got=await fetchTarget(ticket);
    if(got.bad)return json({ok:false,error:'invalid_ref'},404);
    if(got.stale)return json({ok:false,error:'stale_ref'},410);
    const response=got.response;
    if(!response.ok&&response.status!==206)return json({ok:false,error:'upstream',status:response.status},502);

    const type=response.headers.get('content-type')||'';
    const isPlaylist=kind==='master'||/mpegurl/i.test(type)||/\.m3u8(\?|$)/i.test(got.target);
    const common={...authHeaders(),'cache-control':'private, no-store','cross-origin-resource-policy':'same-origin'};
    if(isPlaylist){
      const text=await response.text();
      if(text.length>MAX_PLAYLIST||!text.trimStart().startsWith('#EXTM3U'))return json({ok:false,error:'bad_playlist'},502);
      const body=await rewritePlaylist(text,got.target,got.ticket.dir,env.DIGITALTWIN_HUB_TOKEN);
      // Defensa final: si por lo que sea quedara algo del ticket, no se entrega.
      const ticketId=new URL(got.ticket.dir).pathname.split('/').filter(Boolean).pop();
      if(body.includes('/hub/streams/')||(ticketId&&body.includes(ticketId)))return json({ok:false,error:'leak_guard'},502);
      return new Response(request.method==='HEAD'?null:body,{status:200,headers:{...common,'content-type':'application/vnd.apple.mpegurl'}});
    }
    const headers={...common,'content-type':type||'video/mp2t'};
    for(const h of ['content-length','content-range','accept-ranges'])if(response.headers.get(h))headers[h]=response.headers.get(h);
    return new Response(request.method==='HEAD'?null:response.body,{status:response.status,headers});
  }catch(error){
    const code=error?.code||'camara_puerta_unavailable';
    console.error(JSON.stringify({event:'xtore_camara_puerta_unavailable',code}));
    return json({ok:false,error:code},code==='hub_unauthorized'?502:503);
  }
}
