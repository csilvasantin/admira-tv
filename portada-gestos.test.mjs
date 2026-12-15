import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

const read=file=>readFileSync(new URL(file,import.meta.url),'utf8');
const channel=read('canal.html'), page=read('index.html');
const section=(a,b)=>channel.slice(channel.indexOf(a),channel.indexOf(b,channel.indexOf(a)));
const src=page.match(/<section[^>]*id="en-antena"[\s\S]*?<iframe src="([^"]+)"/)[1];
const query=new URL(src.replaceAll('&amp;','&'),'https://admira.tv').searchParams;

function player(screen=query.get('screen')){
  const listeners={},controls={},timers=new Map(),changes=[];
  let id=0;
  function element(){
    return {setAttribute(k,v){this[k]=v},removeAttribute(k){delete this[k]},
      children:[],
      addEventListener(k,f){listeners[k]=f},
      appendChild(el){this.children.push(el);if(el.id)controls[el.id]=el}};
  }
  controls.wrap=element();
  const doc={createElement:element};
  const ctx=vm.createContext({window:{__ADTV_PREVIO:true,addEventListener(){}},document:doc,
    qs:query,scr:{screen},VIRTUAL_PLAYER:true,mediaEl:{muted:true,play:async()=>{}},
    muted:true,volume:0.6,paused:false,cur:1,playlist:[1,2,3],play:i=>changes.push(i),
    setTimeout(fn,ms){timers.set(++id,{fn,ms});return id},clearTimeout(i){timers.delete(i)},
    $:key=>controls[key]??={},save(){},pushAudioStateSoon(){}});
  vm.runInContext(section('const HOME_PREVIEW =','function homeAudioAllowed')+
    section('function homeAudioAllowed','\n')+'\n'+
    section('function applyAudio(){','// Volumen en 0')+
    section('let homeHintTimer;','function next(){')+
    section('var calla=function','document.addEventListener(\'play\',calla')+
    'if(HOME_PREVIEW)bindHomeGestures();applyAudio()',ctx);
  const click=(x,detail=1,extra={})=>listeners.click({
    target:controls['home-gestures'].children[x<415?0:1],clientX:x,clientY:100,detail,button:0,isTrusted:true,...extra});
  function flush(){
    for(const [id,t] of timers)if(t.ms<=400){timers.delete(id);t.fn()}
  }
  return {ctx,controls,changes,click,flush,listeners};
}

test('la portada recibe clics, sin activar el kiosco ni lanzar pantalla completa',()=>{
  assert.equal(query.get('kiosk'),'0');
  assert.match(page,/\.onair-stage iframe\{[^}]*pointer-events:auto/);
  assert.match(page,/Doble clic para el audio/);
  assert.match(page,/Double-click to toggle sound/);
});
test('un clic en cada mitad navega sin cambiar el audio',()=>{
  const p=player();
  assert.deepEqual(p.controls['home-gestures'].children.slice(0,2).map(b=>b['aria-label']),['Vídeo anterior','Vídeo siguiente']);
  p.click(414);assert.deepEqual(p.changes,[]);p.flush();
  p.click(415);p.flush();
  assert.deepEqual(p.changes,[0,2]);
  assert.equal(p.ctx.mediaEl.muted,true);
});
test('el doble clic en cualquiera de las mitades alterna audio sin pasar de pieza',()=>{
  const p=player();
  for(const [x,muted] of [[750,false],[30,true]]){
    p.click(x);p.click(x,2);p.listeners.dblclick({preventDefault(){}});p.flush();
    assert.equal(p.ctx.mediaEl.muted,muted);
    assert.equal(p.controls['home-feedback']['aria-label'],muted?'Audio silenciado':'Audio activado');
    assert.deepEqual(p.changes,[]);
  }
});
test('doble toque, continuidad del sonido al navegar y silencio al volver a entrar',()=>{
  const p=player();
  p.click(50);p.click(55);p.flush();assert.deepEqual(p.changes,[]);
  const old=p.ctx.mediaEl;
  p.ctx.mediaEl={muted:true};p.ctx.applyAudio();
  for(const target of [p.ctx.mediaEl,old])p.ctx.calla({target});
  assert.equal(old.muted,true);
  assert.equal(p.ctx.mediaEl.muted,false);
  assert.equal(player().ctx.mediaEl.muted,true);
});
test('no se concede audio por eventos sintéticos, clic secundario ni en otras pantallas',()=>{
  const p=player();
  p.click(10,0,{isTrusted:false});p.click(10,2,{button:2});p.flush();
  assert.equal(p.ctx.mediaEl.muted,true);assert.deepEqual(p.changes,[]);
  const other=player('virtual-tienda');
  assert.equal(other.listeners.click,undefined);
  other.ctx.mediaEl.muted=false;other.ctx.calla({target:other.ctx.mediaEl});
  assert.equal(other.ctx.mediaEl.muted,true);
});
