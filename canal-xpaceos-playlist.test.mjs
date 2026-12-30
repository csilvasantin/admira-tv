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
test('playlist: descarga inicial con indicador, empieza con la primera pieza, sigue el orden y repite',async()=>{
 const e=listaEntorno(),c=e.ctx;
 assert.equal(await c.executeQueuedCommand({cmd:'muralat-pl-a-abc123-0-101_102'}),'executed');
 assert.equal(await c.executeQueuedCommand({cmd:'muralat-pl-a-abc123-1-103'}),'executed');
 assert.equal(e.reproducciones.length,0);
 assert.equal(await c.executeQueuedCommand({cmd:'muralat-pl-g-abc123-0-1-3'}),'executed');
 await tick();
 e.primeroCtl.enqueue(new Uint8Array(50));await tick();
 assert.equal(c.xDropMarker().pct,50);assert.equal(e.reproducciones.length,0);
 e.primeroCtl.enqueue(new Uint8Array(50));e.primeroCtl.close();await tick();await tick();
 assert.deepEqual(e.reproducciones.map(x=>x.id),['uno']);
 assert.equal(c.xDropMarker().id,'xpaceos-drop:abc123:s');
 assert.equal(e.cache.has(e.items[1].url),false);
 e.segundoCtl.enqueue(new Uint8Array(100));e.segundoCtl.close();await tick();await tick();
 for(let i=0;i<3;i++){assert.equal(c.finishForcedTagPlayback(),true);await tick();await tick();}
 assert.deepEqual(e.reproducciones.map(x=>x.id),['uno','dos','tres','uno']);
 assert.deepEqual(JSON.parse(e.guardado.adtv_sd_lock).xlist.nums,[101,102,103]);
 e.cache.set(e.items[0].url,new Uint8Array([1]));
 await c.executeQueuedCommand({cmd:'muralat-drop-101-def456'});
 c.finishForcedTagPlayback();await tick();
 assert.deepEqual(e.reproducciones.slice(-2).map(x=>x.id),['uno','uno']);
});
test('playlist por etiqueta: usa el orden de la etiqueta y conserva la columna extendida',async()=>{
 const e=listaEntorno(),c=e.ctx;
 for(const it of e.items)e.cache.set(it.url,new Uint8Array([1]));
 assert.equal(await c.executeQueuedCommand({cmd:'muralat-pl-t-abc123-1-2-prueba'}),'executed');
 await tick();
 assert.equal(c.xDropMarker().id,'xpaceos-drop:abc123:h');
 assert.equal(e.reproducciones[0].id,'uno');
 const s=JSON.parse(e.guardado.adtv_sd_lock);
 assert.equal(s.xlist.tag,'prueba');assert.equal(s.xlist.col,1);assert.equal(s.xlist.cols,2);
});
test('playlist incompleta o pieza inexistente: no cambia la emisión',async()=>{
 const e=listaEntorno(),c=e.ctx;
 assert.equal(await c.executeQueuedCommand({cmd:'muralat-pl-a-abc123-0-101_102'}),'executed');
 assert.equal(await c.executeQueuedCommand({cmd:'muralat-pl-g-abc123-0-1-3'}),'failed');
 assert.equal(await c.executeQueuedCommand({cmd:'muralat-pl-s-def456-0-1-101_999'}),'failed');
 assert.equal(e.reproducciones.length,0);
});
