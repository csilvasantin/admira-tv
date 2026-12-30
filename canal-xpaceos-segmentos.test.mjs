import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const html=readFileSync(new URL('./canal.html',import.meta.url),'utf8');
const cut=(a,b)=>{const i=html.indexOf(a),j=html.indexOf(b,i+1);assert.ok(i>=0&&j>i,a);return html.slice(i,j);};
const tick=()=>new Promise(r=>setTimeout(r,10));

function entorno(){
 const cache=new Map(), informes=[], reproducciones=[];
 const item={id:'nuevo',num:2203,type:'image',url:'https://stock.admira.store/stock/nuevo/asset.png',size:100};
 const rect={left:100,top:50,right:900,bottom:650,width:800,height:600};
 const ctl={};
 const corriente={tagName:'VIDEO',ended:true,duration:10,currentTime:10,getBoundingClientRect:()=>rect,play:async()=>{}};
 const stage={getBoundingClientRect:()=>rect,contains:x=>x===corriente,querySelector:()=>corriente,
   classList:{contains:()=>false}};
 const body={appendChild(e){e.parentNode=this;}, };
 const document={body,createElement(){return {style:{},attrs:{},setAttribute(k,v){this.attrs[k]=v;},remove(){this.parentNode=null;},parentNode:null};},classList:{remove(){}},};
 document.body.classList={remove(){}};
 const c={
   match:async u=>cache.has(u)?new Response(cache.get(u)):undefined,
   put:async(u,r)=>{cache.set(u,new Uint8Array(await r.arrayBuffer()));},
   delete:async u=>{cache.delete(u);}
 };
 const stream=new ReadableStream({start(x){ctl.x=x;}});
 let fallar=false;
 const ctx={
   console,Response,AbortController,Blob,URL,Map,Set,Date,Promise,Number,String,Math,JSON,
   setTimeout,clearTimeout,setInterval,clearInterval,innerWidth:1000,innerHeight:700,
   document,stage,mediaEl:corriente,$:()=>null,window:{},effectiveRotation:()=>0,
   getComputedStyle:()=>({objectFit:'contain'}),KIND:{image:'image',video:'video',interactive:'interactive'},
   cacheOpen:async()=>c,_ready:new Set(),_dl:new Map(),_cBytes:0,_diskUrls:null,
   queueTechnicalAnalysis(){},storageTight:async()=>false,pruneCache:async()=>{},_quotaErr:()=>new Error('quota'),
   cacheReportThrottled(){},cacheReport(){informes.push(ctx.xDropMarker());},
   _coldWaiting:false,_warmWaiting:false,_streamOnly:new Set(),
   fetch:async()=>fallar?new Response('',{status:500}):new Response(stream,{status:200,headers:{'content-length':'100','content-type':'image/png'}}),
   stockItemByNum:async n=>n===2203?{...item}:null,screenItem:x=>x,
   _standby:false,paused:false,save(){},cancelScheduledStock(){},muroClear(){ctx._muroTile=null;},paintMuroTile(){},
   _muroTile:null,MURO_KEY:'muro',dlLine(){},flashCli(){},
   forcePlayNow:async(it,label,loop)=>{reproducciones.push({id:it.id,label,loop,cached:cache.has(it.url),muro:ctx._muroTile});return 'executed';},
   _nowItem:null,_postNow(){},guardPlayStarted(){},usesAdv:false,timer:null,startAdv(){},next(){ctx.nextCalls++;},nextCalls:0,
   MURO_CMD_RE:null,GENERICO_CMDS:['generico'],
 };
 vm.createContext(ctx);
 vm.runInContext(cut('function cacheable(it)','// URL reproducible desde la cache'),ctx);
 vm.runInContext(cut('// XpaceOS · contenido arrastrado','let scheduledStock=null'),ctx);
 vm.runInContext(cut('function cancelsScheduledStock(cmd)','// Telemetría de playat'),ctx);
 vm.runInContext(cut('async function executeQueuedCommand(c)','async function ackQueuedCommand'),ctx);
 return {ctx,c,cache,item,informes,reproducciones,ctl,set fallar(v){fallar=v;}};
}


function listaEntorno(){
 const e=entorno(),c=e.ctx;
 e.items=[
  {id:'uno',num:101,type:'video',size:100,url:'https://stock.admira.store/stock/uno/a.mp4',tags:['prueba']},
  {id:'dos',num:102,type:'video',size:100,url:'https://stock.admira.store/stock/dos/a.mp4',tags:['prueba']},
  {id:'tres',num:103,type:'image',size:100,url:'https://stock.admira.store/stock/tres/a.png',tags:['prueba']}
 ];
 e.guardado={};e.pedidas=[];
 c.stockItemByNum=async n=>{const x=e.items.find(i=>i.num===n);return x?{...x,_num:n}:null;};
 c.stockFullIndex=async()=>e.items;
 c.canonicalPlayTag=t=>t;
 c.save=(k,v)=>{e.guardado[k]=v;};
 c.forcePlayNow=async(it,label,loop)=>{
   e.playCount=(e.playCount||0)+1;
   e.reproducciones.push({id:it.id,label,loop});
   vm.runInContext('_sdLock='+JSON.stringify({num:it.num,id:it.id,item:it})+';_forcedTagPlayback={loop:true,item:_sdLock.item,phase:"playing"};',c);
   return 'executed';
 };
 c.play=async(i,it)=>{e.reproducciones.push({id:it.id});};
 let primero;
 e.primero=new ReadableStream({start(x){primero=x;}});e.primeroCtl=primero;
 let segundo;
 e.segundo=new ReadableStream({start(x){segundo=x;}});e.segundoCtl=segundo;
 c.fetch=async(url)=>{
   e.pedidas.push(url);
   const body=url===e.items[0].url?e.primero:url===e.items[1].url?e.segundo:new Uint8Array(100);
   return new Response(body,{status:200,headers:{'content-length':'100','content-type':'video/mp4'}});
 };
 vm.runInContext(cut('var _sdLock=null;','async function sdLockRestore'),c);
 vm.runInContext(cut('function beginForcedTagPlayback(wanted)','let _plPool=0'),c);
 return e;
}

function preparar(){
 const e=listaEntorno(),c=e.ctx;
 c.fetch=async()=>new Response(new Uint8Array(100),{status:200,headers:{'content-length':'100','content-type':'video/mp4'}});
 c.timers=[];
 c.setInterval=(fn)=>{c.timers.push(fn);return c.timers.length;};
 c.clearInterval=()=>{};
 c.xSegPlayed=[];
 c.forcePlayNow=async(it,label,loop)=>{
   c.xSegPlayed.push(it);
   vm.runInContext('_sdLock='+JSON.stringify({num:it._num||it.num,id:it.id,item:it})+';_forcedTagPlayback={loop:true,item:_sdLock.item,phase:"playing"};',c);
   return 'executed';
 };
 return e;
}
function video(c){
 const handlers={};
 return {currentTime:0,duration:100,readyState:1,paused:false,seeking:false,ended:false,loop:true,
 addEventListener(k,f){handlers[k]=f;},play:async()=>{},pause(){this.paused=true;},fire(k){handlers[k]?.();}};
}

test('segmento: reproduce solo el intervalo, lo repite y lo restaura',async()=>{
 const e=preparar(),c=e.ctx;
 assert.equal(await c.executeQueuedCommand({cmd:'muralat-pl-c-abc123-0-1-101_20_35'}),'executed');
 await tick();await tick();await tick();
 const list=vm.runInContext('_sdLock.xlist',c);
 assert.equal(list.items.length,1);
 const it=list.items[0];
 assert.equal(it._xSeg.start,20);assert.equal(it._xSeg.end,35);
 const v=video(c);c.mediaEl=v;
 vm.runInContext('_playTok=7',c);
 c.xSegAttach(v,it,7);
 assert.equal(v.currentTime,20);assert.equal(v.loop,false);
 v.currentTime=34;v.fire('timeupdate');assert.equal(v.currentTime,34);
 v.currentTime=35;v.fire('timeupdate');assert.equal(v.currentTime,20);
 const saved=JSON.parse(Object.values(e.guardado).find(x=>typeof x==='string'&&x.includes('"segmentos"')));
 assert.deepEqual(saved.xlist.segmentos,[[20,35]]);
 vm.runInContext('_sdLock=null;_playTok=8',c);
 v.fire('timeupdate');
 await c.xListRestore(saved,it);
 assert.equal(vm.runInContext('_sdLock.xlist.items[0]._xSeg.start',c),20);
});

test('varios segmentos: sigue el orden y rechaza intervalos inválidos',async()=>{
 const e=preparar(),c=e.ctx;
 assert.equal(await c.executeQueuedCommand({cmd:'muralat-pl-b-abc123-1-101_2_3'}),'failed');
 assert.equal(await c.executeQueuedCommand({cmd:'muralat-pl-c-abc123-0-1-101_30_20'}),'failed');
 assert.equal(await c.executeQueuedCommand({cmd:'muralat-pl-b-def456-0-101_2_8_101_20_30'}),'executed');
 assert.equal(await c.executeQueuedCommand({cmd:'muralat-pl-h-def456-0-1-2'}),'executed');
 await tick();await tick();await tick();
 const list=vm.runInContext('_sdLock.xlist',c);
 assert.deepEqual(Array.from(list.items,x=>x._xSeg.start),[2,20]);
 let avances=0;c.xListAdvance=async()=>{avances++;};
 const v=video(c);c.mediaEl=v;vm.runInContext('_playTok=3',c);
 c.xSegAttach(v,list.items[0],3);
 v.currentTime=8;v.fire('timeupdate');
 assert.equal(avances,1);
 assert.equal(await c.executeQueuedCommand({cmd:'muralat-pl-s-ghi789-0-1-101_102'}),'executed');
});

test('volumen: órdenes válidas guardan el volumen de esta pantalla',async()=>{
 const e=preparar(),c=e.ctx;
 Object.assign(c,{PLANETA_AUDIO:true,scr:{screen:'admiranext05-a'},volume:1,muted:true,planetaAudioOn:false});
 c.planetaAudioElegir=on=>{c.planetaAudioOn=on;};
 c.applyAudio=()=>{c. aplicado=true;};
 c.document.querySelectorAll=()=>[];
 c.mediaEl=null;
 assert.equal(await c.executeQueuedCommand({cmd:'muralat-vol-101'}),'failed');
 assert.equal(await c.executeQueuedCommand({cmd:'muralat-vol-x'}),'failed');
 assert.equal(c.volume,1);
 assert.equal(await c.executeQueuedCommand({cmd:'muralat-vol-40'}),'executed');
 assert.equal(c.volume,.4);assert.equal(c.muted,false);
 assert.equal(e.guardado['adtv_planeta_vol:admiranext05-a'],'0.4');
 assert.equal(await c.executeQueuedCommand({cmd:'muralat-vol-0'}),'executed');
 assert.equal(c.muted,true);
});
