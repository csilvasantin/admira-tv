import test from 'node:test';
import assert from 'node:assert/strict';
import pong from './assets/pong-fondos.js';
import { guardaPanel } from './functions/_panel-gate.js';
import { onRequestGet } from './functions/api/pong-twin.js';

const env = { ACCESS: { get: async () => JSON.stringify({ email: 'test', expiresAt: Date.now()+60000 }) } };
const req = (path, session=false) => new Request('https://admira.tv'+path, {headers: session ? {cookie:'__Host-atv_session=tok'} : {}});

test('gemelos y sus destinos canal exigen sesión; el player físico sigue disponible', async () => {
  for(const path of ['/demo/gemelos-verticales/', '/gemelo-vertical/', '/gemelo-vertical/index.html', '/canal.html?screen=virtual-admiranext01-vertical', '/canal?screen=virtual-admiranext05-vertical']) {
    assert.equal((await guardaPanel(req(path), {})).status,401);
    assert.equal(await guardaPanel(req(path,true), env),null);
  }
  assert.equal(await guardaPanel(req('/canal.html?screen=admiranext01-b'),{}),null);
});
test('espejo privado rechaza anónimos e IDs ajenos antes de leer colas', async () => {
  assert.equal((await onRequestGet({request:req('/api/pong-twin?ids=admiranext01-b'),env:{}})).status,401);
  assert.equal((await onRequestGet({request:req('/api/pong-twin?ids=p7-mupi',true),env})).status,400);
});
test('espejo autenticado solo entrega órdenes de Pong y no habilita CORS', async () => {
  const original=globalThis.fetch;
  globalThis.fetch=async()=>Response.json({commands:[{cid:1,cmd:'fondonorte'},{cid:2,cmd:'tag-private'}]});
  try {
    const r=await onRequestGet({request:req('/api/pong-twin?ids=admiranext01-b',true),env});
    assert.equal(r.status,200);
    assert.equal(r.headers.get('Access-Control-Allow-Origin'),null);
    assert.deepEqual((await r.json()).queues[0].commands.map(c=>c.cmd),['fondonorte']);
  } finally {globalThis.fetch=original;}
});
test('mismo anuncio por punto aunque el catálogo llegue en distinto orden', () => {
  const list=[{id:'b',url:'b'},{id:'a',url:'a'},{id:'c',url:'c'}];
  for(let t=1798624800000;t<1798624900000;t+=170) {
    assert.deepEqual(pong.adCandidate(list,t),pong.adCandidate([...list].reverse(),t));
  }
  assert.equal(pong.adCandidate([],123),null);
});
test('pantalla y gemelo comparten lado, estado, pausa y punto al incorporarse tarde', () => {
  const base=1798624800000, physical=pong.createEngine(), twin=pong.createEngine();
  let breaks=0;
  for(let ms=0;ms<120000;ms+=200) {
    const a=physical.stateAt(base+ms), b=twin.stateAt(base+ms);
    assert.deepEqual(a,b);
    if(a.inBreak) breaks++;
  }
  assert.ok(breaks>0);
  for(const [virtual,real] of [['virtual-admiranext01-vertical','admiranext01-b'],['virtual-admiranext05-vertical','admiranext05-b']]) {
    assert.equal(pong.mirrorSourceFor(virtual),real);
    const side=pong.parseCommand('sincro-fondos',real).side;
    assert.equal(pong.displaySide(side,virtual),pong.displaySide(side,real));
  }
});
