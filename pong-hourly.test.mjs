import test from 'node:test';
import assert from 'node:assert/strict';
import hourly from './assets/pong-hourly.js';
import pong from './assets/pong-fondos.js';
import {onRequestGet,onRequestPost} from './functions/api/pong-schedule.js';
import {guardaPanel} from './functions/_panel-gate.js';
const base=Date.UTC(2026,11,30,16), cfg={enabled:true,minute:0,durationSeconds:180};
function runner(screen='admiranext01-b',at=base-1){let now=at;const calls=[];const r=hourly.createRunner({screen,now:()=>now,start:(side,slot)=>calls.push(['start',side,slot.start]),stop:slot=>calls.push(['stop',slot.end])});return {r,calls,set:at=>{now=at;return r.tick();},update:c=>r.update(c)};}
test('disabled by default; strict minute, duration and boolean validation',()=>{
 assert.equal(hourly.slotAt(hourly.DEFAULT,base),null);
 for(const c of [{...cfg,enabled:'true'},{...cfg,minute:60},{...cfg,minute:-1},{...cfg,minute:2.5},{...cfg,durationSeconds:0},{...cfg,durationSeconds:1801}])assert.throws(()=>hourly.config(c));
});
test('three screens start automatically and return at exactly 180 seconds including ads',()=>{
 for(const screen of ['admiranext01-b','admiranext05-b','p7-mupi','terminator-philips']){
 const t=runner(screen);t.update(cfg);assert.equal(t.calls.length,0);t.set(base);assert.equal(t.calls[0][1],hourly.sideFor(screen));
 t.set(base+179999);assert.equal(t.calls.length,1);t.set(base+180000);assert.equal(t.calls.length,2);t.set(base+180001);assert.equal(t.calls.length,2);
 t.set(base+3600000);assert.equal(t.calls.length,2,'stale configuration cannot start another match');
 t.update(cfg);assert.equal(t.calls.length,3);
 }
 assert.equal(hourly.sideFor('arbitrary-screen'),null);
});
test('minute 59 crosses hour, reload joins remaining time; no delayed replay',()=>{
 const c={...cfg,minute:59};const t=runner('p7-mupi',base+3600000+30000);t.update(c);assert.equal(t.calls[0][2],base+59*60000);
 t.set(base+62*60000);assert.equal(t.calls[1][0],'stop');
 const late=runner('p7-mupi',base+63*60000);late.update(c);assert.equal(late.calls.length,0);
});
test('operator cancellation suppresses current slot and next hour can start',()=>{
 const t=runner('p7-mupi',base);t.update(cfg);t.r.cancel();t.update(cfg);assert.equal(t.calls.length,2);t.set(base+3600000);t.update(cfg);assert.equal(t.calls.length,3);
});
test('disable immediately restores playlist; duration edit and destroy restore it',()=>{
 const t=runner('p7-mupi',base);t.update(cfg);t.set(base+30000);t.update({...cfg,enabled:false});assert.equal(t.calls.length,2);
 const u=runner('p7-mupi',base);u.update(cfg);u.set(base+45000);u.update({...cfg,durationSeconds:30});assert.equal(u.calls.length,2);u.r.destroy();assert.equal(u.calls.length,2);
});
test('fresh match uses slot epoch even across a 10-minute engine boundary; ads remain deterministic',()=>{
 const a=pong.createEngine(),b=pong.createEngine(),start=base+9*60000;a.setEpoch(start);b.setEpoch(start);
 assert.equal(a.stateAt(start).scoreNorte+a.stateAt(start).scoreSur,0);let ads=0;
 for(let t=0;t<180000;t+=500){const x=a.stateAt(start+t);assert.deepEqual(x,b.stateAt(start+t));assert.equal(x.epoch,start);if(x.inBreak)ads++;}assert.ok(ads>0);
 a.setEpoch(null);assert.equal(a.stateAt(start+120000).epoch,Math.floor((start+120000)/pong.MATCH_MS)*pong.MATCH_MS);
});
function store(){const m=new Map();return {get:async(k,type)=>{const v=m.get(k)||null;return type==='json'&&v?JSON.parse(v):v;},put:async(k,v)=>m.set(k,v),m};}
const origin='https://admira.tv';
async function admin(env){const token='test-admin-session';await env.ACCESS.put('admira-tv:auth:session:'+token,JSON.stringify({email:'admin@example.invalid',expiresAt:Date.now()+60000}));await env.ACCESS.put('admira-tv:users:v3',JSON.stringify({v:3,projects:[{id:'admira-tv'},{id:'digitalsignage-player',parent:'admira-tv'}],users:[{email:'admin@example.invalid',status:'active',roles:{'admira-tv':'admin','digitalsignage-player':'admin'}}]}));return '__Host-atv_session='+token;}
const request=(body,cookie='',headers={})=>new Request(origin+'/api/pong-schedule',{method:'POST',headers:{Origin:origin,Cookie:cookie,'Content-Type':'application/json',...headers},body:JSON.stringify(body)});
test('new schedule endpoint and demo/config HTML require authentication',async()=>{
 const env={ACCESS:store()};assert.equal((await onRequestGet({env,request:new Request(origin+'/api/pong-schedule?screen=p7-mupi')})).status,401);
 assert.equal((await onRequestPost({env,request:request(cfg)})).status,403);
 for(const p of ['/demo/pong-callao/','/demo/pong-callao/demo.js','/playlists/pong-callao/'])assert.equal((await guardaPanel(new Request(origin+p),env)).status,401);
});
test('admin edits validated config; enrolled player is read-only and bound to its screen',async()=>{
 const env={ACCESS:store()},cookie=await admin(env);
 assert.equal((await onRequestPost({env,request:request(cfg,cookie)})).status,200);
 assert.equal((await onRequestPost({env,request:request({...cfg,minute:100},cookie)})).status,400);
 assert.equal((await onRequestPost({env,request:request(cfg,cookie,{Origin:'https://other.invalid'})})).status,403);
 const enrolled=await onRequestPost({env,request:request({action:'enrol',screen:'p7-mupi'},cookie)});assert.equal(enrolled.status,200);
 const dc=enrolled.headers.get('Set-Cookie').split(';')[0];assert.match(enrolled.headers.get('Set-Cookie'),/HttpOnly; Secure; SameSite=Strict/);
 const read=await onRequestGet({env,request:new Request(origin+'/api/pong-schedule?screen=terminator-philips',{headers:{Cookie:dc}})});assert.equal(read.status,200);assert.deepEqual((await read.json()).schedule,cfg);
 assert.equal((await onRequestGet({env,request:new Request(origin+'/api/pong-schedule?screen=admiranext01-b',{headers:{Cookie:dc}})})).status,401);
 assert.equal((await onRequestPost({env,request:request({...cfg,enabled:false},dc)})).status,403);
});

import vm from 'node:vm';
import {readFileSync} from 'node:fs';
test('real controller boots all displays, keeps schedule out of localStorage and removes overlays at deadline',async()=>{
 for(const screen of ['admiranext01-b','admiranext05-b','p7-mupi']) {
 let now=base,intervals=[],stored=new Map(),resumes=0;
 const body={appendChild(el){el.parentNode=this;this.lastElementChild=el;},removeChild(el){el.parentNode=null;this.lastElementChild=null;}};
 const context=vm.createContext({console,URLSearchParams,AbortController,Date:class extends Date{static now(){return now;}},
   location:{search:''},localStorage:{getItem:k=>stored.get(k)||null,setItem:(k,v)=>stored.set(k,v),removeItem:k=>stored.delete(k)},
   document:{body,createElement:()=>({style:{},setAttribute(){},appendChild(){},getContext:()=>({})})},
   window:{dispatchEvent:e=>{if(e.detail.phase==='resume')resumes++;}},CustomEvent:class {constructor(type,o){this.detail=o.detail;}},
   setTimeout:()=>1,clearTimeout(){},setInterval:(fn,delay)=>{const entry={fn,delay,active:true};intervals.push(entry);return entry;},clearInterval:e=>{if(e)e.active=false;},
   requestAnimationFrame:()=>1,cancelAnimationFrame(){},
   fetch:async url=>({ok:true,status:200,json:async()=>String(url).startsWith('/api/pong-schedule')?{ok:true,schedule:cfg}:{ok:true,queues:[]}})});
 vm.runInContext(readFileSync(new URL('./assets/pong-hourly.js',import.meta.url),'utf8'),context);
 vm.runInContext(readFileSync(new URL('./assets/pong-fondos.js',import.meta.url),'utf8'),context);
 const ctrl=context.AdmiraPongFondos.createController({screen});ctrl.boot('');
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(ctrl.active,true);assert.equal(ctrl.side,hourly.sideFor(screen));assert.equal(stored.has('adtv_pong_fondos:'+screen),false,'scheduled game must not persist as an indefinite manual game');assert.ok(stored.has('adtv_pong_fondos:'+screen+':schedule-fence'));
 now=base+180000;for(const e of intervals.filter(e=>e.active&&e.delay===100))e.fn();
 assert.equal(ctrl.active,false);assert.equal(body.lastElementChild,null);assert.ok(resumes>0,'playlist ad layer is resumed on exit');
 ctrl.destroy();assert.ok(intervals.every(e=>!e.active));
 }
});

test('demo runs complete 180s ES/EN cycle using production engine/scheduler without network',()=>{
 for(const lang of ['es','en']){
 let elapsed=0,frame;
 const elements=new Map();const $=id=>{if(!elements.has(id))elements.set(id,{value:lang,textContent:'',width:id==='full'?1080:540,height:960,getContext:()=>({fillRect(){},fillText(){},save(){},restore(){},translate(){}})});return elements.get(id);};
 const c=vm.createContext({document:{getElementById:$,documentElement:{}},location:{search:'?lang='+lang},URLSearchParams,Date,performance:{now:()=>elapsed},requestAnimationFrame:fn=>{frame=fn;},AdmiraPongHourly:hourly,AdmiraPongFondos:pong});
 vm.runInContext(readFileSync(new URL('./demo/pong-callao/demo.js',import.meta.url),'utf8'),c);
 assert.match($('status').textContent,lang==='en'?/waiting/:/esperando/);
 elapsed=300;frame();assert.match($('status').textContent,lang==='en'?/Scheduled match/:/Partida programada/);
 elapsed=15500;frame();assert.match($('status').textContent,lang==='en'?/restored/:/restaurada/);assert.match($('events').textContent,/180s/);
 }
});
