import test from 'node:test';
import assert from 'node:assert/strict';
import { DRAFT_PREFIX, forgetMemo, onRequestGet } from './functions/api/playlist.js';
import { STOCK_INDEX } from './functions/api/_playlist-live.js';

const eight='samsung-galaxy-fold-8-mupi', five='fold-carlos-pruebas';
const item=(id,tags,extra={})=>({id,tags,type:'video',url:'https://stock.admira.store/stock/'+id+'/asset.mp4',...extra});
test('Fold8 prioriza su etiqueta exacta en ambos paneles, sin cambiar el Fold5 ni las listas guardadas',async t=>{
  const catalog=[item('jensen',['#Fold8','vertical','samsungfold8']),item('legacy',[eight,'horizontal']),
    item('no',['fold80']),item('privada',['fold8'],{oculto:true}),item('falsa',['fold8'],{url:'https://otro.example/a'})];
  const saved = new Map([[five,{screen:five,rev:55,items:[{stockId:'cinco'}]}]]);
  const env={PROGRAMACION_DB:{prepare(){return this},bind(){return this},async first(){return null},async all(){return {results:[]}}},ACCESS:{get:async k=>k.startsWith(DRAFT_PREFIX)?JSON.stringify(saved.get(k.slice(DRAFT_PREFIX.length))):null}};
  t.mock.method(globalThis,'fetch',async u=>Response.json(String(u)===STOCK_INDEX?{items:catalog}:{}));
  t.after(()=>forgetMemo());
  const read=async(screen,params='')=>{
    forgetMemo();
    const res=await onRequestGet({env,request:new Request('https://admira.tv/api/playlist?screen='+screen+params)});
    assert.equal(res.status,200);
    return res.json();
  };
  for (const q of ['&w=835&h=752','&w=360&h=840','&effective=1']) {
    const {draft,auto}=await read(eight,q);
    assert.equal(draft.name,'#fold8');
    assert.deepEqual(draft.items.map(i=>i.stockId),['jensen']);
    assert.deepEqual(auto,[]);
  }
  assert.deepEqual((await read(five)).draft.items,[{stockId:'cinco'}]);
  saved.set(eight,{screen:eight,rev:8,items:[{stockId:'manual'}]});
  assert.equal((await read(eight)).draft.items[0].stockId,'manual');
  saved.delete(eight);
  catalog.shift();
  const fallback=(await read(eight)).draft;
  assert.notEqual(fallback.name,'#fold8');
  assert.deepEqual(fallback.items.map(i=>i.stockId),['legacy']);
});
