import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

const html = file => readFileSync(new URL(file,import.meta.url),'utf8');
const page = html('index.html'), channel = html('canal.html');
const origin = 'https://admira.tv';
const parentCode = page.match(/<script id="home-playlist-events">([\s\S]*?)<\/script>/)[1];
const playerCode = channel.slice(channel.indexOf('function publishHomePosition()'),channel.indexOf('let homeHintTimer;'));

function node(){
  return {
    addEventListener(name,fn){ this[name]=fn; },
    setAttribute(name,value){ this[name]=value; },
    removeAttribute(name){ delete this[name]; },
    querySelector(){return node();},
  };
}

function home(){
  const counter={}, classes=new Set(), messages=[];
  const child={postMessage:data=>messages.push(data)};
  const stage={querySelector:()=>({contentWindow:child})};
  const document={...node(),currentScript:{parentElement:stage},getElementById:()=>counter,
    documentElement:{classList:{add:k=>classes.add(k),remove:k=>classes.delete(k),contains:k=>classes.has(k)}}};
  const window=node();
  vm.runInNewContext(parentCode,{document,window,location:{origin}});
  const send=(data,overrides={})=>window.message({source:child,origin:'null',data:{source:'admira-tv-canal',...data},...overrides});
  return {window,send,stage,document,counter,messages,classes};
}

test('la cabecera solo admite posiciones coherentes del iframe de la portada',()=>{
  const {send,counter}=home();
  const data={event:'home-position',current:2,total:6};
  send(data);
  assert.equal(counter.textContent,'(2/6)');
  send({...data,current:3},{source:{}});
  send({...data,current:4},{origin:'https://otro.example'});
  for(const current of [-1,0,1.5,7,'4',NaN])send({...data,current});
  assert.equal(counter.textContent,'(2/6)');
  send({...data,current:0,total:0});
  assert.equal(counter.textContent,'(0/0)');
});

test('la posición usa el índice actual y el total de vídeos al reordenar o vaciar la playlist',()=>{
  const {send,counter}=home();
  const context={window:{parent:{postMessage(data,target){assert.equal(target,origin);send(data);}}},
    location:{href:origin+'/canal.html'},URL,playlist:['a','b','c'],cur:2};
  vm.runInNewContext(playerCode,context);
  context.publishHomePosition();
  assert.equal(counter.textContent,'(3/3)');
  context.playlist=['c','a'];context.cur=0;context.publishHomePosition();
  assert.equal(counter.textContent,'(1/2)');
  context.playlist=[];context.cur=-1;context.publishHomePosition();
  assert.equal(counter.textContent,'(0/0)');
  assert.match(channel,/if\(HOME_PREVIEW\)publishHomePosition\(\);[\s\S]{1,60}if\(xtoreMusicEnabled\(\)\)_xtoreMusicItem/);
  assert.match(channel,/play\(cur>=0\?cur:0\);\s*\}else if\(HOME_PREVIEW\)publishHomePosition/);
});

test('la pantalla completa nativa conserva su estado al salir y el modo ventana responde a Escape',async()=>{
  const {document,window,stage,classes,send,messages}=home();
  const expand=expanded=>send({event:'home-expand',expanded});
  stage.requestFullscreen=async()=>{document.fullscreenElement=stage;};
  document.exitFullscreen=async()=>{document.fullscreenElement=null;};
  await expand(true);
  assert.equal(document.fullscreenElement,stage);
  assert.equal(messages.at(-1).expanded,true);
  await expand(false);
  assert.equal(document.fullscreenElement,null);
  stage.requestFullscreen=async()=>{throw new Error('not supported');};
  await expand(true);
  assert.ok(classes.has('home-expanded'));
  window.keydown({key:'Escape'});
  assert.equal(classes.size,0);
  assert.equal(messages.at(-1).expanded,false);
});

function transport(){
  const window=node(), stage=node(), strip=node(), toggle=node(), full=node(), clock=node();
  const seek={...node(),style:{setProperty(k,v){this[k]=v;}}};
  const wrap={...node(),matches:()=>false,appendChild:()=>{}};
  strip.querySelectorAll=()=>[toggle,full];
  strip.querySelector=k=>k==='input'?seek:clock;
  let now=0,id=0;
  const timers=new Map();
  function tick(ms){
    now+=ms;
    for(const [key,job] of timers)if(job.at<=now){timers.delete(key);job.fn();}
  }
  const env={window,stage,URL,location:{href:origin+'/canal.html'},$:()=>wrap,document:{createElement:()=>strip},
    setTimeout(fn,ms){timers.set(++id,{fn,at:now+ms});return id;},clearTimeout:key=>timers.delete(key),
    paused:false,mediaEl:{duration:120,currentTime:30,paused:false},
    setPaused(p,opt){assert.equal(opt.transient,true);env.paused=env.mediaEl.paused=p;}};
  vm.runInNewContext(playerCode+';bindHomeTransport();',env);
  return {env,stage,wrap,strip,seek,clock,toggle,tick};
}

test('la barra espera cinco segundos completos y cancela la espera al retirar el puntero',()=>{
  const {wrap,strip,tick}=transport();
  const mouse={pointerType:'mouse'}, visible=()=>Object.hasOwn(strip,'data-visible');
  wrap.pointerenter(mouse);tick(4999);
  assert.equal(visible(),false);
  wrap.pointerleave(mouse);tick(100);
  assert.equal(visible(),false);
  wrap.pointerenter(mouse);tick(4999);
  assert.equal(visible(),false);
  tick(1);assert.equal(visible(),true);
  wrap.pointerleave(mouse);assert.equal(visible(),false);
});

test('pausa, reanudación, búsqueda y relevo de vídeo usan el medio en curso',()=>{
  const {env,seek,clock,stage,toggle}=transport();
  assert.equal(clock.textContent,'0:30 / 2:00');
  assert.equal(seek.style['--progress'],'25%');
  toggle.click();assert.equal(env.mediaEl.paused,true);assert.equal(toggle.title,'Reproducir');
  seek.value='80';seek.input();
  assert.equal(env.mediaEl.currentTime,80);assert.equal(clock.textContent,'1:20 / 2:00');
  toggle.click();assert.equal(env.mediaEl.paused,false);assert.equal(toggle.title,'Pausar');
  const old=env.mediaEl;
  env.mediaEl={currentTime:0,duration:NaN};
  stage.timeupdate({target:old});assert.equal(seek.value,'80');
  stage.emptied({target:env.mediaEl});assert.equal(seek.disabled,true);
  env.mediaEl.duration=3601;stage.loadedmetadata({target:env.mediaEl});
  assert.equal(clock.textContent,'0:00 / 1:00:01');
  assert.equal(seek.disabled,false);
  env.mediaEl=null;stage['home-empty']();assert.equal(toggle.disabled,true);
});
