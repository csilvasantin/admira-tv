import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
import {onRequestGet,onRequestPost} from './functions/api/pong-telemetry.js';
import {panelDe,guardaPanel} from './functions/_panel-gate.js';
const {snapshot,install}=createRequire(import.meta.url)('./assets/pong-telemetry.js');
const authorize=async()=>({ok:true});
function fixture(){const records=new Map();return {records,env:{ACCESS:{put:async(k,v)=>records.set(k,v),get:async k=>records.get(k)||null}}};}
const body=(patch={})=>({screen:'p7-mupi',source:'player',v:'v.30.12.2026.r30.14:58',mode:'pong-completo',side:'completo',pong:'on',...patch});
const post=(f,b)=>onRequestPost({env:f.env,request:new Request('https://admira.tv/api/pong-telemetry',{method:'POST',body:JSON.stringify(b)})});
const read=(f,qs='',deps={authorize})=>onRequestGet({env:f.env,request:new Request('https://admira.tv/api/pong-telemetry?read=1'+qs)},deps);
function win(){const w={location:{search:'?screen=p7-mupi'},ADMIRA_VERSION:'v.30.12.2026.demo',document:{getElementById:()=>null},getComputedStyle:e=>e.style||{}};w.parent=w;return w;}
test('all visible states are measured, and preview/iframe never claims physical playback',()=>{
  const w=win();assert.equal(snapshot(w).mode,'playlist');w.ADM_PONG_FONDOS={active:true,side:'completo'};
  assert.equal(snapshot(w).mode,'pong-completo');w.ADM_PONG_FONDOS.side='sur';assert.equal(snapshot(w).mode,'pong');
  const ad={children:[{style:{opacity:'1'},hasAttribute:()=>true}]};w.document.getElementById=()=>ad;
  assert.equal(snapshot(w).mode,'cartela');ad.children.push({style:{opacity:'1'},hasAttribute:()=>false});assert.equal(snapshot(w).mode,'anuncio');
  ad.style={display:'none'};w.ADM_PONG_FONDOS.active=false;w.__ADTV_TELEMETRY_STATE=()=>({card:true});assert.equal(snapshot(w).mode,'cartela');
  w.__ADTV_PREVIO=true;assert.equal(snapshot(w).mode,'previo');assert.equal(snapshot(w).source,'preview');
  w.__ADTV_PREVIO=false;w.parent={};assert.equal(snapshot(w).source,'preview');
  w.location.search='?screen=unrelated';assert.equal(snapshot(w),null);
});
test('persistent shared storage, alias and preview isolation; no private fields retained',async()=>{
  const f=fixture();assert.equal((await post(f,body({screen:'terminator-philips',href:'private',ua:'private',err:'private'}))).status,200);
  await post(f,body({previo:1,source:'preview',mode:'previo',v:'v.1.preview'}));
  const d=await(await read(f)).json();assert.equal(d.screens['p7-mupi'].mode,'pong-completo');assert.equal(d.screens['terminator-philips'].aliasOf,'p7-mupi');
  assert.equal(d.previews['p7-mupi'].version,'v.1.preview');assert.equal(d.screens['admiranext05-b'],null);
  for(const field of ['ua','href','err','last']) assert.equal(field in d.screens['p7-mupi'],false);
  assert.equal(d.screens['p7-mupi'].fresh,true);
  const k=[...f.records.keys()].find(k=>k.endsWith(':player'));const old=JSON.parse(f.records.get(k));old.at-=120000;f.records.set(k,JSON.stringify(old));
  assert.equal((await(await read(f)).json()).screens['p7-mupi'].fresh,false);
});
test('05V and virtual records work independently',async()=>{
  const f=fixture();assert.equal((await post(f,body({screen:'admiranext05-b',mode:'anuncio',side:'sur'}))).status,200);
  assert.equal((await post(f,body({screen:'virtual-admiranext05-vertical',source:'virtual'}))).status,200);
  const d=await(await read(f)).json();assert.equal(d.screens['admiranext05-b'].mode,'anuncio');assert.equal(d.screens['p7-mupi'],null);
});
test('reads fail closed without session or permission; static view/demo also gated',async()=>{
  const f=fixture();await post(f,body());const r=await read(f,'',{});assert.equal(r.status,401);assert.equal((await r.json()).screens,undefined);
  const forbidden=await read(f,'',{authorize:async()=>({ok:false,status:403,error:'forbidden'})});assert.equal(forbidden.status,403);
  assert.equal(panelDe('/demo/pong-telemetry/telemetry.js'),'demo');
  assert.equal((await guardaPanel(new Request('https://admira.tv/demo/pong-telemetry/'),f.env)).status,401);
  assert.match(r.headers.get('Cache-Control'),/no-store/);
});
test('bad versions, source, mode and storage failure never acknowledged as saved',async()=>{
  const f=fixture();for(const b of [body({v:'https://private'}),body({mode:'secret'}),body({screen:'unknown'}),body({source:'virtual'}),body({side:'sur'}),body({source:undefined})]) assert.equal((await post(f,b)).status,400);
  assert.equal((await post({env:{}},body())).status,503);
  const r=await onRequestPost({env:f.env,request:new Request('https://admira.tv/api/pong-telemetry',{method:'POST',body:'!json'})});assert.equal(r.status,400);
});
test('GET fallback stores only diagnostics and GET reads never erase last report',async()=>{
  const f=fixture();const qs=new URLSearchParams(body({screen:'admiranext05-b',mode:'cartela'}));
  assert.equal((await onRequestGet({env:f.env,request:new Request('https://admira.tv/api/pong-telemetry?'+qs)})).status,200);
  await read(f,'&screen=admiranext05-b');assert.equal((await(await read(f)).json()).screens['admiranext05-b'].mode,'cartela');
});
test('emitter sends once, on state changes and heartbeat; fallback only after failed POST',async()=>{
  const w=win(), sent=[],images=[];let tick;w.document.readyState='complete';w.addEventListener=()=>{};w.setInterval=f=>(tick=f,1);w.clearInterval=()=>{};
  w.Image=function(){Object.defineProperty(this,'src',{set:s=>images.push(s)});};w.fetch=async(u,i)=>(sent.push(JSON.parse(i.body)),{ok:true});
  install(w);await new Promise(r=>setImmediate(r));assert.equal(sent.length,1);assert.equal(images.length,0);tick();assert.equal(sent.length,1);
  w.ADM_PONG_FONDOS={active:true,side:'completo'};tick();await new Promise(r=>setImmediate(r));assert.equal(sent.at(-1).mode,'pong-completo');
  w.fetch=async()=>({ok:false});w.ADM_PONG_FONDOS.active=false;tick();await new Promise(r=>setImmediate(r));assert.equal(images.length,1);
  const html=readFileSync(new URL('./canal.html',import.meta.url),'utf8');assert.match(html,/assets\/pong-telemetry.js/);assert.doesNotMatch(html,/var errs=\[\]/);
});
test('real session and player permission authorize API reads, expired session does not',async()=>{
  const f=fixture();f.records.set('admira-tv:auth:session:test-session',JSON.stringify({email:'tester',expiresAt:Date.now()+10000}));
  f.records.set('admira-tv:users:v3',JSON.stringify({v:3,projects:[{id:'admira-tv'},{id:'digitalsignage-player',parent:'admira-tv'}],users:[{email:'tester',status:'active',roles:{'digitalsignage-player':'viewer'}}]}));
  await post(f,body());const req=()=>new Request('https://admira.tv/api/pong-telemetry?read=1',{headers:{cookie:'__Host-atv_session=test-session'}});
  assert.equal((await onRequestGet({env:f.env,request:req()})).status,200);
  f.records.set('admira-tv:auth:session:test-session',JSON.stringify({email:'tester',expiresAt:1}));
  assert.equal((await onRequestGet({env:f.env,request:req()})).status,401);
});
