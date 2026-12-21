import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {onRequestGet,onRequestPut} from './functions/api/surface-adjustments.js';
import model from './adcelerate/callao/adjustment-model.js';
import catalog from './adcelerate/callao/surfaces.js';

function database(){
 const sql=new DatabaseSync(':memory:');let queue=Promise.resolve();
 const statement=(text,args=[])=>({bind:(...next)=>statement(text,next),all:async()=>({results:sql.prepare(text).all(...args)})});
 return {sql,prepare:text=>statement(text),batch(statements){const task=queue.then(async()=>{sql.exec('BEGIN');try{const results=[];for(const s of statements)results.push(await s.all());sql.exec('COMMIT');return results}catch(e){sql.exec('ROLLBACK');throw e}});queue=task.catch(()=>{});return task}};
}
function env(db,session={email:'csilva@admira.com'}){return {PROGRAMACION_DB:db,ACCESS:{get:async k=>k.startsWith('admira-tv:auth:session:')?JSON.stringify({...session,expiresAt:Date.now()+60000}):null}}}
const cookie={'Cookie':'__Host-atv_session=test'},headers={...cookie,Origin:'https://admira.tv','Content-Type':'application/json'};
const adjustment=model.original(catalog.get('callao-fnac'));
const put=(db,body,h=headers,session)=>onRequestPut({env:env(db,session),request:new Request('https://admira.tv/api/surface-adjustments?site=callao',{method:'PUT',headers:h,body:JSON.stringify(body)})});
const get=(db,h={})=>onRequestGet({env:env(db),request:new Request('https://admira.tv/api/surface-adjustments?site=callao',{headers:h})});

test('Sin sesión se lee la geometría compartida, pero no se crea tabla ni se concede escritura',async()=>{
 const db=database();const response=await get(db),data=await response.json();assert.equal(response.status,200);assert.equal(data.canEdit,false);assert.deepEqual(data.adjustments,[]);
 assert.equal(db.sql.prepare("SELECT name FROM sqlite_master WHERE name='virtual_surface_adjustments'").get(),undefined);
 assert.equal((await put(db,{adjustment,revision:0},{Origin:'https://admira.tv','Content-Type':'application/json'})).status,403);
});
test('La escritura exige mismo origen, cuenta gestora y geometría válida; lectura no puede escribir',async()=>{
 const db=database(),body={adjustment,revision:0};
 assert.equal((await put(db,body,{...headers,Origin:'https://otro.example'})).status,403);
 assert.equal((await put(db,body,headers,{email:'csilva@admira.com',lectura:true})).status,403);
 assert.equal((await put(db,body,headers,{email:'viewer@example.test'})).status,403);
 assert.equal((await put(db,{...body,adjustment:{...adjustment,pano:'otro'}})).status,400);
 assert.equal((await put(db,{...body,revision:-1})).status,400);
 assert.equal((await put(db,body,{...headers,'Content-Type':'text/plain'})).status,415);
});
test('El guardado es atómico por revisión, conserva el anterior y no publica la cuenta editora',async()=>{
 const db=database();let r=await put(db,{adjustment,revision:0});assert.equal(r.status,200);assert.equal((await r.json()).adjustment.revision,1);
 const changed={...adjustment,fit:'cover'};
 const pair=await Promise.all([put(db,{adjustment:changed,revision:1}),put(db,{adjustment:{...adjustment,fit:'stretch'},revision:1})]);
 assert.deepEqual(pair.map(r=>r.status).sort(),[200,409]);
 assert.equal((await put(db,{adjustment,revision:0})).status,409);
 const data=await (await get(db)).json();assert.equal(data.adjustments[0].revision,2);assert.equal(data.adjustments[0].fit,'cover');assert.equal(JSON.stringify(data).includes('csilva'),false);
 const row=db.sql.prepare('SELECT previous_payload FROM virtual_surface_adjustments').get();assert.equal(JSON.parse(row.previous_payload).fit,'contain');
 const own=await (await get(db,cookie)).json();assert.equal(own.canEdit,true);
});

test('Una calibración antigua no se aplica, pero su revisión permite sustituirla sin bloquear al editor',async()=>{
 const db=database();await put(db,{adjustment,revision:0});
 db.sql.prepare('UPDATE virtual_surface_adjustments SET payload=?').run(JSON.stringify({...adjustment,base:'anterior'}));
 const data=await (await get(db)).json();assert.deepEqual(data.adjustments,[{id:adjustment.id,pano:adjustment.pano,revision:1,stale:true}]);
 assert.equal((await put(db,{adjustment,revision:1})).status,200);
});
