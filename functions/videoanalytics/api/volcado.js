import {accessFor, authHeaders, readSession} from '../../_auth-session.js';

// «Volcar a Xperiencia» (Carlos, 14-12-2026): registra un volcado de los recuentos de un día hacia un
// destino Xperiencia (por ahora PortAventuraNeXT: coches/motos/bicis → P. Admira, personas → FerrariLand).
// POST solo administrador. GET público: solo recuentos y hora del último volcado por destino.
const DESTINOS=new Set(['portaventuranext']);
const KEYS=['persona','coche','moto','bici'];
const json=(data,status=200,cache='no-store')=>Response.json(data,{status,headers:{...authHeaders(),'Cache-Control':cache}});
const madridDay=at=>new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Madrid',year:'numeric',month:'2-digit',day:'2-digit'}).format(at);
function igualSeguro(a,b){
  if(typeof a!=='string'||typeof b!=='string'||!a.length||a.length!==b.length)return false;
  let d=0;for(let i=0;i<a.length;i++)d|=a.charCodeAt(i)^b.charCodeAt(i);return d===0;
}
// true = llamada del servidor de admira.live con el secreto; 'mal' = trae Authorization pero no vale; false = sin Authorization.
async function servidorWin95(request,env){
  const auth=request.headers.get('authorization')||'';
  if(!auth)return false;
  const secret=env.VOLCADO_WIN95_TOKEN;
  if(!secret||secret.length<32||!auth.startsWith('Bearer ')||!igualSeguro(auth.slice(7),secret))return 'mal';
  return true;
}

async function ready(db){
  await db.prepare('CREATE TABLE IF NOT EXISTS xtore_volcados_acuses (id INTEGER PRIMARY KEY, destino TEXT NOT NULL, recibido INTEGER NOT NULL)').run();
  await db.prepare('CREATE TABLE IF NOT EXISTS xtore_volcados (id INTEGER PRIMARY KEY AUTOINCREMENT, destino TEXT NOT NULL, fecha TEXT NOT NULL, persona INTEGER NOT NULL, coche INTEGER NOT NULL, moto INTEGER NOT NULL, bici INTEGER NOT NULL, ts INTEGER NOT NULL)').run();
  await db.prepare('CREATE INDEX IF NOT EXISTS xtore_volcados_destino ON xtore_volcados (destino, ts)').run();
}
const shape=row=>row?{destino:row.destino,fecha:row.fecha,persona:Number(row.persona),coche:Number(row.coche),moto:Number(row.moto),bici:Number(row.bici),
  vehiculos:Number(row.coche)+Number(row.moto)+Number(row.bici),ts:new Date(Number(row.ts)).toISOString(),id:Number(row.id)}:null;

export async function onRequestGet({request,env}){
  const db=env.VIDEO_ANALYTICS_DB;
  if(!db)return json({ok:false},503);
  const destino=new URL(request.url).searchParams.get('destino')||'portaventuranext';
  if(!DESTINOS.has(destino))return json({ok:false,error:'destino_invalido'},400);
  try{
    await ready(db);
    const row=(await db.prepare('SELECT * FROM xtore_volcados WHERE destino = ? ORDER BY ts DESC, id DESC LIMIT 1').bind(destino).all()).results?.[0];
    const v=shape(row);
    // Acuse de PortAventuraNeXT (Carlos, 15-12-2026): cuándo su proxy leyó este volcado.
    if(v){const a=(await db.prepare('SELECT recibido FROM xtore_volcados_acuses WHERE id = ? AND destino = ?').bind(v.id,destino).all()).results?.[0];
      v.recibido=a?new Date(Number(a.recibido)).toISOString():null;}
    return json({ok:true,destino,volcado:v},200,'no-store');
  }catch{return json({ok:false},503);}
}

export async function onRequestPost({request,env}){
  try{
    const origin=new URL(request.url).origin;
    if(request.headers.get('content-type')?.split(';')[0]!=='application/json')return json({ok:false,error:'origin_or_type'},403);
    // Servidor a servidor (Carlos, 16-12-2026): el botón «Poner todo en marcha» de la demo Win95 en admira.live
    // vuelca desde el servidor de admira.live con el secreto compartido VOLCADO_WIN95_TOKEN. Así no depende de
    // ventanas emergentes ni de la sesión de administrador de admira.tv en el navegador. El secreto nunca sale al navegador.
    const servidor=await servidorWin95(request,env);
    if(servidor==='mal')return json({ok:false,error:'unauthorized'},401);
    if(!servidor){
      if(request.headers.get('origin')!==origin)return json({ok:false,error:'origin_or_type'},403);
      const session=await readSession(request,env);
      if(!session)return json({ok:false,error:'unauthorized'},401);
      if(!(await accessFor(env,session.email,'admira-tv',true)).allowed)return json({ok:false,error:'forbidden'},403);
    }
    const db=env.VIDEO_ANALYTICS_DB;
    if(!db)return json({ok:false},503);
    let body;try{body=await request.json();}catch{return json({ok:false,error:'invalid_body'},400);}
    const destino=body?.destino??'portaventuranext';
    if(!DESTINOS.has(destino))return json({ok:false,error:'destino_invalido'},400);
    const now=Date.now(), today=madridDay(now);
    const fecha=body?.fecha??today;
    if(!/^\d{4}-\d{2}-\d{2}$/.test(fecha)||fecha>today)return json({ok:false,error:'fecha_invalida'},400);
    await ready(db);
    let counts;
    if(KEYS.every(k=>body?.[k]===undefined)){
      // Sin recuentos explícitos: se toman los del día desde xtore_passages (mismos criterios que pasos-hoy).
      const {dayRange}=await import('./pasos-horas.js');
      const range=dayRange(fecha); if(!range)return json({ok:false,error:'fecha_invalida'},400);
      const hasta=fecha===today?now:range.to-1;
      const r=(await db.prepare("SELECT COUNT(CASE WHEN kind='person' THEN 1 END) AS persona, COUNT(CASE WHEN kind='car' THEN 1 END) AS coche, COUNT(CASE WHEN kind='motorcycle' THEN 1 END) AS moto, COUNT(CASE WHEN kind='bicycle' THEN 1 END) AS bici FROM xtore_passages WHERE at >= ? AND at <= ?").bind(range.from,hasta).all()).results?.[0]||{};
      counts=Object.fromEntries(KEYS.map(k=>[k,Number(r[k])||0]));
    }else{
      if(!KEYS.every(k=>Number.isSafeInteger(body[k])&&body[k]>=0&&body[k]<=1000000))return json({ok:false,error:'recuentos_invalidos'},400);
      counts=Object.fromEntries(KEYS.map(k=>[k,body[k]]));
    }
    await db.prepare('INSERT INTO xtore_volcados (destino, fecha, persona, coche, moto, bici, ts) VALUES (?, ?, ?, ?, ?, ?, ?)').bind(destino,fecha,counts.persona,counts.coche,counts.moto,counts.bici,now).run();
    const row=(await db.prepare('SELECT * FROM xtore_volcados WHERE destino = ? ORDER BY ts DESC, id DESC LIMIT 1').bind(destino).all()).results?.[0];
    return json({ok:true,destino,volcado:shape(row)});
  }catch{
    console.error(JSON.stringify({event:'xtore_volcado_unavailable'}));
    return json({ok:false,error:'volcado_unavailable'},503);
  }
}

