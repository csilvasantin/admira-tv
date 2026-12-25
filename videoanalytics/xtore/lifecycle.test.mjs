// In-process fixtures only. These do not select a real browser capture source,
// bypass browser permissions, or inject synthetic detections into the UI preview.
import test,{afterEach} from 'node:test';
import assert from 'node:assert/strict';
import {trackColor} from './tracking-overlay.mjs';
import {PRESET_KEY} from './preset.mjs';
import {readFileSync} from 'node:fs';
let serial=0;
const cleanups=[];
afterEach(async()=>{for(const cleanup of cleanups.splice(0))await cleanup();});
async function fixture({surface='browser',denied=false,captureError=null,slowLoad=false,slowCapture=false,slowPlay=false,withoutFrames=false,segment,storage,sourceWidth=1280,sourceHeight=720,twin=false,auto=false,query,tfReady=async()=>{}}={}){
  const nodes=new Map();
  class Element {
    get ownerDocument(){return doc;}
    constructor(id=''){this.listeners={};this.style={};this.classList={add(){},remove(){},toggle(){}};this.hidden=false;this.disabled=false;this.value='';this.textContent='';this.children=[];this.clientWidth=960;this.clientHeight=540;this.videoWidth=1280;this.videoHeight=720;this.readyState=2;this.currentTime=1;this.width=640;this.height=480;this.id=id;}
    set id(id){this._id=id;if(id)nodes.set(id,this);}get id(){return this._id;}
    addEventListener(type,fn){(this.listeners[type]??=[]).push(fn);}
    focus(){this.focused=true;}
    removeEventListener(type,fn){this.listeners[type]=(this.listeners[type]||[]).filter(listener=>listener!==fn);}
    async emit(type,event={}){for(const fn of this.listeners[type]||[])await fn(event);}
    append(...children){this.children.push(...children);for(const child of children)child.parentNode=this;}replaceChildren(...children){this.children=children;}
    querySelectorAll(tag){return this.children.flatMap(child=>[...(child.tagName===tag?[child]:[]),...child.querySelectorAll(tag)]);}
    getContext(){const node=this;return {save(){},restore(){},setLineDash(value){this.dash=value;},fillRect(){},clearRect(){},strokeRect(...rect){(node.strokes??=[]).push({rect,color:this.strokeStyle,dash:this.dash});},fillText(text){(node.labels??=[]).push({text,color:this.fillStyle});},drawImage:source=>{this.lastDrawSource=source;},putImageData:data=>{this.lastImageData=data;},getImageData:(x,y,width,height)=>({width,height,data:new Uint8ClampedArray(width*height*4).fill(127)}),measureText(){return {width:100};}};}
    toDataURL(type='image/png'){return `data:${type};base64,${'A'.repeat(64)}`;}
    setAttribute(name,value){this[name]=value;}removeAttribute(name){delete this[name];}load(){}async play(){}remove(){this.removed=true;if(this.parentNode)this.parentNode.children=this.parentNode.children.filter(c=>c!==this);}
  }
  const get=id=>nodes.get(id)||new Element(id);
  const doc=new Element();doc.hidden=false;doc.getElementById=get;doc.createElement=tag=>{const e=Object.assign(new Element(),{tagName:tag});if(tag==='iframe'){e.sent=[];e.contentWindow={postMessage:(data,origin)=>e.sent.push({data,origin})};}return e;};doc.head=new Element();
  const win=new Element();win.tf={ready:tfReady,getBackend:()=> 'fixture',io:{http:()=>({load:async()=>({})})}};
  if(auto||query)win.location={origin:'https://admira.tv',search:query||'?auto=1'};
  const twinSent=[],twinPeer={closed:false,postMessage:data=>twinSent.push(data)};
  if(twin){
    win.location={origin:'https://admira.tv',search:'?twinOrigin=https%3A%2F%2Fwww.xpaceos.com&twinSession=00000000-0000-0000-0000-000000000001'};
    win.opener=twinPeer;win.createImageBitmap=async source=>({source,close(){}});
  }
  win.localStorage=storage;
  get('scene').videoWidth=sourceWidth;get('scene').videoHeight=sourceHeight;
  get('scene').requestVideoFrameCallback=fn=>{if(!withoutFrames)queueMicrotask(fn);return 1;};
  get('scene').cancelVideoFrameCallback=()=>{};
  if(segment)win.deeplab={load:async()=>({segment,dispose(){}})};
  let finishLoad,finishDetection,finishPlay;
  if(slowPlay)get('scene').play=()=>new Promise(resolve=>{finishPlay=resolve;});
  const detections=[];
  const detector={detect:()=>new Promise((resolve,reject)=>{finishDetection=resolve;detections.push({resolve,reject});}),dispose(){}};
  win.cocoSsd={load:()=>slowLoad?new Promise(resolve=>{finishLoad=()=>resolve(detector);}):Promise.resolve(detector)};
  const captures=[];
  function captureSource(){
    const track=new Element();track.readyState='live';track.stopped=false;track.stop=()=>{track.stopped=true;track.readyState='ended';};track.getSettings=()=>({displaySurface:surface});
    return {track,stream:{getTracks:()=>[track],getVideoTracks:()=>[track]}};
  }
  const firstCapture=captureSource(),{track}=firstCapture;
  Object.defineProperty(globalThis,'navigator',{configurable:true,value:{mediaDevices:{getDisplayMedia:async()=>{
    const capture=captures.length?captureSource():firstCapture;captures.push(capture);
    if(denied||captureError)throw Object.assign(new Error(),{name:captureError||'NotAllowedError'});
    if(slowCapture)return new Promise((resolve,reject)=>{capture.resolve=()=>resolve(capture.stream);capture.reject=reject;});
    return capture.stream;
  }}}});
  globalThis.document=doc;globalThis.window=win;globalThis.ResizeObserver=class{observe(){}};
  globalThis.ImageData=class{constructor(data,width,height){Object.assign(this,{data,width,height});}};
  get('confidence').value='65';
  await import(`./xtore.mjs?fixture=${++serial}`);
  cleanups.push(async()=>{await get('stop').emit('click');await get('stop-signage').emit('click');});
  const calibrate=async()=>{await get('edit-coordinates').emit('click');await get('apply-coordinates').emit('click');};
  return {get,doc,win,track,calibrate,detections,twinSent,twinPeer,captures,finishCapture:(index=0)=>captures[index].resolve(),finishPlay:()=>finishPlay(),finishLoad:()=>finishLoad(),finishDetection:()=>finishDetection?.([])};
}

function savedFraming({source=[1280,720],tablet=true}={}){
  const data=new Map([[PRESET_KEY,JSON.stringify({version:1,savedAt:1000,source,roi:[.7,.02,.28,.3],tablet:tablet?[[.77,.49],[.89,.51],[.87,.67],[.75,.64]]:null,signage:null})]]);
  return {getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)};
}
const flush=()=>new Promise(resolve=>setImmediate(resolve));

test('assisted start focuses the capture button and sends heartbeats only after inference',async t=>{
  t.mock.timers.enable({apis:['Date','setTimeout','setInterval'],now:Date.parse('2026-12-14T10:00:00Z')});
  const sent=[];
  t.mock.method(globalThis,'fetch',async (url,options)=>{
    if(url==='/videoanalytics/api/analisis-latido')sent.push({options,...JSON.parse(options.body)});
    return new Response(null,{status:503});
  });
  const f=await fixture({auto:true,storage:savedFraming()});
  await flush();
  assert.equal(f.get('analyze').focused,true);
  assert.equal(f.get('analysis-assistance').hidden,false);
  assert.equal(f.get('analysis-assistance-main').hidden,false);
  assert.match(f.get('analysis-assistance-main').textContent,/Pulsa «Arrancar cámara y análisis»/);
  const html=readFileSync(new URL('./index.html',import.meta.url),'utf8');
  assert.match(html,/<main\b[^>]*>[\s\S]*?<p id="analysis-assistance-main"[^>]*>[\s\S]*?<div id="stage"[\s\S]*?<\/main>/);
  assert.equal(f.captures.length,0);
  assert.equal(sent.length,0);
  await f.get('analyze').emit('click');
  assert.equal(f.captures.length,1);
  assert.equal(f.get('analysis-assistance').hidden,true);
  assert.equal(f.get('analysis-assistance-main').hidden,true);
  assert.equal(sent.length,0);
  f.finishDetection();await flush();
  assert.deepEqual(sent.map(row=>row.state),['analizando']);
  await f.win.emit('online');
  f.get('scene').currentTime++;
  t.mock.timers.tick(125);await flush();
  assert.equal(sent.length,1);
  f.finishDetection();await flush();
  assert.deepEqual(sent.map(row=>row.state),['analizando','analizando']);
  await f.get('analyze').emit('click');
  t.mock.timers.tick(11*60_000);await flush();
  assert.equal(f.detections.length,2);
  await f.win.emit('pagehide');
  assert.deepEqual(sent.map(row=>row.state),['analizando','analizando','pausado','desconectado']);
  assert.ok(sent.every(row=>row.options.keepalive&&row.options.credentials==='same-origin'));
  assert.ok(sent.every(row=>row.startedAt===sent[0].startedAt));
});

const kioskQuery='?auto=1&captura=1';
function kioskClock(t,now='2026-12-14T10:00:00Z'){
  t.mock.timers.enable({apis:['Date','setTimeout','setInterval'],now:Date.parse(now)});
  return async ms=>{t.mock.timers.tick(ms);await flush();};
}

test('kiosk requests capture once after the detector is prepared, then respects manual pause',async t=>{
  const advance=kioskClock(t);
  const f=await fixture({query:kioskQuery,slowLoad:true,storage:savedFraming()});
  await flush();
  assert.equal(f.captures.length,0);
  f.finishLoad();await flush();
  assert.equal(f.captures.length,1);
  assert.equal(f.detections.length,1);
  await f.get('analyze').emit('click');
  await f.track.emit('ended');
  await advance(120_000);
  assert.equal(f.captures.length,1);
});

test('kiosk requires both exact parameter values and requests calibration with no framing',async t=>{
  kioskClock(t);
  for(const query of ['?captura=1','?auto=1&captura=0','?auto=1']){
    const f=await fixture({query});await flush();
    assert.equal(f.captures.length,0,query);
  }
  const f=await fixture({query:kioskQuery});await flush();
  assert.equal(f.captures.length,1);
  assert.equal(f.detections.length,0);
  assert.match(f.get('status').textContent,/Marca las esquinas/);
});

test('kiosk backs off after denial to at most one attempt per two minutes',async t=>{
  const advance=kioskClock(t);
  const f=await fixture({query:kioskQuery,denied:true});await flush();
  let attempts=1;
  for(const delay of [15_000,30_000,60_000,120_000,120_000]){
    await advance(delay-1);
    assert.equal(f.captures.length,attempts);
    await advance(1);
    assert.equal(f.captures.length,++attempts);
  }
  assert.match(f.get('analysis-assistance-main').textContent,/No se ha concedido permiso/);
});

test('kiosk retires wrong surfaces or absent frames and retries only in Madrid analysis hours',async t=>{
  const advance=kioskClock(t,'2026-12-14T19:59:54Z');
  const wrong=await fixture({query:kioskQuery,surface:'window'});await flush();
  assert.equal(wrong.track.stopped,true);
  assert.match(wrong.get('analysis-assistance-main').textContent,/Selecciona una pestaña/);
  await wrong.win.emit('pagehide');
  const f=await fixture({query:kioskQuery,withoutFrames:true,slowPlay:true});await flush();
  await advance(5000);
  assert.equal(f.track.stopped,true);
  assert.equal(f.get('scene').srcObject,null);
  assert.match(f.get('analysis-assistance-main').textContent,/No llegan fotogramas/);
  await advance(15_000);
  assert.equal(f.captures.length,1);
  t.mock.timers.setTime(Date.parse('2026-12-15T08:00:00Z'));
  await advance(15_000);
  assert.equal(f.captures.length,2);
});

test('kiosk respects manual disconnect while the picker is pending',async t=>{
  const advance=kioskClock(t);
  const f=await fixture({query:kioskQuery,slowCapture:true});await flush();
  assert.equal(f.captures.length,1);
  await f.get('stop').emit('click');
  f.finishCapture();await flush();
  await advance(120_000);
  assert.equal(f.track.stopped,true);
  assert.equal(f.captures.length,1);
});

test('quick start requests the picker in the click and starts with compatible saved framing without another click',async()=>{
  const f=await fixture({storage:savedFraming()});
  assert.equal(f.get('analyze').disabled,false);assert.equal(f.get('analyze').textContent,'Arrancar cámara y análisis');
  const starting=f.get('analyze').emit('click');assert.equal(f.captures.length,1);
  await starting;
  assert.equal(f.get('connection').textContent,'Analizando');assert.equal(f.detections.length,1);
  assert.equal(f.get('analyze').textContent,'Pausar análisis');assert.equal(f.get('tablet').hidden,false);
});
test('quick start without saved framing only opens explicit marking and never starts when marking completes',async()=>{
  const f=await fixture();await f.get('analyze').emit('click');
  assert.equal(f.get('connection').textContent,'Pestaña conectada');assert.equal(f.detections.length,0);
  assert.match(f.get('calibration-status').textContent,/Marcando cámara/);assert.match(f.get('status').textContent,/después.*pulsa Iniciar/);
  await f.calibrate();await flush();assert.equal(f.detections.length,0);
  assert.equal(f.get('analyze').disabled,false);await f.get('analyze').emit('click');assert.equal(f.detections.length,1);
  assert.equal(f.captures.length,1);
});
test('quick start preserves an incompatible preset and requires new explicit marking',async()=>{
  const storage=savedFraming(),saved=storage.getItem(PRESET_KEY),f=await fixture({storage,sourceWidth:1440});
  await f.get('analyze').emit('click');
  assert.equal(f.detections.length,0);assert.equal(f.get('analyze').disabled,true);
  assert.match(f.get('preset-status').textContent,/formato.*distinto/);assert.match(f.get('calibration-status').textContent,/Marcando cámara/);
  assert.equal(storage.getItem(PRESET_KEY),saved);assert.equal(f.get('count-person').textContent,'0');
});
test('quick start with only a camera mark works both standalone and with a linked twin',async t=>{
  t.mock.timers.enable({apis:['setTimeout','setInterval']});
  const f=await fixture({storage:savedFraming({tablet:false})});assert.equal(f.get('saved-presets').value,'0');await f.get('analyze').emit('click');
  assert.equal(f.detections.length,1);assert.equal(f.get('connection').textContent,'Analizando');assert.equal(f.get('tablet').hidden,true);assert.equal(f.get('signage').hidden,false);
  await f.get('stop').emit('click');
  const twin=await fixture({storage:savedFraming({tablet:false}),twin:true});await twin.get('analyze').emit('click');
  assert.equal(twin.detections.length,1);assert.equal(twin.get('connection').textContent,'Analizando');
});
test('quick start permission denial remains retryable and never invokes the detector',async()=>{
  const f=await fixture({denied:true,storage:savedFraming()});await f.get('analyze').emit('click');
  assert.equal(f.captures.length,1);assert.equal(f.detections.length,0);assert.equal(f.get('analyze').disabled,false);
  assert.equal(f.get('analyze').textContent,'Arrancar cámara y análisis');assert.match(f.get('status').textContent,/No se ha concedido permiso/);
});
test('quick start suppresses double clicks and a cancelled picker cannot replace a later request',async()=>{
  const f=await fixture({slowCapture:true,storage:savedFraming()});
  const first=f.get('analyze').emit('click');await f.get('analyze').emit('click');await f.get('connect').emit('click');
  assert.equal(f.captures.length,1);assert.equal(f.get('stop').disabled,false);
  await f.get('stop').emit('click');const second=f.get('analyze').emit('click');
  assert.equal(f.captures.length,2);f.finishCapture(0);await first;
  assert.equal(f.captures[0].track.stopped,true);assert.equal(f.get('analyze').disabled,true);
  assert.equal(f.get('analyze').textContent,'Conectando cámara…');assert.equal(f.get('scene').srcObject,null);assert.equal(f.detections.length,0);
  f.finishCapture(1);await second;
  assert.equal(f.get('scene').srcObject,f.captures[1].stream);assert.equal(f.captures[1].track.stopped,false);assert.equal(f.detections.length,1);
});
test('a rejected obsolete picker does not replace the status or busy state of the current request',async()=>{
  const f=await fixture({slowCapture:true});const first=f.get('analyze').emit('click');await f.get('stop').emit('click');
  const second=f.get('analyze').emit('click');const status=f.get('status').textContent;
  f.captures[0].reject(Object.assign(new Error(),{name:'NotAllowedError'}));await first;
  assert.equal(f.get('status').textContent,status);assert.equal(f.get('analyze').disabled,true);
  await f.get('stop').emit('click');f.finishCapture(1);await second;
  assert.equal(f.captures[1].track.stopped,true);assert.equal(f.detections.length,0);
});
test('quick start waits for video dimensions to restore the preset but does not need another click',async()=>{
  const f=await fixture({storage:savedFraming(),sourceWidth:0,sourceHeight:0});
  const starting=f.get('analyze').emit('click');await flush();assert.equal(f.get('stop').disabled,false);assert.equal(f.detections.length,0);
  f.get('scene').videoWidth=1280;f.get('scene').videoHeight=720;await f.get('scene').emit('loadedmetadata');await starting;
  assert.equal(f.detections.length,1);assert.equal(f.get('connection').textContent,'Analizando');
  assert.equal(f.get('scene').listeners.loadedmetadata.length,0);
});
test('a metadata timeout leaves a connected source with no delayed auto-start when dimensions arrive later',async t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  const f=await fixture({storage:savedFraming(),sourceWidth:0,sourceHeight:0}),starting=f.get('analyze').emit('click');await flush();
  t.mock.timers.tick(10000);await starting;
  assert.equal(f.get('connection').textContent,'Pestaña conectada');assert.equal(f.detections.length,0);
  assert.match(f.get('status').textContent,/esperando vídeo/);assert.equal(f.get('scene').listeners.loadedmetadata.length,0);
  f.get('scene').videoWidth=1280;f.get('scene').videoHeight=720;await f.get('scene').emit('resize');
  assert.equal(f.get('analyze').disabled,false);assert.equal(f.detections.length,0);
  await f.get('analyze').emit('click');assert.equal(f.detections.length,1);assert.equal(f.captures.length,1);
});
test('a picker-induced hidden page starts analysis while hidden (background analysis, 14-12-2026)',async t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  const f=await fixture({slowCapture:true,storage:savedFraming()}),starting=f.get('analyze').emit('click');
  f.doc.hidden=true;await f.doc.emit('visibilitychange');assert.equal(f.get('analyze').textContent,'Conectando cámara…');
  f.finishCapture();await starting;
  assert.equal(f.track.stopped,false);assert.equal(f.detections.length,1);
  f.doc.hidden=false;await f.doc.emit('visibilitychange');f.get('scene').currentTime++;t.mock.timers.tick(500);await flush();
  assert.equal(f.captures.length,1);
});
test('demo starts with saved framing even when dimensions first arrive after the metadata timeout',async t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  const f=await fixture({storage:savedFraming(),sourceWidth:0,sourceHeight:0});
  const sharing=f.get('demo-share').emit('click');await flush();
  t.mock.timers.tick(10000);await sharing;
  assert.equal(f.get('connection').textContent,'Pestaña conectada');
  assert.equal(f.detections.length,0);
  f.get('scene').videoWidth=1280;f.get('scene').videoHeight=720;
  await f.get('scene').emit('resize');await flush();
  assert.equal(f.get('connection').textContent,'Analizando');
  assert.equal(f.detections.length,1);assert.equal(f.captures.length,1);
});
test('disconnect cancels a pending video play or metadata wait and late readiness cannot start analysis',async()=>{
  for(const options of [{slowPlay:true},{sourceWidth:0,sourceHeight:0}]){
    const f=await fixture({...options,storage:savedFraming()}),starting=f.get('analyze').emit('click');await flush();
    await f.get('stop').emit('click');await starting;
    assert.equal(f.track.stopped,true);assert.equal(f.get('scene').srcObject,null);assert.equal(f.get('analyze').disabled,false);
    if(options.slowPlay)f.finishPlay();else{f.get('scene').videoWidth=1280;f.get('scene').videoHeight=720;await f.get('scene').emit('loadedmetadata');}
    await flush();assert.equal(f.detections.length,0);assert.equal(f.get('connection').textContent,'Cámara sin conectar');
  }
});
test('resuming connected analysis reuses its capture and preserves counts and the music player',async()=>{
  const f=await fixture({storage:savedFraming()}),player=f.get('signage').children[0];
  await f.get('analyze').emit('click');await f.get('add-scooter').emit('click');await f.get('analyze').emit('click');
  assert.equal(f.get('analyze').textContent,'Iniciar análisis');f.finishDetection();await flush();
  await f.get('analyze').emit('click');
  assert.equal(f.captures.length,1);assert.equal(f.get('count-scooter').textContent,'1');assert.equal(f.get('signage').children[0],player);
  assert.equal(f.get('connection').textContent,'Analizando');
});

test('twin camera stays independent of pending inference, never repeats a frozen frame, and stops on pause',async t=>{
  t.mock.timers.enable({apis:['setTimeout','setInterval','Date'],now:10000});
  const f=await fixture({twin:true});
  await f.win.emit('message',{source:f.twinPeer,origin:'https://www.xpaceos.com',data:{source:'xpace-xtore-twin',screen:'xtore-virtual-zapatillas',session:'00000000-0000-0000-0000-000000000001',event:'ready'}});
  await f.get('connect').emit('click');await f.calibrate();await f.get('analyze').emit('click');
  await new Promise(r=>setImmediate(r));
  const frames=()=>f.twinSent.filter(d=>d.event==='camera').length;
  assert.equal(f.detections.length,1);assert.equal(frames(),1);
  t.mock.timers.tick(1000);await new Promise(r=>setImmediate(r));assert.equal(frames(),1);
  f.get('scene').currentTime=2;t.mock.timers.tick(250);await new Promise(r=>setImmediate(r));assert.equal(frames(),2);
  await f.get('analyze').emit('click');
  f.get('scene').currentTime=3;t.mock.timers.tick(1000);await new Promise(r=>setImmediate(r));assert.equal(frames(),2);
  f.finishDetection();await new Promise(r=>setImmediate(r));
});

test('real confirmed trajectories travel while bitmaps wait; H preserves traffic and a manual scooter reuses its geometry',async t=>{
  t.mock.timers.enable({apis:['setTimeout','setInterval','Date'],now:10000});
  let now=10000;t.mock.method(performance,'now',()=>now);
  const flush=()=>new Promise(r=>setImmediate(r));
  const f=await fixture({twin:true});
  await f.win.emit('message',{source:f.twinPeer,origin:'https://www.xpaceos.com',data:{source:'xpace-xtore-twin',screen:'xtore-virtual-zapatillas',session:'00000000-0000-0000-0000-000000000001',event:'ready'}});
  let resolveBitmap;f.win.createImageBitmap=()=>new Promise(resolve=>{resolveBitmap=resolve;});
  await f.get('connect').emit('click');await f.calibrate();await f.get('analyze').emit('click');await flush();
  const prediction=[{class:'person',score:.95,bbox:[50,20,50,120]}];
  f.detections[0].resolve(prediction);await flush();
  const latest=()=>f.twinSent.filter(d=>d.event==='traffic').at(-1);
  assert.equal(latest().traffic.tracks.length,0); // The first observation is not confirmed.
  f.get('scene').currentTime++;now+=125;t.mock.timers.tick(125);await flush();f.detections[1].resolve(prediction);await flush();
  const person=latest().traffic.tracks[0];assert.equal(person.kind,'person');assert.equal(person.id,1);
  assert.equal(latest().traffic.frameAt,10125);assert.equal(person.observedAt,10125);
  assert.equal(f.twinSent.some(d=>d.event==='camera'),false); // Metadata did not wait for encoding.
  const off=f.twinSent.filter(d=>d.event==='traffic-off').length;
  await f.get('hide-people').emit('click');assert.equal(f.twinSent.filter(d=>d.event==='traffic-off').length,off);
  f.get('scooter-track').value='1';await f.get('confirm-scooter-track').emit('click');assert.equal(f.get('count-scooter').textContent,'1');
  f.get('scene').currentTime++;now+=125;t.mock.timers.tick(125);await flush();f.detections[2].resolve(prediction);await flush();
  const scooter=latest().traffic.tracks[0];assert.equal(scooter.kind,'scooter');assert.equal(scooter.manual,true);
  assert.deepEqual(scooter.box,person.box);assert.equal(scooter.id,person.id);
  await f.get('analyze').emit('click');assert.equal(f.twinSent.filter(d=>d.event==='traffic-off').length,off+1);
  const packets=f.twinSent.filter(d=>d.event==='traffic').length;
  resolveBitmap({close(){}});await flush();now+=500;t.mock.timers.tick(500);await flush();
  assert.equal(f.twinSent.filter(d=>d.event==='traffic').length,packets);assert.equal(f.get('count-scooter').textContent,'1');
});

test('clean pair retries after a recent raw preview throttled its first send, keeping the capture age and expiry',async t=>{
  t.mock.timers.enable({apis:['setTimeout','setInterval','Date'],now:10000});
  let now=10000;t.mock.method(performance,'now',()=>now);
  const tick=async ms=>{now+=ms;t.mock.timers.tick(ms);await new Promise(r=>setImmediate(r));};
  const f=await fixture({twin:true});
  await f.win.emit('message',{source:f.twinPeer,origin:'https://www.xpaceos.com',data:{source:'xpace-xtore-twin',screen:'xtore-virtual-zapatillas',session:'00000000-0000-0000-0000-000000000001',event:'ready'}});
  await f.get('connect').emit('click');await f.calibrate();await f.get('analyze').emit('click');
  await new Promise(r=>setImmediate(r));
  f.get('scene').currentTime=2;await tick(250);
  assert.equal(f.twinSent.filter(d=>d.event==='camera').at(-1).frameAt,10250);
  await tick(50);
  f.detections[0].resolve([{class:'person',score:.95,bbox:[50,20,50,120]}]);
  await new Promise(r=>setImmediate(r));
  assert.equal(f.twinSent.some(d=>d.event==='camera'&&d.modified),false);
  // The next inference remains pending. The preview timer must retry the fresh
  // analyzed pair rather than suppress all camera output while it exists.
  await tick(200);
  const first=f.twinSent.filter(d=>d.event==='camera'&&d.modified).at(-1);assert.ok(first);
  assert.equal(first.frameAt,10000);assert.ok(first.originalBitmap);
  assert.equal(first.bitmap.source.labels.at(-1).text,'Persona · ID 1');
  assert.equal(first.bitmap.source.strokes.at(-1).color,trackColor(1));
  await tick(500);
  assert.equal(f.twinSent.filter(d=>d.event==='camera'&&d.modified).at(-1).frameAt,10000);
  const sent=f.twinSent.filter(d=>d.event==='camera'&&d.modified).length;
  f.get('scene').currentTime=3;await tick(500);
  assert.equal(f.twinSent.filter(d=>d.event==='camera'&&d.modified).length,sent);
  assert.equal(f.twinSent.filter(d=>d.event==='camera').at(-1).modified,false);
  assert.equal(f.get('count-person').textContent,'0');
  assert.match(f.get('clean-status').textContent,/sin fotograma reciente/);
  await f.get('analyze').emit('click');f.finishDetection();await new Promise(r=>setImmediate(r));
});

test('permission denial stays disconnected and is explained',async()=>{
  const f=await fixture({denied:true});await f.get('connect').emit('click');
  assert.equal(f.get('connection').textContent,'Cámara sin conectar');
  assert.match(f.get('status').textContent,/No se ha concedido permiso/);
  assert.equal(f.get('analyze').disabled,false);
  assert.equal(f.get('analyze').textContent,'Arrancar cámara y análisis');
});
test('H requires calibration, toggles preview and original iPad feed and never starts analysis or resets counts',async()=>{
  const f=await fixture();assert.equal(f.get('hide-people').disabled,true);
  await f.get('connect').emit('click');assert.equal(f.get('hide-people').disabled,true);await f.calibrate();
  await f.get('add-scooter').emit('click');assert.equal(f.get('hide-people').disabled,false);
  await f.get('hide-people').emit('click');assert.equal(f.get('hide-people')['aria-pressed'],'true');
  assert.equal(f.get('clean-preview').hidden,false);assert.equal(f.get('tablet-tracking').hidden,false);
  assert.equal(f.get('count-scooter').textContent,'1');assert.equal(f.get('analyze').textContent,'Iniciar análisis');
  await f.doc.emit('keydown',{key:'h',preventDefault(){}});assert.equal(f.get('clean-preview').hidden,true);
  assert.equal(f.get('tablet-tracking').hidden,true);assert.equal(f.get('count-scooter').textContent,'1');
});
test('H live output survives capture expiry but pause and disconnect clear its labels/background',async t=>{
  t.mock.timers.enable({apis:['setTimeout']});const f=await fixture();await f.get('connect').emit('click');await f.calibrate();
  await f.get('hide-people').emit('click');await f.get('analyze').emit('click');
  f.detections[0].resolve([{class:'person',score:.95,bbox:[50,20,50,120]}]);await new Promise(r=>setImmediate(r));
  assert.equal(f.get('tablet-tracking').children.length,1);assert.equal(f.get('clean-preview').hidden,false);
  const original=f.get('tablet-canvas').lastDrawSource;
  assert.ok(original);assert.notEqual(original,f.get('clean-preview'));
  assert.equal(original.lastImageData,undefined);assert.ok(original.lastDrawSource);
  assert.ok(f.get('clean-preview').lastImageData);
  await f.get('reset-counts').emit('click');assert.equal(f.get('tablet-tracking').children.length,1);
  await f.get('analyze').emit('click');assert.equal(f.get('tablet-tracking').children.length,0);
  assert.match(f.get('clean-status').textContent,/esperando vídeo/);assert.equal(f.get('capture-canvas').hidden,true);
  await f.get('stop').emit('click');assert.equal(f.get('tablet').hidden,true);assert.equal(f.get('hide-people').disabled,true);
});
test('H output expires independently when the next inference has not returned',async t=>{
  t.mock.timers.enable({apis:['setTimeout']});const f=await fixture();await f.get('connect').emit('click');await f.calibrate();
  await f.get('hide-people').emit('click');await f.get('analyze').emit('click');f.finishDetection();await new Promise(r=>setImmediate(r));
  t.mock.timers.tick(1501);assert.match(f.get('clean-status').textContent,/sin fotograma reciente/);
  assert.equal(f.get('clean-preview').hidden,false);assert.equal(f.get('tablet-tracking').children.length,0);
});
test('paired clean camera carries colored trajectory labels while original and iPad keep the original frame',async t=>{
  t.mock.timers.enable({apis:['setTimeout','setInterval','Date'],now:10000});
  let now=10000;t.mock.method(performance,'now',()=>now);
  const f=await fixture({twin:true});
  await f.win.emit('message',{source:f.twinPeer,origin:'https://www.xpaceos.com',data:{source:'xpace-xtore-twin',screen:'xtore-virtual-zapatillas',session:'00000000-0000-0000-0000-000000000001',event:'ready'}});
  await f.get('connect').emit('click');await f.calibrate();await f.get('hide-people').emit('click');await f.get('analyze').emit('click');
  now+=250;t.mock.timers.tick(250); // Permit the analyzed pair after the initial unannotated preview.
  f.detections[0].resolve([{class:'person',score:.95,bbox:[50,20,50,120]},{class:'person',score:.96,bbox:[300,30,50,120]}]);
  await new Promise(r=>setImmediate(r));
  const paired=f.twinSent.filter(d=>d.event==='camera'&&d.modified===true).at(-1);assert.ok(paired);
  const clean=paired.bitmap.source,original=paired.originalBitmap.source;
  assert.notEqual(clean,f.get('clean-preview'));assert.equal(clean.lastDrawSource,f.get('clean-preview'));
  assert.deepEqual(clean.labels.map(label=>label.text),['Persona · ID 1','Persona · ID 2']);
  assert.deepEqual(clean.strokes.map(stroke=>stroke.color),[trackColor(1),trackColor(2)]);
  assert.notEqual(clean.strokes[0].color,clean.strokes[1].color);
  assert.equal(original,f.get('tablet-canvas').lastDrawSource);assert.equal(original.lastImageData,undefined);
  assert.equal(original.labels,undefined);assert.equal(original.strokes,undefined);
  assert.equal(f.get('clean-preview').labels,undefined); // Its existing DOM overlay remains separate.
  const packets=f.twinSent.filter(d=>d.event==='camera').length;
  now+=1501;t.mock.timers.tick(1501);await new Promise(r=>setImmediate(r));
  assert.equal(clean.width,1);assert.equal(clean.height,1);assert.equal(f.get('tablet-tracking').children.length,0);
  assert.equal(f.twinSent.filter(d=>d.event==='camera').length,packets);assert.ok(f.twinSent.some(d=>d.event==='camera-off'));
});

test('last marked camera iPad and DS restore on a new visit only after sharing, never start analysis',async()=>{
  const data=new Map(),storage={getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)};
  const a=await fixture({storage});await a.get('connect').emit('click');await a.get('edit-coordinates').emit('click');
  for(const [i,value] of [50,25,75,25,75,85,50,85].entries())a.get(`coord-${12+i}`).value=String(value);
  await a.get('apply-coordinates').emit('click');assert.match(a.get('preset-status').textContent,/guardado automáticamente/);
  await a.get('stop').emit('click');
  const b=await fixture({storage,sourceWidth:1920,sourceHeight:1080});
  assert.equal(b.get('analyze').disabled,false);assert.equal(b.get('scene').srcObject,undefined);
  await b.get('connect').emit('click');
  assert.equal(b.get('analyze').disabled,false);assert.equal(b.get('connection').textContent,'Pestaña conectada');
  assert.equal(b.detections.length,0);
  assert.match(b.get('calibration-status').textContent,/Preset cargado.*cartelería: marcada/);
  assert.equal(b.get('tablet').hidden,false);assert.match(b.get('signage').style.transform,/matrix3d/);
  await b.get('stop').emit('click');
});
test('wrong format preserves the saved preset without applying it or changing the counters',async()=>{
  const data=new Map(),storage={getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)};
  const a=await fixture({storage});await a.get('connect').emit('click');await a.calibrate();await a.get('stop').emit('click');
  const before=[...data.values()][0];const b=await fixture({storage,sourceWidth:1440});await b.get('connect').emit('click');
  assert.equal(b.get('analyze').disabled,true);assert.equal(b.get('tablet').hidden,true);
  assert.match(b.get('preset-status').textContent,/formato.*distinto/);assert.equal([...data.values()][0],before);
  await b.get('stop').emit('click');
});
test('forget preset leaves current framing and counts alone but next connection needs new marks',async()=>{
  const data=new Map(),storage={getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)};
  const f=await fixture({storage});await f.get('connect').emit('click');await f.calibrate();await f.get('add-scooter').emit('click');
  await f.get('forget-preset').emit('click');assert.equal(f.get('analyze').disabled,false);assert.equal(f.get('count-scooter').textContent,'1');assert.equal(data.size,0);
  await f.get('stop').emit('click');await f.get('connect').emit('click');assert.equal(f.get('analyze').disabled,true);await f.get('stop').emit('click');
});
test('cancelled coordinates cannot apply after format change or disconnect',async()=>{
  const data=new Map(),storage={getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)};
  const f=await fixture({storage});await f.get('connect').emit('click');await f.calibrate();
  const saved=[...data.values()][0];
  await f.get('edit-coordinates').emit('click');f.get('scene').videoWidth=1440;await f.get('scene').emit('resize');
  await f.get('apply-coordinates').emit('click');assert.equal(f.get('analyze').disabled,true);assert.equal([...data.values()][0],saved);
  await f.get('edit-coordinates').emit('click');await f.get('stop').emit('click');await f.get('apply-coordinates').emit('click');
  assert.equal(f.get('analyze').disabled,false);assert.equal([...data.values()][0],saved);
  await f.get('scene').emit('resize');assert.equal(f.get('tablet').hidden,true);assert.equal(f.get('scene').srcObject,null);
});
test('incremental aspect drift is compared to the calibrated source, not the last resize',async()=>{
  const f=await fixture();await f.get('connect').emit('click');await f.calibrate();
  for(let w=1285;w<=1440;w+=5){f.get('scene').videoWidth=w;await f.get('scene').emit('resize');}
  assert.equal(f.get('analyze').disabled,true);assert.equal(f.get('tablet').hidden,true);await f.get('stop').emit('click');
});
test('delayed metadata restores once and proportional resize waits for a fresh frame',async t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  const data=new Map(),storage={getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)};
  const a=await fixture({storage});await a.get('connect').emit('click');await a.calibrate();await a.get('stop').emit('click');
  const f=await fixture({storage,sourceWidth:0,sourceHeight:0});await f.get('connect').emit('click');
  assert.equal(f.get('analyze').disabled,true);f.get('scene').videoWidth=1280;f.get('scene').videoHeight=720;await f.get('scene').emit('resize');
  assert.equal(f.get('analyze').disabled,false);
  await f.get('set-roi').emit('click');await f.get('scene').emit('resize');assert.equal(f.get('analyze').disabled,true);
  await f.calibrate();await f.get('analyze').emit('click');
  f.get('scene').videoWidth=1920;f.get('scene').videoHeight=1080;await f.get('scene').emit('resize');f.finishDetection();await new Promise(resolve=>setImmediate(resolve));
  assert.equal(f.get('connection').textContent,'Pestaña conectada');assert.equal(f.get('analyze').textContent,'Pausar análisis');
  assert.match(f.get('analysis-health').textContent,/reanudación automática/);
  assert.equal(f.get('tablet').hidden,false);assert.equal(f.get('count-person').textContent,'0');await f.get('stop').emit('click');
});
test('storage quota failure preserves the previous preset and leaves forget available',async()=>{
  let full=false;const data=new Map(),storage={getItem:k=>data.get(k)??null,setItem:(k,v)=>{if(full)throw new Error('QuotaExceededError');data.set(k,v);},removeItem:k=>data.delete(k)};
  const f=await fixture({storage});await f.get('connect').emit('click');await f.calibrate();const saved=[...data.values()][0];full=true;
  await f.get('edit-coordinates').emit('click');f.get('coord-0').value='65';await f.get('apply-coordinates').emit('click');
  assert.equal([...data.values()][0],saved);assert.match(f.get('preset-status').textContent,/No se pudo guardar/);assert.equal(f.get('forget-preset').disabled,false);
  await f.get('forget-preset').emit('click');assert.equal(data.size,0);await f.get('stop').emit('click');
});
test('music has one player before sharing, through capture calibration and after disconnect',async()=>{
  const f=await fixture(),frame=f.get('signage').children[0];
  assert.ok(frame);assert.equal(f.get('signage').hidden,false);
  assert.equal(f.get('scene').srcObject,undefined);assert.equal(f.get('analyze').disabled,false);
  assert.match(frame.src,/xtoreMusic=1/);assert.match(frame.src,/muted=1/);
  await f.get('connect').emit('click');await f.calibrate();
  assert.equal(f.get('signage').children[0],frame);
  await f.get('stop').emit('click');
  assert.equal(f.get('signage').children[0],frame);assert.equal(frame.removed,undefined);
  assert.equal(f.get('scene').srcObject,null);assert.equal(f.track.stopped,true);
  assert.equal(f.get('signage').hidden,false);assert.match(f.get('signage-mode').textContent,/analizador inactivo/);
});
test('a monitor/window selection is stopped, not analyzed',async()=>{
  const f=await fixture({surface:'window'});await f.get('connect').emit('click');
  assert.equal(f.track.stopped,true);assert.equal(f.get('stop').disabled,true);
  assert.match(f.get('status').textContent,/no una ventana/);
});
test('analysis requires camera calibration and stopping clears the source',async()=>{
  const f=await fixture();await f.get('connect').emit('click');
  assert.equal(f.get('analyze').disabled,true);
  await f.calibrate();assert.equal(f.get('analyze').disabled,false);
  await f.get('stop').emit('click');
  assert.equal(f.track.stopped,true);assert.equal(f.get('scene').srcObject,null);
  assert.equal(f.get('tablet').hidden,true);assert.equal(f.get('capture-canvas').hidden,true);
});
test('late model load after disconnect never resumes analysis',async()=>{
  const f=await fixture({slowLoad:true});await f.get('connect').emit('click');await f.calibrate();
  const starting=f.get('analyze').emit('click');
  await flush();await f.get('stop').emit('click');f.finishLoad();await starting;
  assert.equal(f.get('connection').textContent,'Cámara sin conectar');assert.equal(f.get('scene').srcObject,null);
  assert.equal(f.get('connect').disabled,false);
});
test('hidden view keeps analyzing and counts the in-flight inference (background analysis, 14-12-2026)',async()=>{
  const f=await fixture();await f.get('connect').emit('click');await f.calibrate();await f.get('analyze').emit('click');
  assert.equal(f.get('connection').textContent,'Analizando');
  f.doc.hidden=true;await f.doc.emit('visibilitychange');f.finishDetection();await Promise.resolve();
  assert.equal(f.get('connection').textContent,'Analizando');
  await f.get('stop').emit('click');
});
test('hidden tab keeps analysing on fresh frames; manual pause stays off across hide and show (background analysis, 14-12-2026)',async t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  const f=await fixture();await f.get('connect').emit('click');await f.calibrate();await f.get('analyze').emit('click');
  f.doc.hidden=true;await f.doc.emit('visibilitychange');f.finishDetection();await new Promise(resolve=>setImmediate(resolve));
  f.get('scene').currentTime++;t.mock.timers.tick(1000);await new Promise(resolve=>setImmediate(resolve));assert.equal(f.detections.length,2);
  f.doc.hidden=false;await f.doc.emit('visibilitychange');t.mock.timers.tick(500);await new Promise(resolve=>setImmediate(resolve));
  assert.equal(f.get('connection').textContent,'Analizando');assert.equal(f.get('count-person').textContent,'0');
  await f.get('analyze').emit('click');f.finishDetection();await new Promise(resolve=>setImmediate(resolve));
  f.doc.hidden=true;await f.doc.emit('visibilitychange');f.doc.hidden=false;await f.doc.emit('visibilitychange');f.get('scene').currentTime++;t.mock.timers.tick(2000);
  assert.equal(f.detections.length,2);assert.equal(f.get('analyze').textContent,'Iniciar análisis');
});
test('temporary track mute recovers after unmute and fresh video; manual pause cancels recovery',async t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  const f=await fixture();await f.get('connect').emit('click');await f.calibrate();await f.get('analyze').emit('click');
  await f.track.emit('mute');f.finishDetection();await new Promise(resolve=>setImmediate(resolve));
  assert.equal(f.get('test-person').disabled,true);
  f.get('scene').currentTime++;t.mock.timers.tick(1000);await new Promise(resolve=>setImmediate(resolve));assert.equal(f.detections.length,1);
  await f.track.emit('unmute');t.mock.timers.tick(500);await new Promise(resolve=>setImmediate(resolve));assert.equal(f.detections.length,2);
  await f.track.emit('mute');f.finishDetection();await new Promise(resolve=>setImmediate(resolve));
  assert.equal(f.get('analyze').disabled,false);await f.get('analyze').emit('click');
  await f.track.emit('unmute');f.get('scene').currentTime++;t.mock.timers.tick(1000);await new Promise(resolve=>setImmediate(resolve));
  assert.equal(f.detections.length,2);assert.equal(f.get('analyze').textContent,'Iniciar análisis');
});
test('manual music tests are cleared before detector loading and stay blocked through automatic recovery',async t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  const f=await fixture({slowLoad:true});
  const frame=f.get('signage').children.find(node=>node.tagName==='iframe');
  const ack=()=>f.win.emit('message',{source:frame.contentWindow,origin:'null',data:{source:'admira-tv-canal',requestId:frame.sent.at(-1).data.requestId,ok:true}});
  await ack();await f.get('connect').emit('click');await f.calibrate();
  await f.get('test-person').emit('click');await ack();
  assert.equal(frame.sent.at(-1).data.command,'admiratv audiencia persona');
  assert.equal(f.get('event-counter').textContent,'0 pasos');assert.equal(f.get('capture-canvas').hidden,true);
  const starting=f.get('analyze').emit('click');await flush();
  assert.equal(f.detections.length,0);assert.equal(f.get('test-person').disabled,true);
  assert.equal(frame.sent.at(-1).data.command,'admiratv audiencia u');await ack();
  const loadingCommands=frame.sent.length;await f.get('test-car').emit('click');assert.equal(frame.sent.length,loadingCommands);
  f.finishLoad();await starting;assert.equal(f.detections.length,1);assert.equal(frame.sent.length,loadingCommands);
  await f.track.emit('mute');await ack();
  assert.equal(f.get('analyze').textContent,'Pausar análisis');assert.match(f.get('analysis-health').textContent,/reanudación automática/);
  const suspendedCommands=frame.sent.length;
  for(const kind of ['person','car','motorcycle','bicycle','none']){
    assert.equal(f.get(`test-${kind}`).disabled,true);await f.get(`test-${kind}`).emit('click');
  }
  assert.equal(frame.sent.length,suspendedCommands);
  f.finishDetection();await new Promise(resolve=>setImmediate(resolve));
  await f.track.emit('unmute');f.get('scene').currentTime++;t.mock.timers.tick(500);await new Promise(resolve=>setImmediate(resolve));
  assert.equal(f.get('connection').textContent,'Analizando');assert.equal(f.detections.length,2);
  assert.equal(frame.sent.length,suspendedCommands);assert.equal(frame.sent.at(-1).data.command,'admiratv audiencia u');
  assert.equal(f.get('event-counter').textContent,'0 pasos');assert.equal(f.get('capture-canvas').hidden,true);
  await f.get('analyze').emit('click');await ack();f.finishDetection();await new Promise(resolve=>setImmediate(resolve));
  assert.equal(f.get('test-person').disabled,false);await f.get('test-car').emit('click');await ack();
  assert.equal(frame.sent.at(-1).data.command,'admiratv audiencia coche');assert.equal(f.get('event-counter').textContent,'0 pasos');
});
test('missing frames waits without counting frozen images, then recovers from the same source',async t=>{
  t.mock.timers.enable({apis:['setTimeout']});let now=0;t.mock.method(performance,'now',()=>now);
  const f=await fixture();await f.get('connect').emit('click');await f.calibrate();await f.get('analyze').emit('click');
  f.finishDetection();await new Promise(resolve=>setImmediate(resolve));now=3100;t.mock.timers.tick(3100);
  assert.match(f.get('analysis-health').textContent,/reanudación automática/);assert.equal(f.detections.length,1);
  now+=5000;t.mock.timers.tick(5000);assert.equal(f.detections.length,1);assert.equal(f.get('count-person').textContent,'0');
  f.get('scene').currentTime++;now+=500;t.mock.timers.tick(500);await new Promise(resolve=>setImmediate(resolve));
  assert.equal(f.get('connection').textContent,'Analizando');assert.equal(f.detections.length,2);f.finishDetection();
});
test('live presence renews a single count beyond snapshot expiry; a stalled inference expires independently',async t=>{
  t.mock.timers.enable({apis:['setTimeout']});let now=10000;t.mock.method(performance,'now',()=>now);t.mock.method(Date,'now',()=>now);
  const f=await fixture();const frame=f.get('signage').children[0];
  const ack=()=>f.win.emit('message',{source:frame.contentWindow,origin:'null',data:{source:'admira-tv-canal',requestId:frame.sent.at(-1).data.requestId,ok:true}});
  const flush=()=>new Promise(resolve=>setImmediate(resolve));
  await ack();await f.get('connect').emit('click');await f.calibrate();await f.get('analyze').emit('click');
  for(let i=0;i<72;i++){
    if(i){f.get('scene').currentTime++;now+=125;t.mock.timers.tick(125);await flush();}
    f.detections.at(-1).resolve([{class:'person',score:.99,bbox:[i?20:10,10,50,90]}]);await flush();await ack();
  }
  assert.equal(f.get('count-person').textContent,'1');assert.equal(f.get('capture-canvas').hidden,true);
  assert.equal(frame.sent.at(-1).data.command,'admiratv audiencia persona');
  assert.equal(f.get('tracking-overlay').children.length,1);
  const box=f.get('tracking-overlay').children[0];assert.equal(box.children[0].textContent,'Persona · ID 1');
  await f.get('reset-counts').emit('click');assert.equal(f.get('tracking-overlay').children[0],box);
  f.get('scene').currentTime++;now+=125;t.mock.timers.tick(125);await flush(); // leave inference pending
  now+=1500;t.mock.timers.tick(1500);await flush();
  assert.equal(f.get('tracking-overlay').children.length,0);assert.equal(frame.sent.at(-1).data.command,'admiratv audiencia u');await ack();
  f.detections.at(-1).resolve([{class:'person',score:.99,bbox:[30,10,50,90]}]);await flush();
  assert.equal(f.get('tracking-overlay').children.length,0);assert.equal(f.get('count-person').textContent,'0');
  assert.equal(frame.sent.at(-1).data.command,'admiratv audiencia u');
});
test('pause clears live boxes and reconfirms presence on fresh frames without recounting',async t=>{
  t.mock.timers.enable({apis:['setTimeout']});let now=10000;t.mock.method(performance,'now',()=>now);t.mock.method(Date,'now',()=>now);
  const f=await fixture(),flush=()=>new Promise(resolve=>setImmediate(resolve));
  await f.get('connect').emit('click');await f.calibrate();await f.get('analyze').emit('click');
  f.detections.at(-1).resolve([{class:'person',score:.99,bbox:[10,10,50,90]}]);await flush();
  f.get('scene').currentTime++;now+=125;t.mock.timers.tick(125);await flush();
  f.detections.at(-1).resolve([{class:'person',score:.99,bbox:[20,10,50,90]}]);await flush();
  assert.equal(f.get('tracking-overlay').children.length,1);assert.equal(f.get('count-person').textContent,'1');
  await f.get('analyze').emit('click');assert.equal(f.get('tracking-overlay').children.length,0);
  await f.get('analyze').emit('click');f.detections.at(-1).resolve([{class:'person',score:.99,bbox:[20,10,50,90]}]);await flush();
  assert.match(f.get('tracking-overlay').children[0].title,/confirmando/);assert.equal(f.get('count-person').textContent,'1');
  await f.get('set-roi').emit('click');assert.equal(f.get('tracking-overlay').children.length,0);
});
test('recovery waits for an old inference; late detections are discarded and disconnect cancels intent',async t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  const f=await fixture();await f.get('connect').emit('click');await f.calibrate();await f.get('analyze').emit('click');
  await f.track.emit('mute');await f.track.emit('unmute');f.get('scene').currentTime++;t.mock.timers.tick(1000);await new Promise(resolve=>setImmediate(resolve));
  assert.equal(f.detections.length,1);
  f.detections[0].resolve([{class:'person',score:.99,bbox:[10,10,50,90]}]);await new Promise(resolve=>setImmediate(resolve));
  assert.equal(f.get('count-person').textContent,'0');t.mock.timers.tick(500);await new Promise(resolve=>setImmediate(resolve));assert.equal(f.detections.length,2);
  await f.track.emit('mute');await f.get('stop').emit('click');f.finishDetection();await new Promise(resolve=>setImmediate(resolve));
  await f.track.emit('unmute');f.get('scene').currentTime++;t.mock.timers.tick(2000);await new Promise(resolve=>setImmediate(resolve));
  assert.equal(f.detections.length,2);assert.equal(f.get('connection').textContent,'Cámara sin conectar');
});
test('recovery retries a browser-paused source even while hidden when requested, never granting a new capture',async t=>{
  t.mock.timers.enable({apis:['setTimeout']});let now=0;t.mock.method(performance,'now',()=>now);
  const f=await fixture();await f.get('connect').emit('click');await f.calibrate();await f.get('analyze').emit('click');
  const scene=f.get('scene');let plays=0;scene.paused=true;scene.play=async()=>{plays++;scene.paused=false;};
  f.doc.hidden=true;await f.doc.emit('visibilitychange');f.finishDetection();await new Promise(resolve=>setImmediate(resolve));
  now+=1000;t.mock.timers.tick(1000);await new Promise(resolve=>setImmediate(resolve));assert.equal(plays,0);
  // Sin fotogramas nuevos durante más de 3 s se suspende y la recuperación reanuda el vídeo aunque la pestaña siga oculta.
  for(let i=0;i<10&&plays===0;i++){scene.currentTime+=0;now+=500;t.mock.timers.tick(500);await new Promise(resolve=>setImmediate(resolve));}
  assert.equal(plays,1);
  f.doc.hidden=false;await f.doc.emit('visibilitychange');scene.currentTime++;now+=500;t.mock.timers.tick(500);await new Promise(resolve=>setImmediate(resolve));
  assert.ok(f.detections.length>=1);
  scene.currentTime++;now+=500;t.mock.timers.tick(500);await new Promise(resolve=>setImmediate(resolve));assert.equal(f.detections.length,2);
  await f.track.emit('mute');f.finishDetection();await new Promise(resolve=>setImmediate(resolve));await f.get('analyze').emit('click');
  scene.paused=true;await f.track.emit('unmute');now+=3000;t.mock.timers.tick(3000);await new Promise(resolve=>setImmediate(resolve));assert.equal(plays,1);
  assert.equal(f.get('analyze').textContent,'Iniciar análisis');assert.equal(f.track.stopped,false);
});
test('format changes and calibration cancel automatic recovery while a proportional resize recovers',async t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  const f=await fixture();await f.get('connect').emit('click');await f.calibrate();await f.get('analyze').emit('click');
  f.get('scene').videoWidth=1920;f.get('scene').videoHeight=1080;await f.get('scene').emit('resize');f.finishDetection();await new Promise(resolve=>setImmediate(resolve));
  f.get('scene').currentTime++;t.mock.timers.tick(500);await new Promise(resolve=>setImmediate(resolve));assert.equal(f.detections.length,2);
  f.get('scene').videoWidth=2100;await f.get('scene').emit('resize');f.finishDetection();await new Promise(resolve=>setImmediate(resolve));
  f.get('scene').currentTime++;t.mock.timers.tick(2000);await new Promise(resolve=>setImmediate(resolve));assert.equal(f.detections.length,2);assert.equal(f.get('analyze').disabled,true);
  await f.calibrate();await f.get('analyze').emit('click');await f.track.emit('mute');f.finishDetection();await new Promise(resolve=>setImmediate(resolve));
  await f.get('edit-coordinates').emit('click');await f.get('apply-coordinates').emit('click');await f.track.emit('unmute');f.get('scene').currentTime++;t.mock.timers.tick(1000);
  assert.equal(f.detections.length,3);assert.equal(f.get('analyze').textContent,'Iniciar análisis');
});
test('changing source resolution invalidates calibration',async()=>{
  const f=await fixture();await f.get('connect').emit('click');await f.calibrate();
  f.get('scene').videoWidth=1440;await f.get('scene').emit('resize');
  assert.equal(f.get('analyze').disabled,true);assert.equal(f.get('tablet').hidden,true);
  await f.get('stop').emit('click');
});
test('calibrated signage projects the existing music player without starting analysis or restarting music',async()=>{
  const f=await fixture();await f.get('connect').emit('click');
  await f.get('edit-coordinates').emit('click');
  const quad=[50,25,75,25,75,85,50,85];
  for(const [i,value] of quad.entries())f.get(`coord-${12+i}`).value=String(value);
  await f.get('apply-coordinates').emit('click');
  assert.equal(f.get('signage').hidden,false);assert.equal(f.get('start-signage').disabled,true);
  assert.equal(f.get('signage').children.length,1);assert.match(f.get('calibration-status').textContent,/cartelería: marcada/);
  assert.equal(f.get('connection').textContent,'Pestaña conectada');
  const first=f.get('signage').children[0];await f.get('edit-coordinates').emit('click');
  assert.equal(first.removed,undefined);assert.equal(f.get('signage').hidden,true);assert.equal(f.get('analyze').disabled,true);
  await f.get('stage').emit('click');await f.get('apply-coordinates').emit('click');assert.equal(f.get('signage').children.length,1);
  f.get('scene').videoWidth=1440;await f.get('scene').emit('resize');
  assert.equal(f.get('signage').hidden,false);assert.equal(f.get('start-signage').disabled,true);assert.equal(f.get('signage').children[0],first);
  await f.get('stop').emit('click');
});
test('partial signage coordinates cannot be accepted silently',async()=>{
  const f=await fixture();await f.get('connect').emit('click');await f.get('edit-coordinates').emit('click');
  f.get('coord-12').value='50';await f.get('apply-coordinates').emit('click');
  assert.match(f.get('status').textContent,/Completa las ocho/);assert.equal(f.get('start-signage').disabled,true);
  await f.get('stop').emit('click');
});
test('automatic signage is removed on hide; late loads are ignored',async t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  const f=await fixture();await f.get('connect').emit('click');await f.get('edit-coordinates').emit('click');
  for(const [i,value] of [50,25,75,25,75,85,50,85].entries())f.get(`coord-${12+i}`).value=String(value);
  await f.get('apply-coordinates').emit('click');await f.get('start-signage').emit('click');
  const iframe=f.get('signage').children[0];assert.ok(iframe.src.includes('xtore-virtual-'));assert.equal(iframe.sandbox,'allow-scripts');
  const sent=iframe.sent;await iframe.emit('load');
  await f.win.emit('message',{source:iframe.contentWindow,origin:'null',data:{source:'admira-tv-canal',requestId:sent[0].data.requestId,ok:true}});
  assert.equal(f.get('signage-status').textContent,'Canal conectado · esperando emisión');
  assert.match(f.get('signage-command').textContent,/Bucle general · orden aceptada/);
  await f.get('analyze').emit('click');assert.equal(iframe.removed,undefined);
  f.doc.hidden=true;await f.doc.emit('visibilitychange');assert.equal(iframe.removed,true);assert.equal(f.get('signage').children.length,0);
  const afterHide=sent.length;await iframe.emit('load');assert.equal(sent.length,afterHide);await f.get('stop').emit('click');f.finishDetection();
});
test('signage with a healthy ACK keeps retrying slow media without resetting the capture',async t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  const f=await fixture();await f.get('connect').emit('click');await f.get('edit-coordinates').emit('click');
  for(const [i,value] of [50,25,75,25,75,85,50,85].entries())f.get(`coord-${12+i}`).value=String(value);
  await f.get('apply-coordinates').emit('click');await f.get('start-signage').emit('click');
  const iframe=f.get('signage').children[0];await f.win.emit('message',{source:iframe.contentWindow,origin:'null',data:{source:'admira-tv-canal',requestId:iframe.sent[0].data.requestId,ok:true}});
  t.mock.timers.tick(30001);assert.notEqual(iframe.removed,true);assert.match(f.get('signage-status').textContent,/Carga demorada/);
  assert.equal(f.get('signage-idle').hidden,true);
  await f.get('confidence').emit('input');assert.equal(f.get('signage').children.length,1);await f.get('stop').emit('click');
});
test('pause keeps the normal loop, manual stop stays off, returning to a visible tab never starts inference',async t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  const f=await fixture();await f.get('connect').emit('click');await f.get('edit-coordinates').emit('click');
  for(const [i,value] of [50,25,75,25,75,85,50,85].entries())f.get(`coord-${12+i}`).value=String(value);
  await f.get('apply-coordinates').emit('click');const iframe=f.get('signage').children[0];
  await f.win.emit('message',{source:iframe.contentWindow,origin:'null',data:{source:'admira-tv-canal',requestId:iframe.sent[0].data.requestId,ok:true}});
  await f.get('analyze').emit('click');await f.get('analyze').emit('click');
  assert.equal(iframe.removed,undefined);assert.equal(iframe.sent.at(-1).data.command,'admiratv audiencia u');f.finishDetection();
  f.doc.hidden=true;await f.doc.emit('visibilitychange');assert.equal(iframe.removed,true);
  f.doc.hidden=false;await f.doc.emit('visibilitychange');assert.equal(f.get('signage').children.length,1);assert.equal(f.get('connection').textContent,'Pestaña conectada');
  await f.get('stop-signage').emit('click');await f.get('confidence').emit('input');
  assert.equal(f.get('signage-idle-label').textContent,'Player apagado');
  assert.equal(f.get('signage').children.length,0);
  f.doc.hidden=true;await f.doc.emit('visibilitychange');f.doc.hidden=false;await f.doc.emit('visibilitychange');
  assert.equal(f.get('signage').children.length,0);await f.get('start-signage').emit('click');assert.equal(f.get('signage').children.length,1);
  await f.get('stop').emit('click');
});
test('an obsolete inference error cannot stop a newly resumed analysis',async()=>{
  const f=await fixture();await f.get('connect').emit('click');await f.calibrate();
  await f.get('analyze').emit('click');
  const oldInference=f.detections[0];
  await f.get('analyze').emit('click');
  await f.get('analyze').emit('click');
  assert.equal(f.detections.length,2);
  oldInference.reject(new Error('Late failure from the previous generation'));
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(f.get('connection').textContent,'Analizando');
  await f.get('stop').emit('click');f.finishDetection();
});
test('category totals survive expiry, pause and disconnect, then reset on a new connection',async t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  const f=await fixture();
  assert.equal(f.get('count-person').textContent,'0');
  await f.get('connect').emit('click');await f.calibrate();await f.get('analyze').emit('click');
  const predictions=x=>['person','car','motorcycle','bicycle'].map(category=>({class:category,score:.9,bbox:[x,10,30,60]}));
  f.detections[0].resolve(predictions(10));await new Promise(resolve=>setImmediate(resolve));
  assert.equal(f.get('event-counter').textContent,'0 pasos');
  f.get('scene').currentTime++;t.mock.timers.tick(200);
  f.detections[1].resolve(predictions(20));await new Promise(resolve=>setImmediate(resolve));
  for(const category of ['person','car','motorcycle','bicycle'])assert.equal(f.get(`count-${category}`).textContent,'1');
  assert.equal(f.get('event-counter').textContent,'4 pasos');
  assert.equal(f.get('capture-canvas').hidden,false);
  f.get('scene').currentTime++;t.mock.timers.tick(200);
  f.detections[2].resolve(predictions(25));await new Promise(resolve=>setImmediate(resolve));
  assert.equal(f.get('event-counter').textContent,'4 pasos');
  t.mock.timers.tick(6000);
  assert.equal(f.get('capture-canvas').hidden,true);
  assert.equal(f.get('count-person').textContent,'1');
  assert.equal(f.get('event-counter').textContent,'4 pasos');
  await f.get('analyze').emit('click');
  assert.equal(f.get('connection').textContent,'Pestaña conectada');
  assert.equal(f.get('event-counter').textContent,'4 pasos');
  await f.get('stop').emit('click');
  assert.equal(f.get('event-counter').textContent,'4 pasos');
  await f.get('connect').emit('click');
  assert.equal(f.get('event-counter').textContent,'0 pasos');
  for(const category of ['person','car','motorcycle','bicycle'])assert.equal(f.get(`count-${category}`).textContent,'0');
  await f.get('stop').emit('click');
});
test('pause, confidence edits and Reset do not recount the person still in view',async t=>{
  t.mock.timers.enable({apis:['setTimeout']});let now=0;t.mock.method(performance,'now',()=>now);
  const f=await fixture();await f.get('connect').emit('click');await f.calibrate();await f.get('analyze').emit('click');
  const detect=async x=>{f.detections.at(-1).resolve([{class:'person',score:.9,bbox:[x,10,30,60]}]);await new Promise(resolve=>setImmediate(resolve));};
  await detect(10);now+=200;f.get('scene').currentTime++;t.mock.timers.tick(200);await detect(20);
  assert.equal(f.get('count-person').textContent,'1');
  await f.get('analyze').emit('click');now+=2200;
  await f.get('analyze').emit('click');await detect(25);
  assert.equal(f.get('count-person').textContent,'1');
  f.get('confidence').value='70';await f.get('confidence').emit('input');
  f.get('bicycle-confidence').value='45';await f.get('bicycle-confidence').emit('input');
  await f.get('reset-counts').emit('click');assert.equal(f.get('event-counter').textContent,'0 pasos');
  assert.equal(f.get('capture-canvas').hidden,true);
  now+=200;f.get('scene').currentTime++;t.mock.timers.tick(200);await detect(30);
  assert.equal(f.get('count-person').textContent,'0');
  assert.match(f.get('history-status').textContent,/1 sin confirmar/);
  await f.get('stop').emit('click');
});
test('manual scooters require a connected source and never fabricate a capture or player command',async()=>{
  const f=await fixture();await f.get('add-scooter').emit('click');assert.equal(f.get('count-scooter').textContent,'0');
  const wasHidden=f.get('capture-canvas').hidden,player=f.get('signage').children[0],commands=player.sent.length;
  await f.get('connect').emit('click');await f.get('add-scooter').emit('click');
  assert.equal(f.get('count-scooter').textContent,'1');assert.equal(f.get('event-counter').textContent,'1 paso');
  assert.equal(f.get('capture-canvas').hidden,wasHidden);assert.match(f.get('status').textContent,/manualmente/);
  assert.equal(f.get('signage').children[0],player);assert.equal(player.sent.length,commands);await f.get('stop').emit('click');
});
const personMask={width:2,height:2,legend:{person:[128,0,0]},segmentationMap:new Uint8ClampedArray([128,0,0,255,128,0,0,255,128,0,0,255,128,0,0,255])};
async function confirmPerson(f,t){
  const p=x=>[{class:'person',score:.9,bbox:[x,10,30,60]}];
  f.detections[0].resolve(p(10));await new Promise(resolve=>setImmediate(resolve));
  f.get('scene').currentTime++;t.mock.timers.tick(200);
  f.detections[1].resolve(p(20));await new Promise(resolve=>setImmediate(resolve));
}
test('rendered cutouts are wiped on pause without changing category counts',async t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  const f=await fixture({segment:async()=>personMask});
  await f.get('prepare-cutouts').emit('click');
  await f.get('connect').emit('click');await f.calibrate();await f.get('analyze').emit('click');
  await confirmPerson(f,t);
  const canvases=f.get('cutouts').querySelectorAll('canvas');
  assert.equal(canvases.length,1);assert.equal(f.get('count-person').textContent,'1');
  assert.match(f.get('cutout-status').textContent,/recortes locales, no anonimizados/);
  await f.get('analyze').emit('click');
  assert.equal(f.get('cutouts').children.length,0);assert.equal(canvases[0].width,1);
  assert.equal(f.get('count-person').textContent,'1');await f.get('stop').emit('click');
});
test('a late mask cannot restore cutouts after disconnect',async t=>{
  t.mock.timers.enable({apis:['setTimeout']});let finish;
  const f=await fixture({segment:input=>input.width===16?Promise.resolve(personMask):new Promise(resolve=>{finish=resolve;})});
  await f.get('prepare-cutouts').emit('click');
  await f.get('connect').emit('click');await f.calibrate();await f.get('analyze').emit('click');
  await confirmPerson(f,t);await f.get('stop').emit('click');finish(personMask);
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(f.get('cutouts').children.length,0);assert.equal(f.get('connection').textContent,'Cámara sin conectar');
  assert.equal(f.get('count-person').textContent,'1');
});
test('a new passage during segmentation queues the latest capture without cancelling both',async t=>{
  t.mock.timers.enable({apis:['setTimeout']});const jobs=[];
  const f=await fixture({segment:input=>input.width===16?Promise.resolve(personMask):new Promise(resolve=>{jobs.push(resolve);})});
  await f.get('prepare-cutouts').emit('click');
  await f.get('connect').emit('click');await f.calibrate();await f.get('analyze').emit('click');
  await confirmPerson(f,t);assert.equal(jobs.length,1);
  for(const category of ['car','bicycle'])for(const x of [10,20]){
    f.get('scene').currentTime++;t.mock.timers.tick(200);
    f.detections.at(-1).resolve([{class:category,score:.9,bbox:[x,10,30,60]}]);
    await new Promise(resolve=>setImmediate(resolve));
  }
  assert.equal(jobs.length,1);assert.equal(f.get('event-counter').textContent,'3 pasos');
  jobs[0](personMask);await new Promise(resolve=>setImmediate(resolve));
  assert.equal(f.get('cutouts').querySelectorAll('canvas').length,1);
  assert.equal(f.get('cutouts').querySelectorAll('figcaption')[0].textContent,'Persona');
  assert.equal(jobs.length,2);
  jobs[1]({...personMask,legend:{bicycle:[128,0,0]}});await new Promise(resolve=>setImmediate(resolve));
  assert.equal(f.get('cutouts').querySelectorAll('figcaption')[0].textContent,'Bici');
  assert.equal(f.get('event-counter').textContent,'3 pasos');
  await f.get('stop').emit('click');
});
test('a newer passage cannot extend the active cutout source lifetime',async t=>{
  t.mock.timers.enable({apis:['setTimeout']});let now=0;const jobs=[];
  t.mock.method(performance,'now',()=>now);
  const tick=ms=>{now+=ms;t.mock.timers.tick(ms);};
  const f=await fixture({segment:input=>input.width===16?Promise.resolve(personMask):new Promise(resolve=>{jobs.push({input,resolve});})});
  await f.get('prepare-cutouts').emit('click');
  await f.get('connect').emit('click');await f.calibrate();await f.get('analyze').emit('click');
  const detect=async(category,x,delay)=>{
    if(delay){f.get('scene').currentTime++;tick(delay);}
    f.detections.at(-1).resolve([{class:category,score:.9,bbox:[x,10,30,60]}]);
    await new Promise(resolve=>setImmediate(resolve));
  };
  await detect('person',10,0);await detect('person',20,200);
  assert.equal(jobs.length,1);const firstInput=jobs[0].input;
  assert.ok(firstInput.lastImageData.data.some(value=>value!==0));
  await detect('car',10,3800);await detect('car',20,200);
  assert.equal(f.get('event-counter').textContent,'2 pasos');
  tick(2001);
  assert.equal(firstInput.width,1);assert.equal(firstInput.height,1);
  assert.ok(firstInput.lastImageData.data.every(value=>value===0));
  jobs[0].resolve(personMask);await new Promise(resolve=>setImmediate(resolve));
  assert.equal(f.get('cutouts').children.length,0);assert.equal(jobs.length,2);
  assert.ok(jobs[1].input.lastImageData.data.some(value=>value!==0));
  jobs[1].resolve({...personMask,legend:{car:[128,0,0]}});await new Promise(resolve=>setImmediate(resolve));
  assert.equal(f.get('cutouts').querySelectorAll('figcaption')[0].textContent,'Coche');
  assert.equal(f.get('event-counter').textContent,'2 pasos');
  await f.get('stop').emit('click');
});
test('choosing a cutout retains only a temporary original and pause clears it',async t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  const f=await fixture({segment:async()=>personMask});
  await f.get('prepare-cutouts').emit('click');
  await f.get('connect').emit('click');await f.calibrate();await f.get('analyze').emit('click');
  await confirmPerson(f,t);
  await f.get('cutouts').querySelectorAll('button')[0].emit('click');
  assert.equal(f.get('twin-panel').open,true);assert.equal(f.get('twin-source').hidden,false);
  assert.equal(f.get('twin-generate').disabled,true);
  const selected=f.get('twin-source').lastImageData;
  f.get('twin-consent').checked=true;await f.get('twin-consent').emit('change');
  assert.equal(f.get('twin-generate').disabled,false);
  await f.get('analyze').emit('click');
  assert.equal(f.get('twin-source').hidden,true);assert.equal(f.get('twin-source').width,1);
  assert.ok(selected.data.every(value=>value===0));assert.equal(f.get('twin-generate').disabled,true);
  assert.equal(f.get('count-person').textContent,'1');await f.get('stop').emit('click');
});

test('linked hidden analyzer keeps its player and inference; lost link pauses, reconnection resumes only fresh frames',async t=>{
 t.mock.timers.enable({apis:['setTimeout','setInterval','Date'],now:10000});
 const f=await fixture({twin:true});
 const receive=event=>f.win.emit('message',{source:f.twinPeer,origin:'https://www.xpaceos.com',data:{source:'xpace-xtore-twin',screen:'xtore-virtual-zapatillas',session:'00000000-0000-0000-0000-000000000001',event}});
 await receive('ready');await f.get('connect').emit('click');await f.calibrate();await f.get('analyze').emit('click');
 const player=f.get('signage').children[0];
 f.doc.hidden=true;await f.doc.emit('visibilitychange');
 assert.equal(f.get('connection').textContent,'Analizando');assert.equal(player.removed,undefined);
 f.finishDetection();await new Promise(r=>setImmediate(r));f.get('scene').currentTime++;
 t.mock.timers.tick(500);await new Promise(r=>setImmediate(r));assert.equal(f.detections.length,2);
 t.mock.timers.tick(4001);await new Promise(r=>setImmediate(r));
 assert.equal(player.removed,true);assert.equal(f.get('analyze').textContent,'Pausar análisis');
 f.finishDetection();await new Promise(r=>setImmediate(r));await receive('ready');
 t.mock.timers.tick(500);await new Promise(r=>setImmediate(r));assert.equal(f.detections.length,2);
 f.get('scene').currentTime++;t.mock.timers.tick(500);await new Promise(r=>setImmediate(r));
 assert.equal(f.detections.length,3);assert.equal(f.get('connection').textContent,'Analizando');
 await f.get('analyze').emit('click');f.finishDetection();await new Promise(r=>setImmediate(r));
 await receive('ready');f.get('scene').currentTime++;t.mock.timers.tick(500);
 assert.equal(f.detections.length,3);assert.equal(f.get('analyze').textContent,'Iniciar análisis');
});

test('returning to the original format restores all three surfaces without restarting analysis',async()=>{
  const f=await fixture({storage:savedFraming()});await f.get('connect').emit('click');
  await f.get('edit-coordinates').emit('click');
  for(const [i,value] of [50,25,75,25,75,85,50,85].entries())f.get(`coord-${12+i}`).value=String(value);
  await f.get('apply-coordinates').emit('click');await f.get('analyze').emit('click');
  f.get('scene').videoWidth=1440;await f.get('scene').emit('resize');
  assert.equal(f.get('tablet').hidden,true);assert.equal(f.get('analyze').disabled,true);
  f.get('scene').videoWidth=1280;await f.get('scene').emit('resize');
  assert.equal(f.get('tablet').hidden,false);assert.equal(f.get('analyze').disabled,false);
  assert.match(f.get('calibration-status').textContent,/cartelería: marcada/);
  assert.equal(f.get('analyze').textContent,'Iniciar análisis');assert.equal(f.detections.length,1);
});
test('recovering a saved framing cancels an unfinished mark but does not request capture or start analysis',async()=>{
  const f=await fixture({storage:savedFraming()});assert.equal(f.get('restore-preset').disabled,true);
  await f.get('connect').emit('click');await f.get('set-tablet').emit('click');
  assert.equal(f.get('analyze').disabled,true);assert.equal(f.get('restore-preset').disabled,false);
  await f.get('restore-preset').emit('click');
  assert.equal(f.get('analyze').disabled,false);assert.equal(f.get('tablet').hidden,false);
  assert.equal(f.captures.length,1);assert.equal(f.detections.length,0);
  await f.get('stage').emit('click',{clientX:10,clientY:10});
  assert.equal(f.get('tablet').hidden,false);assert.match(f.get('status').textContent,/Encuadre recuperado/);
});
test('recovery rejects another format and forgetting removes the archive as well',async()=>{
  const storage=savedFraming(),f=await fixture({storage,sourceWidth:1440});
  await f.get('connect').emit('click');assert.equal(f.get('restore-preset').disabled,true);
  await f.get('restore-preset').emit('click');assert.equal(f.get('tablet').hidden,true);
  await f.get('forget-preset').emit('click');assert.equal(storage.getItem(PRESET_KEY),null);
  f.get('scene').videoWidth=1280;await f.get('scene').emit('resize');assert.equal(f.get('tablet').hidden,true);
});

test('marking only the camera enables analysis and keeps the default player, with optional surfaces absent',async()=>{
  const f=await fixture(),player=f.get('signage').children[0];await f.get('connect').emit('click');
  assert.equal(f.get('analyze').disabled,true);await f.get('analyze').emit('click');assert.equal(f.detections.length,0);
  f.get('stage').getBoundingClientRect=()=>({left:0,top:0,width:1000,height:1000});
  await f.get('set-roi').emit('click');
  await f.get('stage').emit('click',{clientX:100,clientY:100});
  await f.get('stage').emit('click',{clientX:600,clientY:600});
  assert.equal(f.get('analyze').disabled,false);assert.equal(f.detections.length,0);
  assert.match(f.get('calibration-status').textContent,/iPad: opcional/);
  await f.get('analyze').emit('click');assert.equal(f.detections.length,1);
  assert.equal(f.get('tablet').hidden,true);assert.equal(f.get('signage').hidden,false);
  assert.equal(f.get('signage').children[0],player);assert.equal(player.removed,undefined);
  assert.match(f.get('signage-mode').textContent,/Audiencia activa/);
});
test('camera-only analysis recovers on fresh video without a tablet and manual pause stays paused',async t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  const f=await fixture({storage:savedFraming({tablet:false})});assert.equal(f.get('saved-presets').value,'0');await f.get('analyze').emit('click');
  await f.track.emit('mute');f.finishDetection();await flush();
  await f.track.emit('unmute');f.get('scene').currentTime++;t.mock.timers.tick(500);await flush();
  assert.equal(f.get('connection').textContent,'Analizando');assert.equal(f.detections.length,2);
  assert.equal(f.get('tablet').hidden,true);assert.equal(f.get('signage').hidden,false);
  await f.get('analyze').emit('click');f.finishDetection();await flush();
  f.get('scene').currentTime++;t.mock.timers.tick(1000);await flush();
  assert.equal(f.get('analyze').textContent,'Iniciar análisis');assert.equal(f.detections.length,2);
});

test('a stalled engine stops preparing with a retryable error while preserving camera and framing',async t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  const f=await fixture({storage:savedFraming({tablet:false}),tfReady:()=>new Promise(()=>{})});
  await f.get('connect').emit('click');const source=f.get('scene').srcObject;
  const starting=f.get('analyze').emit('click');await flush();
  assert.match(f.get('analysis-health').textContent,/Inicializando motor/);
  t.mock.timers.tick(15000);await starting;
  assert.equal(f.get('scene').srcObject,source);assert.equal(f.track.stopped,false);
  assert.equal(f.get('analyze').disabled,false);assert.equal(f.get('analyze').textContent,'Iniciar análisis');
  assert.match(f.get('status').textContent,/15 s.*reintentar/i);assert.equal(f.detections.length,0);
  f.win.tf.ready=async()=>{};await f.get('analyze').emit('click');
  assert.equal(f.get('connection').textContent,'Analizando');assert.equal(f.detections.length,1);
  assert.equal(f.captures.length,1);assert.equal(f.get('scene').srcObject,source);
});

test('linked street is sent while model warm-up is pending, without fabricated detections, and stops on pause',async t=>{
 t.mock.timers.enable({apis:['setTimeout','setInterval','Date'],now:10000});
 const f=await fixture({slowLoad:true,twin:true,storage:savedFraming({tablet:false})});
 await f.win.emit('message',{source:f.twinPeer,origin:'https://www.xpaceos.com',data:{source:'xpace-xtore-twin',screen:'xtore-virtual-zapatillas',session:'00000000-0000-0000-0000-000000000001',event:'ready'}});
 const starting=f.get('analyze').emit('click');await flush();
 const frames=f.twinSent.filter(d=>d.event==='camera');assert.ok(frames.length>0,JSON.stringify({messages:f.twinSent,health:f.get('analysis-health').textContent,status:f.get('status').textContent,calibration:f.get('calibration-status').textContent}));
 assert.equal(frames.at(-1).modified,false);assert.equal(f.detections.length,0);
 assert.equal(f.twinSent.filter(d=>d.event==='traffic').length,0);
 f.get('scene').currentTime++;t.mock.timers.tick(500);await flush();
 assert.ok(f.twinSent.filter(d=>d.event==='camera').length>frames.length);
 await f.get('analyze').emit('click');const count=f.twinSent.filter(d=>d.event==='camera').length;
 f.get('scene').currentTime++;t.mock.timers.tick(1000);await flush();
 assert.equal(f.twinSent.filter(d=>d.event==='camera').length,count);
 f.finishLoad();await starting;assert.equal(f.detections.length,0);
});


test('unsupported capture context gives a recoverable normal-tab route without claiming connection',async()=>{
 const f=await fixture({captureError:'NotSupportedError'});await f.get('connect').emit('click');
 assert.match(f.get('status').textContent,/pestaña normal/);assert.match(f.get('status').textContent,/Digital Twin 360/);
 assert.equal(f.get('stop').disabled,true);assert.equal(f.get('analyze').disabled,false);
});
