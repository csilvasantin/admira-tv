import { test } from 'node:test';
import assert from 'node:assert/strict';
import { guardarCatalogo, vistaNube, ordenNube, puenteEnLinea } from './streamdeck-nube.mjs';
const pageId = 'a11c0de0-5c01-4c11-a002-000000000002';
const child = 'a11c0de0-5c01-4c11-a002-000000000003';
const image = Buffer.from([137,80,78,71,13,10,26,10]).toString('base64');
const storage = () => { const m = new Map(); return { get: async k => structuredClone(m.get(k)), put: async (k,v) => m.set(k,structuredClone(v)) }; };
const catalog = (id, keys = {}, extra = {}) => ({ pageId:id, facePngBase64:image, keys, ...extra });
test('offline folders survive storage; back returns to parent', async () => {
 const s=storage(); await guardarCatalogo(s,catalog(pageId,{'0,0':{d:child}})); await guardarCatalogo(s,catalog(child,{}, {padre:pageId}));
 const sd={pageId,visto:0};
 assert.equal((await ordenNube(s,sd,{accion:'carpeta',col:0,fila:0},'tester',20000)).cuerpo.estado,'executed');
 assert.equal((await vistaNube(s,sd)).pagina.pageId,child);
 await ordenNube(s,sd,{accion:'volver'},'tester',20001);
 assert.equal((await vistaNube(s,sd)).pagina.pageId,pageId);
});
test('local actions remain blocked offline; online actions use bridge',async()=>{
 const s=storage(); await guardarCatalogo(s,catalog(pageId,{'2,0':{a:'local'}}));
 assert.equal((await ordenNube(s,{pageId,visto:0},{col:2,fila:0},'tester',20000)).cuerpo.estado,'blocked');
 assert.equal(await ordenNube(s,{pageId,visto:20000},{col:2,fila:0},'tester',20001),null);
 assert.equal(puenteEnLinea({visto:0},15000),false);
});
test('Pong commands are mocked, recorded, and never reach devices in tests',async()=>{
 const s=storage(); await guardarCatalogo(s,catalog(pageId,{'0,3':{q:'pong-start'}})); const calls=[];
 const fake=async(url,opts)=>{ calls.push(JSON.parse(opts.body)); return new Response('{"ok":true}',{status:200}); };
 const r=await ordenNube(s,{pageId,visto:20000},{pagina:pageId,col:0,fila:3},'tester',20001,fake);
 assert.equal(r.cuerpo.estado,'executed'); assert.equal(calls.length,3); assert.equal((await s.get('sdcola')).length,1);
});
test('invalid catalog is rejected without persisting it',async()=>{
 const s=storage(); assert.equal(await guardarCatalogo(s,{pageId:'invalid',facePngBase64:image}),false); assert.equal(await s.get('sdcat:idx'),undefined);
});
