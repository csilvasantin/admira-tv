import {accessFor, authHeaders, readSession} from '../../_auth-session.js';
import {readDeviceSession} from '../../_dispositivo-analizador.js';
import {dayRange} from './pasos-horas.js';

// Evidencias de vehículos · Puerta Cam (Carlos, 14-12-2026): fotograma JPEG del vídeo analizado en el
// momento del paso, con fecha y hora de Madrid y clase grabadas en la imagen. Solo coches, motos y bicis.
// Lectura solo con sesión de administrador (igual que /proof). Retención: 30 días.
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const VEHICLES=new Set(['car','motorcycle','bicycle']);
const TTL=30*24*60*60*1000, MAX_JPEG=150000, MAX_BODY=220000;
const json=(data,status=200)=>Response.json(data,{status,headers:authHeaders()});
const madridDay=at=>new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Madrid',year:'numeric',month:'2-digit',day:'2-digit'}).format(at);
const madridHour=at=>Number(new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Madrid',hour:'2-digit',hourCycle:'h23'}).format(at));

async function readBody(request){
  const reader=request.body?.getReader(); if(!reader)throw new Error('body');
  const chunks=[];let length=0;
  while(true){const {done,value}=await reader.read();if(done)break;length+=value.byteLength;if(length>MAX_BODY){await reader.cancel();throw new Error('size');}chunks.push(value);}
  const bytes=new Uint8Array(length);let offset=0;for(const c of chunks){bytes.set(c,offset);offset+=c.byteLength;}
  return JSON.parse(new TextDecoder().decode(bytes));
}
function jpegBytes(value){
  if(typeof value!=='string'||!value.length||value.length>Math.ceil(MAX_JPEG*4/3)+4)return null;
  let raw;try{raw=Uint8Array.from(atob(value),c=>c.charCodeAt(0));}catch{return null;}
  if(raw.length<40||raw.length>MAX_JPEG||raw[0]!==0xff||raw[1]!==0xd8||raw[2]!==0xff)return null;
  return raw;
}
async function ready(db){
  await db.prepare('CREATE TABLE IF NOT EXISTS xtore_evidencias (id TEXT PRIMARY KEY, kind TEXT NOT NULL, at INTEGER NOT NULL, expires_at INTEGER NOT NULL, jpeg BLOB NOT NULL)').run();
  await db.prepare('CREATE INDEX IF NOT EXISTS xtore_evidencias_at ON xtore_evidencias (at)').run();
}

export async function onRequest({request,env}){
  try{
    if(!['GET','POST'].includes(request.method))return json({ok:false,error:'method'},405);
    const origin=new URL(request.url).origin;
    if(request.method==='POST'&&(request.headers.get('origin')!==origin||request.headers.get('content-type')?.split(';')[0]!=='application/json'))return json({ok:false,error:'origin_or_type'},403);
    const session=await readSession(request,env);
    // El dispositivo analizador solo escribe (POST); leer evidencias sigue exigiendo persona admin.
    const device=session||request.method!=='POST'?null:await readDeviceSession(request,env);
    if(!session&&!device)return json({ok:false,error:'unauthorized'},401);
    if(session&&!(await accessFor(env,session.email,'admira-tv',true)).allowed)return json({ok:false,error:'forbidden'},403);
    const db=env.VIDEO_ANALYTICS_DB;
    if(!db)return json({ok:false,error:'not_configured'},503);
    await ready(db);
    const now=Date.now();
    const params=new URL(request.url).searchParams;
    if(request.method==='GET'){
      const id=params.get('id');
      if(id!==null){
        if(!UUID.test(id))return json({ok:false,error:'invalid_id'},400);
        const row=(await db.prepare('SELECT jpeg, expires_at FROM xtore_evidencias WHERE id = ?').bind(id).all()).results?.[0];
        if(!row||Number(row.expires_at)<=now)return json({ok:false,error:'not_found'},404);
        let bytes=row.jpeg;
        if(Array.isArray(bytes))bytes=new Uint8Array(bytes);
        else if(!(bytes instanceof Uint8Array))bytes=new Uint8Array(bytes);
        return new Response(bytes,{status:200,headers:{...authHeaders(),'content-type':'image/jpeg','cache-control':'private, no-store','x-content-type-options':'nosniff'}});
      }
      const fecha=params.get('fecha')||madridDay(now);
      const range=dayRange(fecha);
      if(!range)return json({ok:false,error:'fecha_invalida'},400);
      const kind=params.get('kind');
      if(kind!==null&&!VEHICLES.has(kind))return json({ok:false,error:'invalid_kind'},400);
      await db.prepare('DELETE FROM xtore_evidencias WHERE expires_at < ?').bind(now).run();
      const {results}=await db.prepare('SELECT id, kind, at FROM xtore_evidencias WHERE at >= ? AND at < ? AND expires_at > ?'+(kind?' AND kind = ?':'')+' ORDER BY at ASC LIMIT 2000').bind(...(kind?[range.from,range.to,now,kind]:[range.from,range.to,now])).all();
      const items=(results||[]).map(r=>({id:r.id,kind:r.kind,at:Number(r.at),hora:madridHour(Number(r.at))}));
      // Pasos de vehículos del día, para saber cuántos tienen evidencia.
      const {results:counts}=await db.prepare("SELECT kind, COUNT(*) AS total FROM xtore_passages WHERE at >= ? AND at < ? AND kind IN ('car','motorcycle','bicycle') GROUP BY kind").bind(range.from,range.to).all();
      return json({ok:true,fecha,timezone:'Europe/Madrid',retencionDias:30,items,vehiculos:Object.fromEntries((counts||[]).map(r=>[r.kind,Number(r.total)]))});
    }
    let body;try{body=await readBody(request);}catch{return json({ok:false,error:'invalid_body'},400);}
    if(!body||Object.keys(body).some(k=>k!=='id'&&k!=='jpeg')||!UUID.test(body.id||''))return json({ok:false,error:'invalid_evidence'},400);
    const jpeg=jpegBytes(body.jpeg);if(!jpeg)return json({ok:false,error:'invalid_jpeg'},400);
    const passage=(await db.prepare('SELECT kind, at FROM xtore_passages WHERE id = ?').bind(body.id).all()).results?.[0];
    if(!passage)return json({ok:false,error:'unknown_event'},404);
    if(!VEHICLES.has(passage.kind))return json({ok:false,error:passage.kind==='person'?'person_photo_omitted':'not_vehicle'},400);
    if(now-Number(passage.at)>TTL)return json({ok:false,error:'expired'},400);
    await db.prepare('INSERT INTO xtore_evidencias (id, kind, at, expires_at, jpeg) VALUES (?, ?, ?, ?, ?) ON CONFLICT(id) DO NOTHING').bind(body.id,passage.kind,passage.at,Number(passage.at)+TTL,jpeg).run();
    return json({ok:true,id:body.id,ttl_ms:TTL});
  }catch{
    console.error(JSON.stringify({event:'xtore_evidencias_unavailable'}));
    return json({ok:false,error:'evidencias_unavailable'},503);
  }
}
