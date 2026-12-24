import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFile} from 'node:fs/promises';

const source = await readFile(new URL('./assets/en-antena.js', import.meta.url), 'utf8');
const NOW = Date.UTC(2026, 11, 24, 12);
class Clock extends Date {
  constructor(...args) { super(...(args.length ? args : [NOW])); }
  static now() { return NOW; }
}
const track = {title:'Actual broadcast', type:'audio', cover:'https://stock.admira.store/stock/a/poster.jpg?v=2'};
const snapshot = (extra = {}) => ({ok:true,refreshedAt:NOW,summary:{live:1},channels:[
  {id:'c01',label:'Canal 1',state:'playing',current:{...track}},
  {id:'c02',label:'Canal 2',state:'paused',current:null},
],...extra});
const response = (body, status = 200) => ({status,ok:status>=200&&status<300,json:async()=>body});
const deferred = () => { let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return {promise,resolve,reject}; };

// The DOM double rejects HTML parsing and records actual DOM, request and timer
// effects. Deferred responses deliberately ignore abort to exercise stale replies.
function view(replies = [response(snapshot())], {hasRoot = true} = {}) {
  const nodes=new Map(), listeners=new Map(), windowListeners=new Map(), timers=new Map(), calls=[],created=[];
  let serial=0;
  function node(tag='div') {
    const events=new Map(), attributes=new Map();
    const el={tagName:tag.toUpperCase(),children:[],dataset:{},hidden:false,disabled:false,textContent:'',className:'',parent:null,
      append(...children){for(const child of children){child.parent=this;this.children.push(child);}},
      replaceChildren(...children){this.children=[];this.append(...children);},
      remove(){if(this.parent)this.parent.children=this.parent.children.filter(child=>child!==this);},
      setAttribute(name,value){attributes.set(name,String(value));},getAttribute(name){return attributes.get(name)??null;},
      addEventListener(name,fn){events.set(name,fn);},dispatch(name,event={}){return events.get(name)?.(event);},
    };
    Object.defineProperty(el,'innerHTML',{set(){throw Error('titles must not be interpreted as HTML');}});
    created.push(el);return el;
  }
  const get=id=>{if(!nodes.has(id))nodes.set(id,node());return nodes.get(id);};
  const document={documentElement:{lang:'es'},hidden:false,
    getElementById:id=>id==='en-antena-ahora'&&!hasRoot?null:get(id),createElement:node,
    addEventListener:(name,fn)=>listeners.set(name,fn),
  };
  const window={addEventListener:(name,fn)=>windowListeners.set(name,fn)};
  const setTimeout=(fn,ms)=>{const id=++serial;timers.set(id,{fn,ms});return id;};
  const clearTimeout=id=>timers.delete(id);
  const fetch=(url,options)=>{
    calls.push({url,options});const reply=replies.shift();
    if(reply instanceof Error)return Promise.reject(reply);
    return typeof reply==='function'?reply():Promise.resolve(reply??response(snapshot()));
  };
  vm.runInNewContext(source,{document,window,fetch,setTimeout,clearTimeout,AbortController,URL,Date:Clock,Number,Error});
  const flush=()=>new Promise(resolve=>setImmediate(resolve));
  return {get,document,calls,timers,created,flush,
    cards:()=>get('airNowChannels').children,
    refresh:async()=>{get('airNowRefresh').dispatch('click');await flush();},
    language:lang=>{document.documentElement.lang=lang;listeners.get('admira:languagechange')?.();},
    visibility:async hidden=>{document.hidden=hidden;listeners.get('visibilitychange')?.();await flush();},
    event:async(name,event={})=>{windowListeners.get(name)?.(event);await flush();},
    tick:async ms=>{for(const [id,timer]of[...timers])if(timer.ms===ms){timers.delete(id);timer.fn();}await flush();},
  };
}
const text=node=>[node.textContent,...node.children.map(text)].join(' ');
function pollAndWatchdog(page) {
  const timers=[...page.timers.values()];
  assert.equal(timers.filter(timer=>timer.ms===20000).length,1,'one automatic poll');
  const expiry=timers.filter(timer=>timer.ms!==20000);
  assert.equal(expiry.length,1,'one independent snapshot watchdog');
  assert.ok(expiry[0].ms>0&&expiry[0].ms<=45000,'watchdog expires within the snapshot freshness budget');
}

test('the homepage reads one private snapshot and polls after 20 seconds without playback elements',async()=>{
  const page=view();await page.flush();
  assert.equal(page.calls.length,1);
  assert.equal(page.calls[0].url,'/api/en-antena');
  assert.equal(page.calls[0].options.credentials,'same-origin');
  assert.equal(page.calls[0].options.cache,'no-store');
  assert.equal(page.calls[0].options.headers.Accept,'application/json');
  pollAndWatchdog(page);
  assert.equal(page.cards().length,2);
  assert.match(page.get('airNowStatus').textContent,/1 emitiendo.*2 canales activos/);
  assert.match(page.cards()[0].className,/is-live/);
  assert.doesNotMatch(page.cards()[1].className,/is-live/);
  assert.match(text(page.cards()[1]),/En pausa.*Sin reproducción confirmada/);
  assert.equal(page.get('airNowUpdated').hidden,false);
  assert.ok(page.created.every(node=>!['AUDIO','VIDEO','IFRAME'].includes(node.tagName)));
  await page.tick(20000);assert.equal(page.calls.length,2);
});

test('no block means no API request or timer',async()=>{
  const page=view([],{hasRoot:false});await page.flush();
  assert.equal(page.calls.length,0);assert.equal(page.timers.size,0);
});

test('changing ES/EN translates the current snapshot and login destination without another request',async()=>{
  const page=view();await page.flush();page.language('en');
  assert.match(text(page.cards()[0]),/Live.*Channel 1.*Actual broadcast.*Audio/);
  assert.match(text(page.cards()[1]),/Paused.*Channel 2.*No confirmed playback/);
  assert.match(page.get('airNowStatus').textContent,/1 on air.*2 active channels/);
  assert.equal(page.get('airNowLogin').href,'/en-antena/?lang=en');
  page.language('es');
  assert.match(text(page.cards()[0]),/En directo.*Canal 1/);
  assert.equal(page.calls.length,1);
});

test('401 and 403 erase prior channel data and timestamp and stop automatic polling',async()=>{
  for(const status of[401,403]){
    const page=view([response(snapshot()),response({},status)]);await page.flush();await page.refresh();
    assert.equal(page.cards().length,0);
    assert.equal(page.get('airNowUpdated').hidden,true);
    assert.equal(page.get('airNowRefresh').hidden,true);
    assert.equal(page.get('airNowLogin').hidden,status===403);
    assert.match(page.get('airNowStatus').textContent,status===401?/Inicia sesión/:/no tiene acceso/);
    assert.equal(page.timers.size,0);
    await page.tick(20000);assert.equal(page.calls.length,2);
  }
});

test('failed reads clear a former live card and retry automatically',async()=>{
  for(const failure of[new Error('offline'),response({},503)]){
    const page=view([response(snapshot()),failure,response(snapshot())]);await page.flush();await page.tick(20000);
    assert.equal(page.cards().length,0);assert.equal(page.get('airNowUpdated').hidden,true);
    assert.match(page.get('airNowStatus').textContent,/No se puede confirmar/);
    assert.deepEqual([...page.timers.values()].map(timer=>timer.ms),[20000]);
    await page.tick(20000);assert.equal(page.cards().length,2);
  }
});

test('stale, future or invalid snapshots cannot leave earlier green state visible',async()=>{
  const bad=[snapshot({refreshedAt:NOW-45001}),snapshot({refreshedAt:NOW+30001}),snapshot({refreshedAt:'not-a-date'}),snapshot({ok:false}),snapshot({channels:null}),snapshot({summary:null})];
  for(const value of bad){
    const page=view([response(snapshot()),response(value)]);await page.flush();await page.refresh();
    assert.equal(page.cards().length,0);assert.equal(page.get('airNowUpdated').hidden,true);
    assert.match(page.get('airNowStatus').textContent,/No se puede confirmar/);
  }
});

test('empty channels stay explicit and non-playing states never expose current track details',async()=>{
  const page=view([response(snapshot({summary:{live:0},channels:[]}))]);await page.flush();
  assert.equal(page.cards().length,0);assert.match(page.get('airNowStatus').textContent,/No hay canales activos/);
  for(const state of['paused','stalled','offline','standby','waiting','unknown']){
    const item={id:'c01',label:'Canal 1',state,current:{...track,title:'Must not claim this is on air'}};
    const p=view([response(snapshot({summary:{live:0},channels:[item]}))]);await p.flush();
    assert.doesNotMatch(text(p.cards()[0]),/Must not claim/);
    assert.equal(p.cards()[0].children.filter(node=>node.tagName==='IMG').length,0);
    assert.doesNotMatch(p.cards()[0].className,/is-live/);
  }
});

test('track and channel titles render only as text, and broken artwork disappears',async()=>{
  const title='<img src=x onerror=alert(1)>',label='<script>alert(1)</script>';
  const page=view([response(snapshot({channels:[{id:'c01',label,state:'playing',current:{...track,title}}]}))]);await page.flush();
  const card=page.cards()[0];assert.match(text(card),/<img src=x onerror=alert\(1\)>/);
  assert.equal(card.children.find(node=>node.tagName==='H3').textContent,label);
  const image=card.children.find(node=>node.tagName==='IMG');
  assert.equal(image.alt,'');assert.equal(image.loading,'lazy');assert.equal(image.referrerPolicy,'no-referrer');
  image.dispatch('error');assert.equal(card.children.some(node=>node.tagName==='IMG'),false);
});

test('artwork blocks foreign origins, credentials, ports and protocols and removes signed query data',async()=>{
  const unsafe=['javascript:alert(1)','http://stock.admira.store/stock/a.jpg','https://evil.example/stock/a.jpg','https://stock.admira.store.evil.example/stock/a.jpg','https://u:secret@stock.admira.store/stock/a.jpg','https://stock.admira.store:8443/stock/a.jpg','https://api.admira.store/signage/now'];
  for(const cover of unsafe){
    const data=snapshot();data.channels[0].current.cover=cover;
    const page=view([response(data)]);await page.flush();
    assert.equal(page.cards()[0].children.some(node=>node.tagName==='IMG'),false,cover);
  }
  const data=snapshot();data.channels[0].current.cover='https://api.admira.store/stock/a.jpg?token=secret&v=123#secret';
  const page=view([response(data)]);await page.flush();
  assert.equal(page.cards()[0].children.find(node=>node.tagName==='IMG').src,'https://api.admira.store/stock/a.jpg?v=123');
});

test('hiding the page clears private data and aborts in-flight reads; becoming visible revalidates',async()=>{
  const waiting=deferred();const page=view([response(snapshot()),()=>waiting.promise,response(snapshot())]);await page.flush();
  // Start a read without awaiting it; hiding must immediately invalidate its result.
  page.get('airNowRefresh').dispatch('click');const oldSignal=page.calls[1].options.signal;
  await page.visibility(true);assert.equal(oldSignal.aborted,true);
  assert.equal(page.cards().length,0);assert.equal(page.get('airNowUpdated').hidden,true);
  waiting.resolve(response(snapshot()));await page.flush();
  assert.equal(page.cards().length,0);assert.equal(page.timers.size,0);
  await page.visibility(false);assert.equal(page.calls.length,3);assert.equal(page.cards().length,2);
});

test('back/forward cache return rechecks the server instead of reusing a visible private snapshot',async()=>{
  const waiting=deferred();const page=view([response(snapshot()),()=>waiting.promise]);await page.flush();
  await page.event('pagehide');assert.equal(page.cards().length,0);assert.equal(page.timers.size,0);
  await page.event('pageshow',{persisted:false});assert.equal(page.calls.length,1);
  await page.event('pageshow',{persisted:true});assert.equal(page.calls.length,2);assert.equal(page.cards().length,0);
  waiting.resolve(response(snapshot()));await page.flush();assert.equal(page.cards().length,2);
});

test('older responses cannot overwrite a newer refresh or install duplicate polling timers',async()=>{
  const older=deferred(),newer=deferred();const page=view([()=>older.promise,()=>newer.promise]);
  const oldSignal=page.calls[0].options.signal;page.get('airNowRefresh').dispatch('click');
  assert.equal(oldSignal.aborted,true);
  const latest=snapshot();latest.channels[0].current.title='Latest confirmed title';
  newer.resolve(response(latest));await page.flush();
  older.resolve(response(snapshot()));await page.flush();
  assert.match(text(page.cards()[0]),/Latest confirmed title/);
  pollAndWatchdog(page);
});

test('an earlier request timeout cannot abort the newer request',async()=>{
  const older=deferred(),newer=deferred();const page=view([()=>older.promise,()=>newer.promise]);
  const firstTimeout=[...page.timers.values()][0];
  page.get('airNowRefresh').dispatch('click');const latestSignal=page.calls[1].options.signal;
  firstTimeout.fn();assert.equal(latestSignal.aborted,false);
  newer.resolve(response(snapshot()));older.resolve(response(snapshot()));await page.flush();
  assert.equal(page.cards().length,2);
});

test('a snapshot expires independently while the next API request is still pending',async()=>{
  const pending=deferred();
  const page=view([response(snapshot({refreshedAt:NOW-12000})),()=>pending.promise]);
  await page.flush();pollAndWatchdog(page);
  const [watchdogId,watchdog]=[...page.timers].find(([,timer])=>timer.ms!==20000);
  assert.ok(watchdog.ms>0&&watchdog.ms<=33000,'age already consumed from the 45-second freshness budget');
  await page.tick(20000);
  assert.equal(page.calls.length,2);assert.equal(page.cards().length,2);
  assert.equal(page.get('airNowRefresh').disabled,true,'next request remains in flight');
  page.timers.delete(watchdogId);watchdog.fn();await page.flush();
  assert.equal(page.cards().length,0,'old live data vanishes without waiting for request timeout');
  assert.equal(page.get('airNowUpdated').hidden,true);
  assert.match(page.get('airNowStatus').textContent,/No se puede confirmar/);
  pending.resolve(response(snapshot()));await page.flush();
  assert.equal(page.cards().length,2,'a fresh response can restore confirmed playback');
  pollAndWatchdog(page);
});

test('a fresh successful read replaces the previous snapshot watchdog and hiding cancels it',async()=>{
  const page=view([response(snapshot({refreshedAt:NOW-1000})),response(snapshot())]);
  await page.flush();
  const [oldWatchdogId]=[...page.timers].find(([,timer])=>timer.ms!==20000);
  await page.refresh();
  assert.equal(page.timers.has(oldWatchdogId),false,'replaced snapshot must not retain its expiry callback');
  pollAndWatchdog(page);
  await page.visibility(true);
  assert.equal(page.timers.size,0,'suspend cancels the poll and snapshot watchdog');
});
