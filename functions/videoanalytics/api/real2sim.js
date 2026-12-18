import {accessFor, authHeaders, readSession} from '../../_auth-session.js';
import {readDeviceSession} from '../../_dispositivo-analizador.js';

// «Real 2 Sim» (Carlos, 16-12-2026, t220u; foto del coche al pulsar cartela, 18-12-2026, t240u):
// el botón de Xtore manda el objetivo que el Modo Depredador acaba de cazar al simulador de PortAventuraNeXT,
// donde entra por la carretera en dorado y aparca en P. Admira con la cartela «Real Client».
// Viaja la categoría, atributos aproximados no identificativos y, en vehículos, una instantánea compacta JPEG/WebP
// (≤ 120 KB) del paso por delante de la Sneaker Store que solo se conserva durante la ventana de 15 minutos.
// POST: sesión de administrador de admira.tv desde el mismo origen (igual que «Volcar»), o la credencial propia del
// dispositivo analizador de Xtore (cookie HttpOnly __Host-atv_analizador, la del Chrome 24/7 con ?dispositivo=1), para que el
// quiosco envíe aunque la sesión de persona haya caducado (Carlos, 16-12-2026, t228u). Como mucho 1 cada 3 s.
// GET público (lo lee el servidor de PortAventuraNeXT): solo los envíos de los últimos 15 minutos.
const KINDS=new Set(['car','motorcycle','bicycle','person']);
const COLORES=new Set(['blanco','negro','gris','rojo','naranja','amarillo','verde','azul','marron']);
const ANTIGUEDAD=new Set(['nuevo','medio','antiguo']);
const TIPO=new Set(['electrica','clasica']);
const ACTITUD=new Set(['distraido','prisa']);
const CAMPOS=new Set(['kind','color','antiguedad','tipo','actitud','foto']);
export const FOTO_MAX=120000;
const FOTO_RE=/^data:image\/(?:jpeg|webp);base64,[A-Za-z0-9+/]+=*$/;
export const VENTANA_MS=15*60*1000;
const MIN_ENTRE_MS=3000;
const json=(data,status=200)=>Response.json(data,{status,headers:{...authHeaders(),'Cache-Control':'no-store'}});

async function ready(db){
  await db.prepare('CREATE TABLE IF NOT EXISTS xtore_real2sim (id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT NOT NULL, color TEXT, antiguedad TEXT, tipo TEXT, actitud TEXT, foto TEXT, ts INTEGER NOT NULL)').run();
  try{await db.prepare('ALTER TABLE xtore_real2sim ADD COLUMN foto TEXT').run();}catch{}
  await db.prepare('CREATE INDEX IF NOT EXISTS xtore_real2sim_ts ON xtore_real2sim (ts)').run();
}
export function limpiarFoto(foto){
  if(foto==null)return null;
  if(typeof foto!=='string'||foto.length>FOTO_MAX||!FOTO_RE.test(foto))return undefined;
  return foto;
}
export function limpiar(body){
  if(!body||typeof body!=='object'||Array.isArray(body))return null;
  if(Object.keys(body).some(k=>!CAMPOS.has(k)))return null;
  if(!KINDS.has(body.kind))return null;
  const v=(k,set)=>body[k]==null?null:set.has(body[k])?body[k]:undefined;
  const vehiculo=body.kind==='car'||body.kind==='motorcycle';
  const out={kind:body.kind,
    color:vehiculo?v('color',COLORES):null,
    antiguedad:vehiculo?v('antiguedad',ANTIGUEDAD):null,
    tipo:body.kind==='bicycle'?v('tipo',TIPO):null,
    actitud:body.kind==='person'?v('actitud',ACTITUD):null,
    foto:limpiarFoto(body.foto)};
  if(Object.values(out).some(x=>x===undefined))return null;
  return out;
}
const shape=r=>({id:Number(r.id),kind:r.kind,color:r.color||null,antiguedad:r.antiguedad||null,tipo:r.tipo||null,actitud:r.actitud||null,foto:r.foto||null,ts:new Date(Number(r.ts)).toISOString()});

export async function onRequestGet({env}){
  const db=env.VIDEO_ANALYTICS_DB;
  if(!db)return json({ok:false},503);
  try{
    await ready(db);
    const desde=Date.now()-VENTANA_MS;
    const rows=(await db.prepare('SELECT * FROM xtore_real2sim WHERE ts >= ? ORDER BY ts ASC, id ASC LIMIT 20').bind(desde).all()).results||[];
    return json({ok:true,ventanaMin:15,envios:rows.map(shape)});
  }catch{return json({ok:false},503);}
}

export async function onRequestPost({request,env}){
  try{
    const origin=new URL(request.url).origin;
    if(request.headers.get('content-type')?.split(';')[0]!=='application/json'||request.headers.get('origin')!==origin)return json({ok:false,error:'origin_or_type'},403);
    const session=await readSession(request,env);
    const device=session?null:await readDeviceSession(request,env);
    if(!session&&!device)return json({ok:false,error:'unauthorized'},401);
    if(!device&&!(await accessFor(env,session.email,'admira-tv',true)).allowed)return json({ok:false,error:'forbidden'},403);
    const db=env.VIDEO_ANALYTICS_DB;
    if(!db)return json({ok:false},503);
    let body;try{body=await request.json();}catch{return json({ok:false,error:'invalid_body'},400);}
    const e=limpiar(body);
    if(!e)return json({ok:false,error:'solo_categoria_y_atributos'},400);
    await ready(db);
    const now=Date.now();
    const ultimo=(await db.prepare('SELECT ts FROM xtore_real2sim ORDER BY ts DESC LIMIT 1').all()).results?.[0];
    if(ultimo&&now-Number(ultimo.ts)<MIN_ENTRE_MS)return json({ok:false,error:'demasiado_seguido'},429);
    await db.prepare('INSERT INTO xtore_real2sim (kind, color, antiguedad, tipo, actitud, foto, ts) VALUES (?, ?, ?, ?, ?, ?, ?)').bind(e.kind,e.color,e.antiguedad,e.tipo,e.actitud,e.foto,now).run();
    await db.prepare('UPDATE xtore_real2sim SET foto = NULL WHERE foto IS NOT NULL AND ts < ?').bind(now-VENTANA_MS).run();
    await db.prepare('DELETE FROM xtore_real2sim WHERE ts < ?').bind(now-24*3600*1000).run();
    const row=(await db.prepare('SELECT * FROM xtore_real2sim ORDER BY ts DESC, id DESC LIMIT 1').all()).results?.[0];
    return json({ok:true,envio:shape(row)});
  }catch{
    console.error(JSON.stringify({event:'xtore_real2sim_unavailable'}));
    return json({ok:false,error:'real2sim_unavailable'},503);
  }
}
