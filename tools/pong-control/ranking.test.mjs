import { test } from 'node:test';
import assert from 'node:assert/strict';
import { madridDay, cleanAlias, rankRows } from './ranking.mjs';
import worker, { PongControl, authenticated } from './worker.mjs';

function fixture() {
  const data = new Map();
  const storage = {
    get: async k => structuredClone(data.get(k)),
    put: async (k,v) => { if(typeof k === 'string') data.set(k,structuredClone(v)); else for(const [key,value] of Object.entries(k)) data.set(key,structuredClone(value)); },
    setAlarm: async () => {},
  };
  const control = new PongControl({ storage, blockConcurrencyWhile: f => f() });
  control.breaks = () => [];
  control.controlClock = c => ({ until:c.until, remaining:1, inBreak:false });
  return { control, data };
}
const origin = 'https://admira.tv/pong-control/api/';
const post = (op,body) => new Request(origin+op,{ method:'POST', body:JSON.stringify(body),headers:{'content-type':'application/json'} });
async function claim(f, alias='') {
  await f.control.load();
  return (await f.control.fetch(post('claim',{paddle:'norte',token:f.control.s.tokens.norte,alias}))).json();
}

test('Madrid winter and summer midnight', () => {
  assert.equal(madridDay('2026-12-30T22:59:59Z'),'2026-12-30');
  assert.equal(madridDay('2026-12-30T23:00:00Z'),'2026-12-31');
  assert.equal(madridDay('2026-07-30T22:00:00Z'),'2026-07-31');
});
test('Madrid DST transitions do not shift day', () => {
  for(const time of ['2026-03-29T00:59:59Z','2026-03-29T01:00:00Z']) assert.equal(madridDay(time),'2026-03-29');
  for(const time of ['2026-10-25T00:59:59Z','2026-10-25T01:00:00Z']) assert.equal(madridDay(time),'2026-10-25');
});
test('aliases optional, normalized and bounded', () => {
  assert.equal(cleanAlias(), ''); assert.equal(cleanAlias('  Jose\u0301  Uno '),'José Uno');
  assert.equal(cleanAlias('x'.repeat(20)), 'x'.repeat(20)); assert.equal(cleanAlias('x'.repeat(21)),null);
  for(const bad of ['<script>', 'x@y.test', 'a\nb', {}, '😀']) assert.equal(cleanAlias(bad),null);
});
test('ranking is deterministic and has no private session identifiers', () => {
  const rows = rankRows({secretA:{alias:'',number:1,points:2,joined:10}, secretB:{alias:'Dos',number:2,points:3,joined:20}});
  assert.deepEqual(rows,[{rank:1,alias:'Dos',number:2,points:3},{rank:2,alias:'',number:1,points:2}]);
});
test('ranking is bounded to 100 rows',()=>assert.equal(rankRows(Object.fromEntries(Array.from({length:110},(_,i)=>[i,{alias:'',number:i,points:i,joined:i}]))).length,100));
test('claim assigns a numbered anonymous participant', async () => {
  const f=fixture(); const result=await claim(f); assert.equal(result.ok,true);
  const rows=await (await f.control.fetch(new Request(origin+'ranking'))).json();
  assert.equal(rows.rows.length,1); assert.equal(rows.rows[0].number,1); assert.equal(rows.rows[0].alias,'');
});
test('invalid alias rejected without claiming', async () => {
  const f=fixture(); const result=await claim(f,'<bad>'); assert.equal(result.error,'alias'); assert.equal(f.control.s.control.norte,null);
});
test('only server goals during active control count; replay is idempotent', async () => {
  const f=fixture(); await claim(f,'Luz'); const c=f.control.s.control.norte;
  const goal={start:c.since+10,end:c.since+12010,winner:'norte'};
  f.control.breaks=()=>[goal,{start:c.since+20,end:c.since+12020,winner:'sur'}];
  await f.control.settle(c.since+100); await f.control.settle(c.since+200);
  const rows=f.data.get('ranking:'+madridDay(c.since));
  assert.equal(Object.values(rows)[0].points,1);
});
test('scores before claim and after expiry are ignored', async () => {
  const f=fixture(); await claim(f); const c=f.control.s.control.norte;
  f.control.s.rankingCursor=0;
  f.control.breaks=()=>[{start:c.since-10,winner:'norte'},{start:c.until,winner:'norte'}];
  await f.control.settle(c.until+1);
  assert.equal(Object.values(f.data.get('ranking:'+madridDay(c.since)))[0].points,0);
});
test('daily history survives new day and object restart', async () => {
  const f=fixture(); await f.control.load();
  const since=Date.parse('2026-12-30T22:59:30Z');
  f.control.s.control.norte={since,until:since+60000,player:'p',alias:'Luz',number:1};
  f.control.breaks=()=>[{start:since+10000,winner:'norte'},{start:since+40000,winner:'norte'}];
  await f.control.settle(since+50000);
  for(const day of ['2026-12-30','2026-12-31']) assert.equal(f.data.get('ranking:'+day).p.points,1);
  f.control.s=null; await f.control.load(); await f.control.settle(since+55000);
  assert.equal(f.data.get('ranking:2026-12-31').p.points,1);
});
test('alias collisions remain separate players', async () => {
  const f=fixture(); const first=await claim(f,'Luz');
  await f.control.fetch(post('release',{paddle:'norte',session:first.session}));
  await claim(f,'Luz'); const rows=await (await f.control.fetch(new Request(origin+'ranking'))).json();
  assert.equal(rows.rows.length,2); assert.notEqual(rows.rows[0].number, rows.rows[1].number);
});
test('invalid dates rejected', async()=>{
  const f=fixture(); for(const day of ['2026-02-31','bad','2026-13-01']) assert.equal((await f.control.fetch(new Request(origin+'ranking?day='+day))).status,400);
});
test('all public API operations require login', async()=>{
  for(const op of ['state','ranking','claim','input','release']) assert.equal((await worker.fetch(new Request(origin+op),{})).status,401);
});
test('real session validation fails closed',async()=>{
  const req=new Request(origin+'ranking',{headers:{cookie:'fake=value'}});
  assert.equal(await authenticated(req,async()=>Response.json({ok:true,allowed:false})),false);
  assert.equal(await authenticated(req,async()=>Response.json({ok:true,allowed:true,lectura:true})),false);
  assert.equal(await authenticated(req,async()=>{throw Error('offline')}),false);
  assert.equal(await authenticated(req,async()=>Response.json({ok:true,allowed:true})),true);
});
test('live ranking accepts only validated human login',async()=>{
  const req=new Request(origin+'ranking',{headers:{cookie:'fake=value','x-pong-login':'live'}});
  for(const tipo of ['dispositivo','invitado']) assert.equal(await authenticated(req,async()=>Response.json({ok:true,tipo})),false);
  assert.equal(await authenticated(req,async url=>{assert.equal(url,'https://www.admira.live/puerta/estado');return Response.json({ok:true,tipo:'google'})}),true);
});
test('real deterministic engine goals retain winner and settle once', async()=>{
  const data=new Map();
  const storage={get:async k=>structuredClone(data.get(k)), put:async(k,v)=>{for(const [a,b] of typeof k==='string'?[[k,v]]:Object.entries(k))data.set(a,structuredClone(b));},setAlarm:async()=>{}};
  const c=new PongControl({storage,blockConcurrencyWhile:f=>f()});
  await c.load();
  const epoch=Math.floor(Date.now()/600000)*600000;
  c.s.rankingCursor=epoch;
  c.controlClock=x=>({until:x.until});
  for(const [i,p] of ['norte','sur'].entries()) c.s.control[p]={since:epoch,until:epoch+600000,player:p,alias:p,number:i+1};
  const now=epoch+120000, goals=c.breaks(now).filter(b=>b.start>epoch && b.start<=now);
  assert.ok(goals.length>0);
  assert.ok(goals.every(b=>['norte','sur'].includes(b.winner)));
  await c.settle(now); await c.settle(now);
  assert.equal(Object.values(data.get('ranking:'+madridDay(now))).reduce((n,r)=>n+r.points,0),goals.length);
});
test('large and malformed claim payloads fail without mutating control',async()=>{
  const f=fixture();
  assert.equal((await f.control.fetch(new Request(origin+'claim',{method:'POST',body:'!'}))).status,400);
  assert.equal((await f.control.fetch(post('claim',{alias:'x'.repeat(3000)}))).status,413);
  assert.equal(f.control.s.control.norte,null);
});
test('credentialed CORS accepts both canonical TV origins and refuses unrelated sites',async()=>{
  for(const origin of ['https://admira.tv','https://www.admira.tv']) {
    const r=await worker.fetch(new Request('https://admira.tv/pong-control/api/state',{headers:{origin}}),{});
    assert.equal(r.status,401); assert.equal(r.headers.get('access-control-allow-origin'),origin);
    assert.equal(r.headers.get('access-control-allow-credentials'),'true');
  }
  const r=await worker.fetch(new Request('https://admira.tv/pong-control/api/state',{headers:{origin:'https://example.test'}}),{});
  assert.equal(r.headers.get('access-control-allow-origin'),null);
});
