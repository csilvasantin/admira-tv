import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { onRequestGet, onRequestPost, onRequestOptions, cleanCommand, cleanState, LIMITS } from './twin-sync.js';

// D1 mínimo sobre node:sqlite (prepare/bind/first/all/run/batch), suficiente para la función.
function d1() {
  const db = new DatabaseSync(':memory:');
  const stmt = (q, args = []) => ({
    bind: (...a) => stmt(q, a),
    first: async () => db.prepare(q).get(...args) ?? null,
    all: async () => ({ results: db.prepare(q).all(...args) }),
    run: async () => { const r = db.prepare(q).run(...args); return { meta: { last_row_id: Number(r.lastInsertRowid) } }; },
  });
  return { prepare: (q) => stmt(q), batch: async (list) => Promise.all(list.map(s => s.run())) };
}
const env = () => ({ PROGRAMACION_DB: d1() });
const post = (body, origin = 'https://www.ainimation.studio') => new Request('https://admira.tv/api/twin-sync', {
  method: 'POST', headers: { 'Content-Type': 'text/plain', ...(origin ? { Origin: origin } : {}) }, body: JSON.stringify(body) });
const get = (q) => new Request('https://admira.tv/api/twin-sync?' + q, { headers: { Origin: 'https://www.ainimation.studio' } });

test('sólo la pantalla del Duo, órdenes inocuas y argumentos acotados', async () => {
  const e = env();
  assert.equal((await onRequestPost({ env: e, request: post({ screen: 'otra', kind: 'cmd', from: 'twin', client: 'abcdef1', action: 'next' }) })).status, 404);
  assert.equal((await onRequestPost({ env: e, request: post({ screen: 'iphone-duo', kind: 'cmd', from: 'twin', client: 'abcdef1', action: 'reboot' }) })).status, 400);
  assert.equal((await onRequestPost({ env: e, request: post({ screen: 'iphone-duo', kind: 'cmd', from: 'twin', client: 'abcdef1', action: 'key', arg: 12 }) })).status, 400);
  assert.equal((await onRequestPost({ env: e, request: post({ screen: 'iphone-duo', kind: 'cmd', from: 'twin', client: 'abcdef1', action: 'next' }, 'https://evil.example') })).status, 403);
  assert.equal((await onRequestPost({ env: e, request: post({ screen: 'iphone-duo', kind: 'cmd', from: 'twin', client: 'abcdef1', action: 'key', arg: 3 }) })).status, 202);
  assert.deepEqual(cleanCommand({ action: 'seek', arg: 10 }), { action: 'seek', arg: 10 });
  assert.equal(cleanCommand({ action: 'seek', arg: 9999 }), null);
});

test('el estado sólo lo publica el Duo (app nativa, sin Origin) y se guarda recortado, sin IPs ni tokens', async () => {
  const e = env();
  const st = { on: true, muted: false, paused: false, index: 2, total: 7, id: 'x', title: 'T'.repeat(500), ip: '10.0.0.1', token: 'secreto' };
  assert.equal((await onRequestPost({ env: e, request: post({ screen: 'iphone-duo', kind: 'state', from: 'twin', client: 'abcdef1', state: st }) })).status, 403);
  assert.equal((await onRequestPost({ env: e, request: post({ screen: 'iphone-duo', kind: 'state', from: 'duo', client: 'duo-app', state: st }) })).status, 403);
  assert.equal((await onRequestPost({ env: e, request: post({ screen: 'iphone-duo', kind: 'state', from: 'duo', client: 'duo-app', state: st }, null) })).status, 202);
  const r = await (await onRequestGet({ env: e, request: get('screen=iphone-duo') })).json();
  assert.equal(r.state.state.index, 2); assert.equal(r.state.state.title.length, 160);
  assert.equal(JSON.stringify(r).includes('10.0.0.1'), false); assert.equal(JSON.stringify(r).includes('secreto'), false);
  assert.deepEqual(Object.keys(cleanState(st)).sort(), ['id', 'index', 'info', 'key', 'muted', 'on', 'paused', 'source', 'stopped', 'time', 'title', 'total', 'version']);
});

test('long-poll: se despierta en cuanto llega una orden y devuelve sólo lo nuevo', async () => {
  const e = env();
  const first = await (await onRequestGet({ env: e, request: get('screen=iphone-duo') })).json();
  const t0 = Date.now();
  const waiting = onRequestGet({ env: e, request: get(`screen=iphone-duo&since=${first.cursor}&wait=1`) });
  setTimeout(() => onRequestPost({ env: e, request: post({ screen: 'iphone-duo', kind: 'cmd', from: 'twin', client: 'gemelo1', action: 'next' }) }), 200);
  const r = await (await waiting).json();
  assert.equal(r.events.length, 1); assert.equal(r.events[0].action, 'next'); assert.equal(r.events[0].client, 'gemelo1');
  assert.ok(Date.now() - t0 < 200 + LIMITS.stepMs + 300);
});

test('tope de órdenes por pantalla (429) y CORS sólo para los orígenes de los gemelos', async () => {
  const e = env();
  let last;
  for (let i = 0; i <= LIMITS.cmdPer10s; i++) last = await onRequestPost({ env: e, request: post({ screen: 'iphone-duo', kind: 'cmd', from: 'twin', client: 'abcdef1', action: 'next' }) });
  assert.equal(last.status, 429);
  const ok = await onRequestOptions({ request: new Request('https://admira.tv/api/twin-sync', { method: 'OPTIONS', headers: { Origin: 'https://www.ainimation.studio' } }) });
  assert.equal(ok.headers.get('Access-Control-Allow-Origin'), 'https://www.ainimation.studio');
  const no = await onRequestOptions({ request: new Request('https://admira.tv/api/twin-sync', { method: 'OPTIONS', headers: { Origin: 'https://evil.example' } }) });
  assert.equal(no.headers.get('Access-Control-Allow-Origin'), null);
});

test('fuente de la tapa: órdenes fuente-tv / fuente-win95 y estado source acotado (t1383u)', async () => {
  const e = env();
  for (const action of ['fuente-tv', 'fuente-win95']) {
    assert.deepEqual(cleanCommand({ action, arg: 7 }), { action, arg: null });
    assert.equal((await onRequestPost({ env: e, request: post({ screen: 'iphone-duo', kind: 'cmd', from: 'twin', client: 'abcdef1', action }) })).status, 202);
  }
  assert.equal(cleanCommand({ action: 'fuente-https://evil' }), null);
  assert.equal(cleanState({ source: 'win95' }).source, 'win95');
  assert.equal(cleanState({ source: 'javascript:' }).source, 'tv');
  assert.equal(cleanState({}).source, 'tv');
});

test('el Duo comunica únicamente si está a pantalla completa, compatible con versiones sin sensor', () => {
  for(const fullScreen of [true,false]) assert.equal(cleanState({fullScreen}).fullScreen,fullScreen);
  for(const fullScreen of [undefined, {}, 'false',1,null]) assert.ok(!('fullScreen' in cleanState({fullScreen})));
});

test('la carcasa del Duo viaja en ambos sentidos y solo admite los diez identificadores y dos vistas',async()=>{
  const e=env();
  for(const arg of ['thinkpad','beige95','ibm5150','c64','mac128k','amiga500','azul98','naranja99','titanio01','plataxp']){
    assert.deepEqual(cleanCommand({action:'skin',arg}),{action:'skin',arg});
    assert.equal(cleanState({skin:arg}).skin,arg);
  }
  for(const arg of ['foo', 'Azul98', {}, '', null, 6]){
    assert.equal(cleanCommand({action:'skin',arg}),null);
    assert.ok(!('skin' in cleanState({skin:arg})));
  }
  assert.equal(cleanCommand({action:'layout',arg:2}),null);
  const base={screen:'iphone-duo',client:'twin4321'};
  const send=async(body,origin)=>onRequestPost({request:post({...base,...body},origin),env:e});
  assert.equal((await send({kind:'cmd',from:'twin',action:'skin',arg:'azul98'})).status,202);
  assert.equal((await send({kind:'state',from:'duo',state:{on:true,skin:'azul98',fullScreen:false}},null)).status,202);
  const r=await onRequestGet({request:new Request('https://admira.tv/api/twin-sync?screen=iphone-duo&since=0'),env:e});
  const d=await r.json();
  assert.equal(d.events[0].arg,'azul98');
  assert.equal(d.events[1].state.skin,'azul98');
});

test('El trackpad solo transporta sobres cifrados de tamaño acotado y se reserva al Duo',async()=>{
  const packet=Buffer.alloc(64,67).toString('base64');
  const cmd={action:'pad',kind:'cmd',from:'twin',arg:packet,client:'twinPad1',screen:'iphone-duo'};
  assert.deepEqual(cleanCommand(cmd),{action:'pad',arg:packet});
  assert.equal(cleanState({pad:packet}).pad,packet);
  for(const arg of ['down',null,{},'A'.repeat(516),'p'.repeat(81),'0!'.repeat(48)]){
    assert.equal(cleanCommand({...cmd,arg}),null);
    assert.equal(cleanState({pad:arg}).pad,undefined);
  }
  assert.equal(cleanCommand({...cmd,from:'duo'}),null);
  const e=env();
  assert.equal((await onRequestPost({env:e,request:post(cmd)})).status,202);
  assert.equal((await onRequestPost({env:e,request:post({...cmd,screen:'iphone14'})})).status,404);
});
