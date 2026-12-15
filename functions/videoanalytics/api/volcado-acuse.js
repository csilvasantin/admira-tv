import {authHeaders} from '../../_auth-session.js';

// Acuse de lectura del volcado por PortAventuraNeXT (Carlos, 15-12-2026).
// POST con Authorization: Bearer <VOLCADO_ACUSE_TOKEN>, body {destino, id}. Solo servidor a servidor.
const DESTINOS=new Set(['portaventuranext']);
const json=(data,status=200)=>Response.json(data,{status,headers:{...authHeaders(),'Cache-Control':'no-store'}});
function igual(a,b){
  if(typeof a!=='string'||typeof b!=='string'||!a.length||a.length!==b.length)return false;
  let d=0;for(let i=0;i<a.length;i++)d|=a.charCodeAt(i)^b.charCodeAt(i);return d===0;
}
export async function onRequestPost({request,env}){
  const secret=env.VOLCADO_ACUSE_TOKEN;
  if(!secret)return json({ok:false,error:'acuse_no_configurado'},503);
  const auth=request.headers.get('authorization')||'';
  if(!auth.startsWith('Bearer ')||!igual(auth.slice(7),secret))return json({ok:false,error:'unauthorized'},401);
  const db=env.VIDEO_ANALYTICS_DB;
  if(!db)return json({ok:false},503);
  let body;try{body=await request.json();}catch{return json({ok:false,error:'invalid_body'},400);}
  const destino=body?.destino??'portaventuranext', id=body?.id;
  if(!DESTINOS.has(destino)||!Number.isSafeInteger(id)||id<1)return json({ok:false,error:'datos_invalidos'},400);
  try{
    await db.prepare('CREATE TABLE IF NOT EXISTS xtore_volcados_acuses (id INTEGER PRIMARY KEY, destino TEXT NOT NULL, recibido INTEGER NOT NULL)').run();
    const row=(await db.prepare('SELECT id FROM xtore_volcados WHERE id = ? AND destino = ?').bind(id,destino).all()).results?.[0];
    if(!row)return json({ok:false,error:'volcado_desconocido'},404);
    await db.prepare('INSERT OR IGNORE INTO xtore_volcados_acuses (id, destino, recibido) VALUES (?, ?, ?)').bind(id,destino,Date.now()).run();
    const a=(await db.prepare('SELECT recibido FROM xtore_volcados_acuses WHERE id = ?').bind(id).all()).results?.[0];
    return json({ok:true,id,recibido:new Date(Number(a.recibido)).toISOString()});
  }catch{return json({ok:false,error:'acuse_unavailable'},503);}
}
export function onRequestGet(){return json({ok:false,error:'method'},405);}
