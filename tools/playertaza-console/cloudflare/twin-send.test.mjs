import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
const read = file => readFileSync(new URL(file, import.meta.url));
const { default: worker, IPhoneQueue } = await import('data:text/javascript;base64,' + read('src/worker.js').toString('base64'));
const origin = 'https://ainimation.studio';
const image = read('web/ident-32x16.gif');
const config = {target:'CarlosGdG',slot:1,chat:{type:'private',id:'test-chat'},botToken:'test-token'};
function device(t) {
  const values = new Map(), kv = new Map();
  const storage = {
    get:async k => structuredClone(values.get(k)), delete:async k => values.delete(k),
    put:async (k,v) => { if(typeof k==='string')values.set(k,structuredClone(v)); else for(const [a,b] of Object.entries(k))values.set(a,structuredClone(b)); }
  };
  const queue = new IPhoneQueue({storage, blockConcurrencyWhile: f=>f()});
  const env = {
    KV:{ get:async k=>kv.get(k)??null, put:async(k,v)=>kv.set(k,v) },
    IPHONE_QUEUE:{ idFromName:()=>1, get:()=>queue },
    IPHONE_BRIDGE_KEY:'test-bridge', IPHONE_EDITOR_KEY:'editor-secret', PIXELCUP_BUBBLE:JSON.stringify(config)
  };
  let cookie;
  const call = (path, body, headers) => worker.fetch(new Request(origin+'/taza/api/'+path,{method:'POST',headers:path.startsWith('iphone/') ? headers : {origin,...headers},body}),env);
  async function link() {
    const body = JSON.stringify({key:env.IPHONE_EDITOR_KEY});
    const r = await call('twin-link',body,{'content-type':'application/json','content-length':String(body.length)});
    assert.equal(r.status,200);
    const raw = r.headers.get('set-cookie');
    assert.match(raw,/Secure; HttpOnly; SameSite=Strict/);
    assert.ok(!raw.includes(env.IPHONE_EDITOR_KEY));
    cookie = raw.split(';')[0];
  }
  const send = (id=crypto.randomUUID(),body=image,headers={}) => call('twin-send?title=ADMIRA',body,
    {'content-type':'image/gif',cookie,'x-pixelcup-id':id,...headers});
  const requests = [];
  const network = t.mock.method(globalThis,'fetch',async (url,opt)=>{
    requests.push({url,opt});
    return Response.json({code:201});
  });
  return {env,kv,values,requests,call,send,link,network};
}
test('sin autorización, origen ajeno, destino distinto o configuración incompleta: cero envíos',async t=>{
  const d=device(t);
  assert.equal((await d.send()).status,401);
  await d.link();
  assert.equal((await d.send(undefined,image,{origin:'https://example.invalid'})).status,403);
  assert.equal((await d.send(undefined,image,{cookie:'__Host-pixelcup-send=1.bad'})).status,401);
  for (const bad of [null,{...config,slot:2},{...config,target:'another'},{...config,chat:{id:5,type:'group'}}]) {
    d.env.PIXELCUP_BUBBLE=JSON.stringify(bad);
    assert.equal((await d.send()).status,503);
  }
  assert.equal(d.values.size+d.kv.size+d.network.mock.callCount(),0);
});
test('el editor no puede elegir un trabajo directo a través de la cola pública',async t=>{
  const d=device(t);
  const r=await d.call('iphone/jobs',JSON.stringify({id:crypto.randomUUID(),kind:'gif',source:'twin',gif:image.toString('base64')}),
    {authorization:'Bearer editor-secret'});
  assert.equal(r.status,503);
  assert.equal(d.network.mock.callCount(),0);
});
test('rechaza GIF truncado, demasiado grande, ID incorrecto y otro formato antes de comunicar',async t=>{
  const d=device(t); await d.link();
  assert.equal((await d.send(undefined,image.subarray(0,24))).status,400);
  assert.equal((await d.send(undefined,Buffer.alloc(40961))).status,413);
  assert.equal((await d.send('xxx')).status,400);
  assert.equal((await d.send(undefined,image,{'content-type':'text/plain'})).status,415);
  assert.equal(d.network.mock.callCount(),0);
});
test('un clic, sin latido, un solo POST compatible con el SDK y un GIF inmutable. 201 no verifica los LED',async t=>{
  const d=device(t); await d.link();
  const id=crypto.randomUUID();
  const r=await d.send(id);
  assert.equal(r.status,200);
  const data=await r.json();
  assert.equal(data.delivery.status,'uncertain');
  assert.match(data.delivery.message,/Falta comprobar/);
  assert.equal(data.published,true);
  assert.ok(!JSON.stringify(data).includes('test-token'));
  assert.equal(d.values.get('active'),undefined);
  assert.equal(d.values.get('heartbeat'),undefined);
  assert.equal((await d.send(id)).status,409);
  assert.equal((await d.send()).status,429);
  assert.equal(d.network.mock.callCount(),1);
  const [{url,opt}]=d.requests;
  assert.equal(url,'https://us.jeejio.com/im/bot/device/msg');
  assert.equal(opt.method,'POST');
  assert.equal(opt.redirect,'error');
  const {traceId,...payload}=JSON.parse(opt.body);
  assert.match(traceId,/^trace_\d+_[a-z0-9]{9}$/);
  const contentUrl='https://playertaza.csilvasantin.workers.dev/api/iphone/content/'+id+'.gif';
  assert.deepEqual(payload,{token:'test-token',chat:config.chat,slot:1,msg:{value:{method:'talPlayGif',params:{gifContent:{size:image.length,type:'image/gif',url:contentUrl}}}}});
  d.kv.set('gif',Buffer.from('different'));
  const actual=await worker.fetch(new Request(contentUrl),d.env);
  assert.deepEqual(Buffer.from(await actual.arrayBuffer()),image);
});
test('un trabajo activo no se solapa con una segunda pulsación ni lo recoge el puente antiguo', async t=>{
  const d=device(t); await d.link();
  let claimed, second;
  d.network.mock.mockImplementation(async()=>{
    const r=await d.call('iphone/bridge/poll',JSON.stringify({gifReady:true}),{authorization:'Bearer test-bridge'});
    claimed=(await r.json()).job;
    second=(await d.send()).status;
    return Response.json({code:201});
  });
  await d.send();
  assert.equal(claimed,null);
  assert.equal(second,409);
  assert.equal(d.network.mock.callCount(),1);
});
test('un cambio de proyecto cancela el envío antes del RPC', async t=>{
  const d=device(t); await d.link();
  let reads=0;
  d.env.KV.get=async()=>JSON.stringify({revision:String(++reads)});
  const data=await (await d.send()).json();
  assert.equal(data.delivery.status,'failed');
  assert.equal(d.network.mock.callCount(),0);
  assert.equal(data.published,false);
});
for (const [label,reply,expected] of [
  ['tiempo agotado',()=>{throw Error('test-token')},'uncertain'],
  ['error del servidor',()=>new Response('test-token',{status:502}),'uncertain'],
  ['RPC 11303',()=>Response.json({code:11303,msg:'test-token'}),'failed'],
  ['respuesta vacía',()=>new Response(''),'uncertain'],
  ['credencial rechazada',()=>Response.json({code:401},{status:401}),'failed']
]) test(label+' sin exponer credenciales ni repetir la orden',async t=>{
  const d=device(t); await d.link();
  d.network.mock.mockImplementation(reply);
  const result=await (await d.send()).json();
  assert.equal(result.delivery.status,expected);
  assert.ok(!JSON.stringify(result).includes('test-token'));
  assert.equal(d.network.mock.callCount(),1);
  assert.equal(d.values.get('active'),undefined);
});
test('la demo no inicia temporizadores en reposo y el directo se puede detener',()=>{
  const twin=read('web/taza-twin.mjs').toString();
  const queue=read('web/queue-follow.js').toString().replace(/^import .*$/m,'');
  const bindings={}, follow={checked:false,addEventListener:(name,fn)=>bindings[name]=fn};
  let calls=0;
  const timers=new Set();
  const context={document:{hidden:false,addEventListener(){},getElementById:()=>({classList:{remove(){}}})},
    window:{addEventListener(){}},location:{search:''},URLSearchParams,$:id=>id==='follow'?follow:{},
    pollLive:()=>calls++,pollPhysical:()=>calls++,fetch:async()=>{calls++;return Response.json({})},
    setInterval:fn=>{timers.add(fn);return fn;},clearInterval:fn=>timers.delete(fn),addEventListener(){}};
  runInNewContext(twin.slice(twin.indexOf("const follow ="),twin.indexOf('// API para la consola')),context);
  runInNewContext(queue,{...context,document:{...context.document,getElementById:id=>id==='follow'?follow:context.document.getElementById()}});
  assert.equal(timers.size,0);
  assert.equal(calls,0);
  follow.checked=true;follow.onchange();bindings.change();
  assert.equal(timers.size,3);
  follow.checked=false;follow.onchange();bindings.change();
  assert.equal(timers.size,0);
});
