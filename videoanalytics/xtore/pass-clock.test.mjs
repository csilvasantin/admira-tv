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
  assert.deepEqual(local.starts,[1380]);assert.deepEqual(b.starts,[1050]);
  assert.equal(local.starts[0],b.starts[0]+330,'allow for the panel decoder');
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
