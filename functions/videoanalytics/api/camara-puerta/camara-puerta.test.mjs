import test from 'node:test';
import assert from 'node:assert/strict';
import {onRequest, resetCache, openRef} from './[[ruta]].js';

const SECRET='test-secret-not-real-0123456789';
const TICKET='TICKETSECRETVALUE123';
const DIR='https://digitaltwin.ieu.ai/hub/streams/'+TICKET+'/';
const access=()=>({get:async k=>k.endsWith(':tok')?JSON.stringify({email:'csilva@admira.com',expiresAt:Date.now()+3_600_000}):k.endsWith(':nadie')?JSON.stringify({email:'nadie@example.com',expiresAt:Date.now()+3_600_000}):k.endsWith(':lec')?JSON.stringify({email:'lectura@merovingio.box',lectura:true,sid:'x',expiresAt:Date.now()+3_600_000}):null});
const env=()=>({DIGITALTWIN_HUB_TOKEN:SECRET,ACCESS:access()});
function upstreamMock(){
  const calls=[];
  const impl=async(url,options={})=>{
    url=String(url);calls.push(url);
    if(url==='https://digitaltwin.ieu.ai/hub/mcp'){
      const body=JSON.parse(options.body);
      assert.equal(body.params.name,'get_camera_stream');
      assert.deepEqual(body.params.arguments,{site_id:'store',device_id:'puerta_entrada_hikvision'});
      const info={url:DIR+'index.m3u8',expires_at:new Date(Date.now()+12*3600_000).toISOString()};
      return new Response('event: message\ndata: '+JSON.stringify({jsonrpc:'2.0',id:1,result:{content:[{type:'text',text:JSON.stringify(info)}]}}),{status:200});
    }
    if(url===DIR+'index.m3u8')return new Response('#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=1,RESOLUTION=1280x720\nvideo.m3u8?session=abc\n',{status:200,headers:{'content-type':'application/vnd.apple.mpegurl'}});
    if(url.startsWith(DIR+'video.m3u8'))return new Response('#EXTM3U\n#EXTINF:2,\nseg1.ts?session=abc&cookieCheck=1\n',{headers:{'content-type':'application/vnd.apple.mpegurl'}});
    if(url.startsWith(DIR+'seg1.ts'))return new Response(new Uint8Array([0x47,1,2]),{headers:{'content-type':'video/mp2t'}});
    return new Response('nope',{status:404});
  };
  return {impl,calls};
}
const call=(path,{cookie='__Host-atv_session=tok',e=env(),impl,method='GET'}={})=>onRequest({request:new Request('https://admira.tv/videoanalytics/api/camara-puerta/'+path,{method,headers:cookie?{cookie}:{}}),env:e,params:{ruta:path.split('/')}},{fetchImpl:impl});

test('sin sesión 401, sin rol admin 403, lectura 403',async()=>{
  resetCache();const {impl}=upstreamMock();
  assert.equal((await call('index.m3u8',{cookie:'',impl})).status,401);
  assert.equal((await call('index.m3u8',{cookie:'__Host-atv_session=nadie',impl})).status,403);
  assert.equal((await call('index.m3u8',{cookie:'__Host-atv_session=lec',impl})).status,403);
});

test('sin secreto 503',async()=>{
  resetCache();const {impl}=upstreamMock();
  assert.equal((await call('index.m3u8',{e:{ACCESS:access()},impl})).status,503);
});

test('proxy: listas reescritas sin ticket ni ruta del hub, segmento intacto',async()=>{
  resetCache();const {impl}=upstreamMock();
  let r=await call('index.m3u8',{impl});assert.equal(r.status,200);
  const master=await r.text();
  assert.ok(!master.includes(TICKET)&&!master.includes('/hub/streams/')&&!master.includes('digitaltwin'));
  const media=master.split('\n').find(l=>l.startsWith('/videoanalytics/api/camara-puerta/r/'))?.replace('/videoanalytics/api/camara-puerta/','');assert.ok(media);
  r=await call(media,{impl});assert.equal(r.status,200);
  const list=await r.text();assert.ok(!list.includes(TICKET)&&!list.includes('session=abc'));
  const seg=list.split('\n').find(l=>l.startsWith('/videoanalytics/api/camara-puerta/r/'))?.replace('/videoanalytics/api/camara-puerta/','');assert.ok(seg);
  r=await call(seg,{impl});assert.equal(r.status,200);assert.equal(r.headers.get('content-type'),'video/mp2t');
  assert.deepEqual([...new Uint8Array(await r.arrayBuffer())],[0x47,1,2]);
  assert.equal(await openRef(SECRET,seg.slice(2)),'seg1.ts?session=abc&cookieCheck=1');
  r=await call('estado',{impl});const estado=await r.text();assert.ok(!estado.includes(TICKET));assert.equal(JSON.parse(estado).ok,true);
});

test('referencia manipulada 404; POST 405; ruta desconocida 404',async()=>{
  resetCache();const {impl}=upstreamMock();
  assert.equal((await call('r/AAAAAAAAAAAAAAAAAAAAAAAAAAAA',{impl})).status,404);
  assert.equal((await call('index.m3u8',{impl,method:'POST'})).status,405);
  assert.equal((await call('otra',{impl})).status,404);
});

test('la caché del ticket evita pedir al hub en cada petición',async()=>{
  resetCache();const {impl,calls}=upstreamMock();
  await call('index.m3u8',{impl});await call('index.m3u8',{impl});
  assert.equal(calls.filter(u=>u.endsWith('/hub/mcp')).length,1);
});

test('las referencias selladas son estables entre recargas (sin parpadeo en negro)',async()=>{
  const {sealRef}=await import('./[[ruta]].js');
  const a=await sealRef(SECRET,'media.m3u8?session=abc');
  const b=await sealRef(SECRET,'media.m3u8?session=abc');
  assert.equal(a,b);
  assert.notEqual(a,await sealRef(SECRET,'media.m3u8?session=abd'));
  assert.equal(await openRef(SECRET,a),'media.m3u8?session=abc');
});
