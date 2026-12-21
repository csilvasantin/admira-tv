import {readSession,accessFor,authHeaders} from '../_auth-session.js';
import catalog from '../../adcelerate/callao/surfaces.js';
import model from '../../adcelerate/callao/adjustment-model.js';

const table=`CREATE TABLE IF NOT EXISTS virtual_surface_adjustments (
 site TEXT NOT NULL, surface TEXT NOT NULL, pano TEXT NOT NULL,
 revision INTEGER NOT NULL, payload TEXT NOT NULL, previous_payload TEXT,
 updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 PRIMARY KEY(site,surface,pano))`;
const reply=(data,status=200)=>Response.json(data,{status,headers:authHeaders()});
async function editor(request,env){
 const session=await readSession(request,env);if(!session||session.lectura)return null;
 const access=await accessFor(env,session.email,'admira-tv',true);
 return access.allowed?session.email:null;
}
function publicRecord(row){
 try{
  const payload=JSON.parse(row.payload),s=catalog.get(payload.id),clean=model.validate(s,payload);
  if(clean)return {...clean,revision:row.revision,updatedAt:row.updated_at};
  // Keep the compare-and-swap revision after a code recalibration, but never
  // apply geometry measured against an older photograph/default calibration.
  return s&&payload.site==='callao'&&payload.pano===s.pano&&payload.base!==model.stamp(s)?{id:s.id,pano:s.pano,revision:row.revision,stale:true}:null;
 }catch{return null}
}
export async function onRequestGet({request,env}){
 if(new URL(request.url).searchParams.get('site')!=='callao')return reply({ok:false,error:'site'},400);
 if(!env.PROGRAMACION_DB)return reply({ok:false,error:'unavailable'},503);
 try{
  let rows=[];
  try{rows=(await env.PROGRAMACION_DB.prepare('SELECT payload,revision,updated_at FROM virtual_surface_adjustments WHERE site = ?').bind('callao').all()).results||[]}
  catch(error){if(!String(error).includes('no such table'))throw error}
  return reply({ok:true,site:'callao',canEdit:!!(await editor(request,env)),adjustments:rows.map(publicRecord).filter(Boolean)});
 }catch{return reply({ok:false,error:'unavailable'},503)}
}
export async function onRequestPut({request,env}){
 if(request.headers.get('Origin')!==new URL(request.url).origin)return reply({ok:false,error:'origin'},403);
 if(!/^application\/json\b/i.test(request.headers.get('Content-Type')||''))return reply({ok:false,error:'json_required'},415);
 const actor=await editor(request,env);if(!actor)return reply({ok:false,error:'access'},403);
 if(!env.PROGRAMACION_DB)return reply({ok:false,error:'unavailable'},503);
 let body;try{const raw=await request.text();if(raw.length>16000)return reply({ok:false,error:'too_large'},413);body=JSON.parse(raw)}catch{return reply({ok:false,error:'json'},400)}
 const clean=model.validate(catalog.get(body?.adjustment?.id),body?.adjustment),revision=body?.revision;
 if(!clean||!Number.isSafeInteger(revision)||revision<0)return reply({ok:false,error:'geometry'},400);
 const payload=JSON.stringify(clean),at=new Date().toISOString(),db=env.PROGRAMACION_DB;
 const statement=revision===0?
  db.prepare('INSERT INTO virtual_surface_adjustments (site,surface,pano,revision,payload,updated_at,updated_by) VALUES (?,?,?,1,?,?,?) ON CONFLICT(site,surface,pano) DO NOTHING RETURNING payload,revision,updated_at').bind('callao',clean.id,clean.pano,payload,at,actor):
  db.prepare('UPDATE virtual_surface_adjustments SET previous_payload=payload,payload=?,revision=revision+1,updated_at=?,updated_by=? WHERE site=? AND surface=? AND pano=? AND revision=? RETURNING payload,revision,updated_at').bind(payload,at,actor,'callao',clean.id,clean.pano,revision);
 try{
  const result=await db.batch([db.prepare(table),statement]),row=result[1]?.results?.[0];
  if(!row)return reply({ok:false,error:'conflict'},409);
  return reply({ok:true,adjustment:publicRecord(row)});
 }catch{return reply({ok:false,error:'unavailable'},503)}
}
