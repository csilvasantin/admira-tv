const {test}=require('node:test'),assert=require('node:assert/strict');
const model=require('../adjustment-model.js'),catalog=require('../surfaces.js'),{create,STORAGE}=require('../adjustment-store.js');
test('Un ajuste queda ligado a la pantalla, fotografía y calibración de partida',()=>{
 const fnac=catalog.get('callao-fnac'),d=model.original(fnac);
 assert.ok(model.validate(fnac,d));assert.equal(d.rows.length,4);
 for(const change of [{pano:'otra foto'},{id:'callao-eci'},{base:'calibración anterior'},{site:'otro'},{fit:'html'}])assert.equal(model.validate(fnac,{...d,...change}),null);
 const bad=model.clone(d);bad.rows[0].left=bad.rows[0].right;assert.equal(model.validate(fnac,bad),null);
 bad.rows[0].left=[NaN,20];assert.equal(model.validate(fnac,bad),null);
 bad.rows[0].left=['141',20];assert.equal(model.validate(fnac,bad),null);
 assert.equal(model.validate(catalog.get('callao-prensa'),d),null);
});
test('Los tres modos de contenido encajan, recortan o estiran con el mismo marco',()=>{
 assert.deepEqual(model.contentRect(200,100,100,100,'contain'),{x:0,y:25,w:100,h:50});
 assert.deepEqual(model.contentRect(200,100,100,100,'cover'),{x:-50,y:0,w:200,h:100});
 assert.deepEqual(model.contentRect(200,100,100,100,'stretch'),{x:0,y:0,w:100,h:100});
});
function storage(){const data=new Map();return {getItem:k=>data.get(k)||null,setItem:(k,v)=>data.set(k,v)}}
test('Guardar local sobrevive a recargar, sin escribir en el proyecto ni afectar a otra pantalla',async()=>{
 const memory=storage(),s=catalog.get('callao-fnac'),other=catalog.get('callao-prensa');let writes=0;
 const fetch=async(u,o)=>{if(o.method)writes++;return Response.json({ok:true,adjustments:[],canEdit:false})};
 const a=create({inventory:catalog,storage:memory,fetch}),d=model.original(s);d.fit='cover';a.saveLocal(s,d);
 const b=create({inventory:catalog,storage:memory,fetch});await b.load();assert.equal(b.value(s).fit,'cover');assert.equal(b.value(other).fit,'contain');assert.equal(writes,0);
 memory.setItem(STORAGE,'{roto');const c=create({inventory:catalog,storage:memory,fetch});assert.equal(c.value(s).fit,'contain');
});
test('Un fallo de guardado local o compartido no declara éxito ni pierde el borrador',async()=>{
 const s=catalog.get('callao-fnac'),d=model.original(s);d.fit='stretch';const before=JSON.stringify(d);
 const a=create({inventory:catalog,storage:{getItem:()=>null,setItem:()=>{throw Error('quota')}},fetch:async()=>new Response('',{status:409})});
 assert.throws(()=>a.saveLocal(s,d),/quota/);assert.equal(a.value(s).fit,'contain');
 await assert.rejects(a.saveShared(s,d,0),/conflict/);assert.equal(JSON.stringify(d),before);
});
test('Guardar en proyecto usa la revisión capturada al abrir y se recupera en otro navegador',async()=>{
 const s=catalog.get('callao-fnac'),d=model.original(s);d.fit='cover';let saved=null;
 const fetch=async(u,o)=>{
  if(o.method){const body=JSON.parse(o.body);assert.equal(body.revision,3);saved={...body.adjustment,revision:4,updatedAt:'2026-12-21T22:00:00Z'};return Response.json({ok:true,adjustment:saved})}
  return Response.json({ok:true,canEdit:true,adjustments:saved?[saved]:[]});
 };
 const a=create({inventory:catalog,storage:storage(),fetch});await a.load();await a.saveShared(s,d,3);
 const b=create({inventory:catalog,storage:storage(),fetch});await b.load();assert.equal(b.value(s).fit,'cover');assert.equal(b.record(s).revision,4);
});
