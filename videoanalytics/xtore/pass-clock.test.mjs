import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const html=readFileSync(new URL('../../canal.html',import.meta.url),'utf8');
const code=html.slice(html.indexOf('function xtorePassDeadline('),html.indexOf('async function xtoreMusicPlayAudio('));
const sample=age=>({fresh:true,server_ts:new Date(10000+age).toISOString(),
  decision:{since:new Date(10000).toISOString(),kind:'person'},label:{source:'xtore-analizador',kind:'person'}});
function run(parent,arrival,fail=false,screen='p7-mupi'){
  const starts=[],el={currentTime:0,duration:200,addEventListener(k,f){this[k]=f;}};
  let t=arrival;
  const c={XTORE_PARENT:parent,scr:{screen},window:{fetch:async()=>{
    if(fail)throw Error('offline');
    t+=80;return {ok:true,json:async()=>sample(t-40)};
  }},AUDIENCE_API:'',AbortSignal,performance:{now:()=>t},setTimeout(fn,ms){t+=ms;queueMicrotask(fn);},
  xtoreMusicEnabled:()=>true,_xtoreMusicBase:false,syncOn:false,directOn:false,_playTok:1,mediaEl:el,
  paused:false,_standby:false,xtoreMusicPlayAudio(){starts.push(t);}};
  vm.runInNewContext(code,c);
  c.xtoreMusicPrepareStart(el,{id:'1786533143983-n2y09e'},1);
  return {c,el,starts};
}
const settle=()=>new Promise(resolve=>setImmediate(resolve));
test('same server instant despite separate clocks and polling delay',async()=>{
  const a=run(true,30000),b=run(false,400);
  assert.equal(a.c.xtorePassDeadline(sample(180),30140,30220),31050);
  assert.equal(b.c.xtorePassDeadline(sample(440),400,480),1050);
  const local=run(true,0);
  assert.equal(local.c.xtoreMusicApplyStart(local.el,{},1),false);
  await settle();
  assert.deepEqual(local.starts,[1450]);assert.deepEqual(b.starts,[1050]);
  assert.equal(local.starts[0],b.starts[0]+400,'allow for the panel decoder');
});
test('failed relay falls back locally and superseded transitions never fire',async()=>{
  const a=run(true,0,true),b=run(false,400);b.c._playTok++;
  await settle();assert.deepEqual(a.starts,[140]);assert.deepEqual(b.starts,[]);
});
test('reject stale, unrelated or invalid timestamps',()=>{
  const {c}=run(true,0);
  for(const d of [null,sample(3000),{...sample(80),fresh:false},{...sample(80),label:{kind:'car'}}])
    assert.equal(c.xtorePassDeadline(d,0,50),null);
});

test('both Philips07 identities participate, other displays are unchanged',async()=>{
  const alias=run(false,350,false,'terminator-philips'),other=run(false,350,false,'other');
  await settle();
  assert.deepEqual(alias.starts,[1050]);
  assert.equal(other.el.autoplay,true);
  assert.deepEqual(other.starts,[]);
});

test('late repair joins the current clip before playing and honors renewed decisions',async()=>{
  const {c,el}=run(false,1960);
  await settle();
  assert.ok(Math.abs(el.currentTime-0.99)<0.001);
  const d=sample(8000);
  d.decision.age_ms=150;
  assert.equal(c.xtorePassDeadline(d,8000,8080),1090);
  d.decision.age_ms=2100;
  assert.equal(c.xtorePassDeadline(d,8000,8080),null);
});
test('paired poll supplies the clock and preserves the vehicle cue',async()=>{
  const {c,el}=run(false,450);
  c._playTok++;
  const d=sample(410);
  d.label.kind=d.decision.kind='car';
  c.AUD_REMOTE={clock07:{d,sent:370,received:450}};
  c.xtoreMusicPrepareStart(el,{id:'1786532932584-a1412h',_xtoreStartFraction:0.004},2);
  await settle();
  assert.equal(el.currentTime,0.8);
});

test('a late neutral response cannot clear a new local detection',async()=>{
  const force={kind:'person'}, clears=[];
  const c={window:{__xplForce:force,fetch:async()=>({ok:true,json:async()=>({fresh:false})})},
    playoutMode:'conditional',syncOn:false,directOn:false,performance,AbortSignal,
    AUDIENCE_API:'',forceAudience:r=>clears.push(r)};
  vm.runInNewContext(html.slice(html.indexOf('async function xtoreRelease('),html.indexOf('function forceAudience(')),c);
  const pending=c.xtoreRelease(force);
  c.window.__xplForce={kind:'car'};
  await pending;
  assert.deepEqual(clears,[]);
  await c.xtoreRelease(c.window.__xplForce);
  assert.deepEqual(clears,['u']);
});

test('a cached Philips clock waits for attachment, including after a blocked switch',async()=>{
  for(const arrival of [350,2600]){
    const {c,el,starts}=run(false,arrival);
    c._playTok++;
    const d=sample(arrival-40);
    d.decision.age_ms=100;
    c.AUD_REMOTE={clock07:{d,sent:arrival-80,received:arrival}};
    c.mediaEl=null;
    c.xtoreMusicPrepareStart(el,{id:'1786533143983-n2y09e'},2);
    c.mediaEl=el;
    await settle();
    assert.equal(starts.length,1);
    assert.equal(el._xtoreClockPending,false);
    if(arrival>2000)assert.ok(el.currentTime>1.5);
  }
});
