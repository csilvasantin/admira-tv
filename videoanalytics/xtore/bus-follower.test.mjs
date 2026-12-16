import {test} from 'node:test';
import assert from 'node:assert/strict';
import {BusFollower,busEvent,nextPollDelay} from './bus-follower.mjs';
const screen='xtore-virtual-zapatillas';
const at=ms=>new Date(Date.parse('2026-12-16T09:00:00.000Z')+ms).toISOString();
const snap=(kind,since,ts,server,extra={})=>({ok:true,screen,fresh:true,ttl_ms:2000,label:{kind,source:'xtore-analizador',ts:at(ts)},decision:{kind,since:at(since)},server_ts:at(server),...extra});
test('busEvent: only fresh analyser labels of the virtual screen count, id = kind@since',()=>{
  assert.equal(busEvent(snap('car',0,0,100)).id,'car@'+at(0));
  for(const d of [null,{...snap('car',0,0,100),fresh:false},{...snap('car',0,0,100),screen:'otra'},
    {...snap('car',0,0,100),label:{kind:'car',source:'manual',ts:at(0)}},{...snap('car',0,0,100),decision:{kind:'person'}}])
    assert.equal(busEvent(d),null);
});
test('nextPollDelay aligns with the label expiry',()=>{
  const d=snap('person',0,0,1700);
  const delay=nextPollDelay(d,1000,1040,1040);
  assert.ok(Math.abs(delay-360)<=1,String(delay));
  assert.equal(nextPollDelay(snap('person',0,0,200),1000,1040,1040),500);
});
test('follower: one order per event, renewals at most once a second, none on expiry, never on a renewal of the same since',async()=>{
  let clock=0;const calls=[];let queue=[];const timers=[];
  const f=new BusFollower({fetch:async()=>({ok:true,json:async()=>queue.shift()}),now:()=>clock,
    setTimer:(fn,ms)=>{timers.push({fn,ms});return timers.length;},clearTimer:()=>{},onKind:(k,i)=>calls.push([k,i&&i.renew])});
  f.running=true;
  queue=[snap('car',0,0,100)];await f.poll();
  clock=400;queue=[snap('car',0,300,400)];await f.poll();
  clock=1200;queue=[snap('car',0,1100,1200)];await f.poll();
  clock=1500;queue=[snap('person',1450,1450,1500)];await f.poll();
  clock=4000;queue=[{...snap('person',1450,1450,4000),fresh:false}];await f.poll();
  assert.deepEqual(calls,[['car',false],['car',true],['person',false],['none',undefined]]);
});
test('follower: bus failures return the Mupi to its loop after two misses; stop neutralises once',async()=>{
  const calls=[];let ok=true;
  const f=new BusFollower({fetch:async()=>{if(!ok)throw new Error('x');return {ok:true,json:async()=>snap('bicycle',0,0,100)};},
    now:()=>0,setTimer:()=>0,clearTimer:()=>{},onKind:k=>calls.push(k)});
  f.running=true;await f.poll();ok=false;await f.poll();assert.deepEqual(calls,['bicycle']);
  await f.poll();assert.deepEqual(calls,['bicycle','none']);
  ok=true;await f.poll();f.stop();f.stop();assert.deepEqual(calls,['bicycle','none','bicycle','none']);
});
