// In-memory controller tests, never injected into a live capture or player.
import test from 'node:test';
import assert from 'node:assert/strict';
import {installSignageUI} from './signage-ui.mjs';

function fixture(t){
  t.mock.timers.enable({apis:['setTimeout']});
  const nodes=new Map();
  const element=()=>({textContent:'',hidden:false,listeners:{},children:[],
    setAttribute(k,v){this[k]=v;},addEventListener(k,fn){this.listeners[k]=fn;},
    append(child){this.children.push(child);child.remove=()=>{child.removed=true;this.children=this.children.filter(c=>c!==child);};}});
  const get=id=>{if(!nodes.has(id))nodes.set(id,element());return nodes.get(id);};
  const document={hidden:false,getElementById:get,createElement(){const e=element();e.sent=[];e.contentWindow={postMessage:data=>e.sent.push(data)};return e;}};
  const window={...element(),location:{origin:'http://127.0.0.1:56594'}};
  const ui=installSignageUI({document,window});ui.setEligible(true);t.after(()=>ui.stop());
  const frame=()=>get('signage').children[0];
  const emit=(data,f=frame())=>window.listeners.message({source:f.contentWindow,origin:'null',data:{source:'admira-tv-canal',...data}});
  const ack=(f=frame())=>emit({requestId:f.sent.at(-1).requestId,ok:true},f);
  const media=(phase,f=frame())=>emit({event:'media-state',id:'test-only',mode:'conditional',phase,loop:true},f);
  return {ui,get,frame,ack,media,emit};
}

for(const [phase,label] of [['playing','reproduciendo'],['poster-loaded','miniatura de respaldo'],['document-loaded','interactivo cargado']]){
  test(`ACK before/after ${phase} cannot replace playback evidence or its limits`,t=>{
    const f=fixture(t),frame=f.frame();
    f.media(phase);const detail=f.get('signage-media').textContent;
    assert.equal(f.get('signage-status').textContent,`Bucle general · ${label}`);
    f.ack();
    assert.equal(f.get('signage-status').textContent,`Bucle general · ${label}`);
    f.ui.neutral();f.ack();
    assert.equal(f.get('signage-status').textContent,`Bucle general · ${label}`);
    assert.equal(f.get('signage-media').textContent,detail);
    assert.match(f.get('signage-command').textContent,/Bucle general · orden aceptada/);
    assert.equal(f.frame(),frame);
    f.media('selected');f.ui.neutral();f.ack();
    assert.equal(f.get('signage-status').textContent,'Cargando contenido · emisión pendiente');
    f.media(phase);assert.equal(f.get('signage-status').textContent,`Bucle general · ${label}`);
  });
}
test('slow media warns without destroying the connected player; late media recovers',t=>{
  const f=fixture(t),frame=f.frame();f.ack();
  assert.equal(f.get('signage-status').textContent,'Canal conectado · esperando emisión');
  f.media('selected');f.ui.neutral();f.ack();
  assert.equal(f.get('signage-status').textContent,'Cargando contenido · emisión pendiente');
  t.mock.timers.tick(30001);assert.notEqual(frame.removed,true);
  assert.match(f.get('signage-status').textContent,/Carga demorada/);
  assert.match(f.get('signage-command').textContent,/orden aceptada/);
  f.media('playing');assert.equal(f.get('signage-status').textContent,'Bucle general · reproduciendo');
  assert.equal(f.frame(),frame);
});
test('restart clears both channels; late media, ACK and loads from A cannot change B',t=>{
  const f=fixture(t),a=f.frame();f.ack();f.media('playing');a.listeners.load();
  f.ui.setEligible(false);f.ui.setEligible(true);const b=f.frame();
  assert.notEqual(a,b);f.ack();const pending=f.get('signage-status').textContent;
  assert.equal(pending,'Canal conectado · esperando emisión');
  f.media('playing',a);f.emit({requestId:a.sent.at(-1).requestId,ok:false},a);a.listeners.load();
  assert.equal(f.get('signage-status').textContent,pending);assert.equal(f.frame(),b);
  assert.equal(f.get('signage-media').textContent,'Sin confirmación de emisión');
  t.mock.timers.tick(30001);assert.notEqual(b.removed,true);
  assert.match(f.get('signage-status').textContent,/Carga demorada/);
  b.listeners.load();b.listeners.load();assert.equal(b.removed,true);
  assert.match(f.get('signage-status').textContent,/intentó navegar/);
});
test('music starts without an analyzer and only active analysis may condition it',t=>{
  const f=fixture(t),frame=f.frame();f.ack();
  const first=frame.sent.length;
  f.ui.passage([{class:'car'}]);assert.equal(frame.sent.length,first);
  f.ui.setAnalysis(true);assert.equal(frame.sent.length,first);
  f.ui.passage([{class:'car'}]);assert.equal(frame.sent.at(-1).command,'admiratv audiencia coche');f.ack();
  f.ui.setAnalysis(false);assert.equal(frame.sent.at(-1).command,'admiratv audiencia u');f.ack();
  const paused=frame.sent.length;
  f.ui.setAnalysis(false);f.ui.passage([{class:'car'}]);t.mock.timers.tick(6001);
  assert.equal(frame.sent.length,paused);assert.equal(f.frame(),frame);
  assert.match(f.get('signage-mode').textContent,/analizador inactivo/);
});
test('explicit manual music tests require ACK and paused analysis, and expire back to the playlist',t=>{
  const f=fixture(t),frame=f.frame(),initial=frame.sent.length;
  assert.equal(f.get('test-person').disabled,true);f.get('test-person').listeners.click();assert.equal(frame.sent.length,initial);
  f.ack();assert.equal(f.get('test-person').disabled,false);
  for(const [kind,command] of [['person','persona'],['car','coche'],['motorcycle','moto'],['bicycle','bici']]){
    f.get(`test-${kind}`).listeners.click();assert.equal(frame.sent.at(-1).command,`admiratv audiencia ${command}`);f.ack();
    assert.match(f.get('signage-test-status').textContent,/Última prueba manual/);
    assert.match(f.get('signage-test-status').textContent,/Sin detección, captura ni incremento de contadores/);
  }
  t.mock.timers.tick(6001);assert.equal(frame.sent.at(-1).command,'admiratv audiencia u');f.ack();
  f.get('test-person').listeners.click();f.ack();f.get('test-none').listeners.click();assert.equal(frame.sent.at(-1).command,'admiratv audiencia u');f.ack();
  f.ui.setAnalysis(true);const active=frame.sent.length;assert.equal(f.get('test-person').disabled,true);
  f.get('test-person').listeners.click();assert.equal(frame.sent.length,active);
  f.ui.setAnalysis(false);f.ack();f.ui.stop();assert.equal(f.get('test-person').disabled,true);
});
test('missing playlist and autoplay rejection are not called playback or stalled downloads',t=>{
  const f=fixture(t);f.ack();
  for(const [phase,label] of [['playlist-empty',/Sin contenidos reproducibles con #musica/],['audio-blocked',/Sonido pendiente/]]){
    f.emit({event:'media-state',id:'playlist-default',mode:'conditional',phase,music:true,loop:true});
    t.mock.timers.tick(30001);f.ui.neutral();f.ack();assert.match(f.get('signage-status').textContent,label);
  }
  f.emit({event:'media-state',id:'music-test-only',mode:'conditional',phase:'playing',music:true,loop:true,mediaType:'audio',muted:false,volume:1});
  assert.equal(f.get('signage-status').textContent,'Playlist musical asociada · reproduciendo');
  assert.match(f.get('signage-media').textContent,/no confirma el volumen/);
  f.emit({event:'media-state',id:'music-test-only',mode:'conditional',phase:'playing',music:true,loop:true,mediaType:'audio',muted:true,volume:1});
  assert.match(f.get('signage-media').textContent,/en silencio/);
});
test('manual tests cannot cross into requested analysis or its temporary recovery',t=>{
  const f=fixture(t),frame=f.frame();f.ack();f.get('test-person').listeners.click();f.ack();
  f.ui.setAnalysis(false,false);assert.equal(frame.sent.at(-1).command,'admiratv audiencia u');f.ack();
  assert.equal(f.get('test-person').disabled,true);const waiting=frame.sent.length;
  f.get('test-person').listeners.click();assert.equal(frame.sent.length,waiting);
  f.ui.setAnalysis(true,false);assert.equal(frame.sent.length,waiting);
  f.ui.setAnalysis(false,false);f.ack();const recovering=frame.sent.length;
  f.get('test-person').listeners.click();assert.equal(frame.sent.length,recovering);
  f.ui.setAnalysis(false,true);assert.equal(f.get('test-person').disabled,false);
});
test('sidebar starts muted by default, allows manual unmute/mute without stopping playback and survives in-session restart',t=>{
  const f=fixture(t),frame=f.frame();
  assert.equal(new URL(frame.src).searchParams.get('muted'),'1');
  assert.equal(f.get('mute-signage')['aria-pressed'],'true');
  assert.match(f.get('mute-signage').textContent,/Activar sonido/);
  assert.equal(f.get('mute-signage').disabled,true);f.ack();f.ui.setAnalysis(true);
  assert.equal(f.get('mute-signage').disabled,false);
  f.get('mute-signage').listeners.click();const audioRequest=frame.sent.at(-1).requestId;
  assert.equal(frame.sent.at(-1).command,'audioon');assert.equal(f.get('mute-signage').disabled,true);
  f.ui.passage([{class:'car'}]);assert.equal(frame.sent.at(-1).command,'admiratv audiencia coche');f.ack();
  f.emit({requestId:audioRequest,ok:true,audio:{muted:false,volume:1}});
  assert.equal(f.frame(),frame);assert.equal(f.get('mute-signage')['aria-pressed'],'false');
  assert.match(f.get('mute-signage').textContent,/Silenciar player/);
  f.emit({event:'media-state',id:'new-piece',mode:'conditional',phase:'playing',muted:false,volume:1});
  assert.equal(f.get('mute-signage')['aria-pressed'],'false');
  f.ui.setEligible(false);f.ui.setEligible(true);
  assert.equal(new URL(f.frame().src).searchParams.get('muted'),'0');f.ack();
  f.emit({event:'audio-state',muted:true,volume:0.6});
  assert.match(f.get('mute-signage').textContent,/Activar sonido/);assert.equal(f.get('mute-signage')['aria-pressed'],'true');
  f.emit({event:'audio-state',muted:false,volume:1},frame);assert.equal(f.get('mute-signage')['aria-pressed'],'true');
});
test('unconfirmed sound command shows a retry without stopping or falsely changing mute state',t=>{
  const f=fixture(t),frame=f.frame();f.ack();f.get('mute-signage').listeners.click();
  t.mock.timers.tick(2501);assert.equal(f.frame(),frame);assert.equal(f.get('mute-signage').disabled,false);
  assert.equal(f.get('mute-signage')['aria-pressed'],'true');assert.match(f.get('signage-audio').textContent,/Sin confirmación/);
});

test('demo status requires current player progress and confirmed enabled audio; foreign and stopped players cannot claim readiness',t=>{
  t.mock.method(Date,'now',()=>clock);
  let clock=1000;
  const f=fixture(t),frame=f.frame();f.ack();
  assert.equal(f.ui.snapshot().playing,false);
  assert.equal(f.ui.snapshot().audioEnabled,false);
  const mirror=position=>f.emit({event:'mirror-state',playback:{id:'piece',type:'audio',position,paused:false}});
  mirror(0);assert.equal(f.ui.snapshot().playing,true);
  f.emit({event:'audio-state',muted:false,volume:0.7});assert.equal(f.ui.snapshot().audioEnabled,true);
  clock+=1600;mirror(0);assert.equal(f.ui.snapshot().playing,false,'unchanged progress is stale despite heartbeat');
  mirror(1);assert.equal(f.ui.snapshot().playing,true);
  f.emit({event:'media-state',phase:'audio-blocked',id:'piece',mode:'conditional',music:true,muted:false,volume:1});
  assert.equal(f.ui.snapshot().audioBlocked,true);assert.equal(f.ui.snapshot().audioEnabled,false);
  f.emit({event:'media-state',phase:'playing',id:'piece',mode:'conditional',muted:true,volume:1});
  assert.equal(f.ui.snapshot().audioEnabled,false);
  f.emit({event:'audio-state',muted:false,volume:0});assert.equal(f.ui.snapshot().audioEnabled,false);
  f.emit({event:'audio-state',muted:false,volume:1});assert.equal(f.ui.snapshot().audioEnabled,true);
  f.emit({event:'mirror-state',playback:{id:'piece',type:'audio',position:2,paused:true}});assert.equal(f.ui.snapshot().playing,false);
  f.emit({event:'mirror-state',playback:{id:'image',type:'image',position:0,paused:false}});
  clock+=1000;f.emit({event:'mirror-state',playback:{id:'image',type:'image',position:0,paused:false}});
  assert.equal(f.ui.snapshot().playing,true,'image heartbeat is playback evidence');
  clock+=1500;assert.equal(f.ui.snapshot().playing,false,'image heartbeat must also be fresh');
  f.ui.resume();assert.equal(f.frame(),frame,'prepare reuses the active frame');
  f.ui.stop();assert.deepEqual(f.ui.snapshot(),{running:false,audioBlocked:false,playing:false,audioEnabled:false});
  f.emit({event:'mirror-state',playback:{id:'late',type:'video',position:9,paused:false}},frame);
  assert.equal(f.ui.snapshot().playing,false);
});

test('fresh load and reload start muted by default even if localStorage had an old unmuted preference',t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  const nodes=new Map();
  const element=()=>({textContent:'',hidden:false,listeners:{},children:[],
    setAttribute(k,v){this[k]=v;},addEventListener(k,fn){this.listeners[k]=fn;},
    append(child){this.children.push(child);child.remove=()=>{child.removed=true;this.children=this.children.filter(c=>c!==child);};}});
  const get=id=>{if(!nodes.has(id))nodes.set(id,element());return nodes.get(id);};
  const document={hidden:false,getElementById:get,createElement(){const e=element();e.sent=[];e.contentWindow={postMessage:data=>e.sent.push(data)};return e;}};
  const store=new Map([['admira.xtore.playerMuted.v1','0']]);
  const window={...element(),location:{origin:'http://127.0.0.1:56594'},localStorage:{getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v)}};
  const ui=installSignageUI({document,window});ui.setEligible(true);t.after(()=>ui.stop());
  const frame=get('signage').children[0];
  assert.equal(new URL(frame.src).searchParams.get('muted'),'1');
  assert.equal(get('mute-signage')['aria-pressed'],'true');
  assert.match(get('mute-signage').textContent,/Activar sonido/);
});

test('transient bridge timeout auto-recovers without stranding Mupi virtual in Player detenido por error',t=>{
  const f=fixture(t);
  f.ui.setAnalysis(true);
  const first=f.frame();
  assert.ok(first);
  // First startup times out (20s) without ACK -> must schedule auto-recovery instead of permanent error
  t.mock.timers.tick(20001);
  assert.equal(first.removed,true);
  assert.notEqual(f.get('signage-idle-label').textContent,'Player detenido por error');
  assert.match(f.get('signage-status').textContent,/Reintentando automáticamente \(1\/3\)/);
  // After 2s backoff, a fresh iframe starts automatically
  t.mock.timers.tick(2000);
  const second=f.frame();
  assert.ok(second&&second!==first);
  // ACK resets recovery budget and restores normal playback
  f.ack(second);
  f.media('playing',second);
  assert.equal(f.get('signage-status').textContent,'Bucle general · reproduciendo');
  // 3 consecutive unrecovered failures eventually stop with Player detenido por error
  for(let attempt=1;attempt<=3;attempt++){
    const cur=f.frame();
    if(attempt===1){f.ui.passage([{class:'car'}]);t.mock.timers.tick(2501);}
    else t.mock.timers.tick(20001);
    assert.equal(cur.removed,true);
    assert.notEqual(f.get('signage-idle-label').textContent,'Player detenido por error');
    t.mock.timers.tick(2000*attempt);
    assert.ok(f.frame());
  }
  // 4th consecutive failure exhausts recovery budget
  t.mock.timers.tick(20001);
  assert.equal(f.get('signage-idle-label').textContent,'Player detenido por error');
});
