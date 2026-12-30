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

test('pieza en caché: cambia inmediatamente y sin indicador',async()=>{
 const e=entorno();e.cache.set(e.item.url,new Uint8Array([1,2]));
 assert.equal(await e.ctx.executeQueuedCommand({cmd:'muralat-drop-2203-abc123'}),'executed');
 assert.equal(e.reproducciones.length,1);
 assert.equal(vm.runInContext('_xDropEl',e.ctx),null);
 assert.equal(e.ctx.xDropMarker().id,'xpaceos-drop:abc123:h');
});

test('sin caché: mantiene la pieza actual, informa de bytes reales y cambia al terminar',async()=>{
 const e=entorno();
 assert.equal(await e.ctx.executeQueuedCommand({cmd:'muralat-drop-2203-abc123-1-2'}),'executed');
 await tick();
 const dot=vm.runInContext('_xDropEl',e.ctx);
 assert.ok(dot);assert.match(dot.style.cssText,/width:6\.0px;height:6px/);
 assert.equal(e.reproducciones.length,0);
 assert.equal(e.ctx.xDropHold(),true);
 assert.equal(e.ctx.mediaEl.currentTime,0);
 e.ctl.x.enqueue(new Uint8Array(40));await tick();
 assert.equal(e.ctx.xDropMarker().pct,40);
 assert.match(dot.style.cssText,/height:3px/);
 assert.equal(e.reproducciones.length,0);
 e.ctx.cacheReport();
 e.ctl.x.enqueue(new Uint8Array(60));e.ctl.x.close();await tick();await tick();
 assert.equal(e.reproducciones.length,1);
 assert.equal(e.reproducciones[0].cached,true);
 assert.equal(e.reproducciones[0].loop,true);
 assert.equal(e.reproducciones[0].muro.col,1);
 assert.equal(e.reproducciones[0].muro.cols,2);
 assert.equal(vm.runInContext('_xDropEl',e.ctx),null);
 assert.equal(e.ctx.xDropMarker().id,'xpaceos-drop:abc123:s');
 assert.ok(e.informes.some(x=>x&&x.pct===40));
});

test('una orden posterior cancela el cambio pendiente',async()=>{
 const e=entorno();
 await e.ctx.executeQueuedCommand({cmd:'muralat-drop-2203-abc123'});
 await tick();
 // Otra orden de contenido sustituye a la anterior.
 assert.equal(await e.ctx.executeQueuedCommand({cmd:'muralat-drop-999-def456'}),'failed');
 e.ctl.x.enqueue(new Uint8Array(100));e.ctl.x.close();await tick();await tick();
 assert.equal(e.reproducciones.length,0);
 assert.equal(vm.runInContext('_xDropEl',e.ctx),null);
 assert.ok(e.informes.some(x=>x&&x.id==='xpaceos-drop:abc123:c'));
 assert.equal(e.ctx.xDropMarker().id,'xpaceos-drop:def456:f');
});

test('fallo de descarga: sigue la pieza actual y desaparece el indicador',async()=>{
 const e=entorno();e.fallar=true;
 await e.ctx.executeQueuedCommand({cmd:'muralat-drop-2203-abc123'});
 await tick();await tick();
 assert.equal(e.reproducciones.length,0);
 assert.equal(vm.runInContext('_xDropEl',e.ctx),null);
 assert.equal(e.ctx.xDropMarker().id,'xpaceos-drop:abc123:f');
 assert.equal(await e.ctx.executeQueuedCommand({cmd:'muralat-drop-999-abc123'}),'failed');
 assert.equal(await e.ctx.executeQueuedCommand({cmd:'muralat-drop-2203-abc123-2-2'}),'failed');
});
