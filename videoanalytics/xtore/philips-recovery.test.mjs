import {test} from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {xtoreMusicRules,XTORE_MUSIC_ASSETS} from './conditional-music.mjs';
const html=readFileSync(new URL('../../canal.html',import.meta.url),'utf8');
const section=(a,b)=>html.slice(html.indexOf(a),html.indexOf(b,html.indexOf(a)));
const screen='xtore-virtual-zapatillas';
const sample={fresh:true,screen,label:{source:'xtore-analizador',kind:'person'},decision:{kind:'person',lane:'Persona'}};
function fixture(){
  const timers=new Map(),plays=[];
  const c={performance,window:{AdmiraPlayerPairing:{source:{screen,mode:'conditional'},rules:xtoreMusicRules(screen)}},
    scr:{screen:'p7-mupi'},XTORE_PARENT:'',playoutMode:'conditional',syncOn:false,directOn:false,
    paused:false,_standby:false,_liveTag:false,_forcedTagPlayback:null,_sdLock:null,_extendedAssignment:null,
    DEFAULT_DRAFT:{ready:true},_xtoreMusicBase:true,_condPlaylist:true,MEDIA:['video'],lastSig:'',seg:{},
    all:Object.values(XTORE_MUSIC_ASSETS).map(id=>({id,type:'video',url:'https://example.invalid/'+id})),
    xtoreMusicEnabled:()=>true,AUD_KIND_ALIAS:{person:'person'},audienceAge:()=>null,
    AUD_REMOTE:{on:true,polls:0,fails:0,ok:0},AUDIENCE_API:'',AbortSignal,emitAudienceState(){},
    rebuild(){plays.push(c.seg.ids[0]);c._xtoreMusicBase=false;},
    resolveMatrixAssets(){c.reads=(c.reads||0)+1;},
    setTimeout(fn,ms){timers.set(fn,ms);return fn;},clearTimeout(fn){timers.delete(fn);}
  };
  vm.runInNewContext(section('function applySeg(next,','// Reporta un')+
    section('function recoverPhilips07(','return { start, stop, tick,')+
    section('function audienceRemoteLane(','function audienceRemoteStart('),c);
  c.window.XPLCanal={recoverPhilips07:c.recoverPhilips07};
  return {c,timers,plays};
}
test('same relay lane repairs a lost base transition once without restarting a healthy clip',()=>{
  const {c,plays}=fixture();
  c.audienceRemoteApply(sample);c.audienceRemoteApply(sample);
  assert.deepEqual(plays,[XTORE_MUSIC_ASSETS.person]);
  c._xtoreMusicBase=true;c._condPlaylist=true;c.seg.ids=null;
  c.audienceRemoteApply(sample);c.audienceRemoteApply(sample);
  assert.deepEqual(plays,[XTORE_MUSIC_ASSETS.person,XTORE_MUSIC_ASSETS.person]);
  assert.equal(c._condPlaylist,false);
});
test('leave other devices, manual controls, non-live and expired samples alone',()=>{
  for(const flags of [{paused:true},{_standby:true},{directOn:true},{syncOn:true},{_sdLock:{}},
    {_forcedTagPlayback:{}},{XTORE_PARENT:'https://admira.tv'},{scr:{screen:'other'}},{playoutMode:'local'}]){
    const {c,plays}=fixture();Object.assign(c,flags);c.audienceRemoteApply(sample);assert.equal(plays.length,0);
  }
  for(const data of [null,{...sample,fresh:false},{...sample,screen:'other'},{...sample,label:{kind:'person'}}]){
    const {c,plays}=fixture();c.audienceRemoteApply(data);assert.equal(plays.length,0);
  }
});
test('missing stock retries are bounded, paired alias recovers on renewal',()=>{
  const {c,plays}=fixture();c.scr.screen='terminator-philips';const catalog=c.all;c.all=[];
  c.audienceRemoteApply(sample);c.audienceRemoteApply(sample);
  assert.equal(c.reads,1);assert.equal(plays.length,0);c.all=catalog;
  c.audienceRemoteApply(sample);assert.equal(plays.length,1);
});
test('stalled poll renews once and late neutral cannot cancel the newer sample',async()=>{
  const {c,timers,plays}=fixture();let release;
  c.fetch=()=>new Promise(resolve=>{release=resolve;});
  const first=c.audienceRemotePoll();assert.equal(timers.get(c.audienceRemotePoll),3200);
  c.fetch=async()=>({ok:true,json:async()=>sample});await c.audienceRemotePoll();
  release({ok:true,json:async()=>({...sample,fresh:false})});await first;
  assert.equal(c.AUD_REMOTE.kind,'person');assert.equal(plays.length,1);
  assert.equal(timers.size,1);assert.equal(timers.get(c.audienceRemotePoll),500);
});
