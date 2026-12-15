import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DRAFT_PREFIX, forgetMemo, onRequestGet, onRequestPost } from './functions/api/playlist.js';
import { STOCK_INDEX } from './functions/api/_playlist-live.js';

const home = 'virtual-portada-admira-tv';
const html = readFileSync(new URL('./index.html', import.meta.url), 'utf8');
const iframe = html.match(/<section[^>]*id="en-antena"[\s\S]*?(<iframe[^>]+>)/)[1];
const url = new URL(iframe.match(/src="([^"]+)"/)[1].replaceAll('&amp;', '&'), 'https://admira.tv');

test('la portada usa su player virtual en previo público, sin la sincronización general', () => {
  assert.equal(url.pathname, '/canal.html');
  for (const [k,v] of Object.entries({screen: home, tag:'admira.tv', playerType:'virtual', mode:'local',
      fit:'contain', muted:'1', clean:'1', previo:'1', stream:'1', rtb:'0', shot:'0'}))
    assert.equal(url.searchParams.get(k),v,k);
  assert.equal(url.searchParams.has('sincro'),false);
  assert.match(iframe,/sandbox="allow-scripts"/);
});

function video(id, tags=['admira.tv'], extra={}) {
  return {id:String(id), type:'video', url:'https://stock.admira.store/stock/'+id+'/asset.mp4',
    tags, createdAt: new Date(1700000000000+id*1000).toISOString(), ...extra};
}
function fixture(t) {
  forgetMemo();
  const catalog = [video(2,['#ADMIRA.TV'],{orientacion:'vertical'}),video(1),video(3,undefined,{orientacion:'horizontal'})];
  const saved = {rev:14,items:[{stockId:'2',seconds:55},{stockId:'999',seconds:50,asset:'https://invalid.example/file'}]};
  const env = {ACCESS:{get:async k=>k===DRAFT_PREFIX+home?JSON.stringify(saved):null},STOCK_NOTIFY_KEY:'test'};
  t.mock.method(globalThis,'fetch',async u=>{
    assert.equal(u,STOCK_INDEX);
    return Response.json({items:catalog});
  });
  const read = (screen=home,opts='') => onRequestGet({env,request:new Request('https://admira.tv/api/playlist?screen='+screen+opts)});
  t.after(()=>forgetMemo());
  return {catalog,read,env};
}

test('solo vídeos del Stock con etiqueta exacta, vigentes y visibles, del más nuevo al más antiguo',async t=>{
  const {catalog,read}=fixture(t);
  catalog.push(video(4,['admira-tv']),video(5,['evento admira.tv']),video(6,[],{title:'#admira.tv'}),
    video(7,undefined,{type:'image'}),video(8,undefined,{oculto:true}),video(9,undefined,{catalogo:{hasta:'2020-03-01'}}),
    video(10,undefined,{url:'https://other.example/stock/10/asset.mp4'}));
  const result=await read(home,'&effective=1&w=1440&h=720');
  assert.equal(result.headers.get('Access-Control-Allow-Origin'),'*');
  const {draft,auto}=await result.json();
  assert.equal(draft.name,'#admira.tv');
  assert.equal(draft.tagOnly,true);
  assert.equal(draft.synthetic,true);
  assert.deepEqual(draft.items.map(i=>i.stockId),['3','2','1']);
  assert.equal(draft.items[1].seconds,55);
  assert.deepEqual(auto,[]);
});

test('la selección sigue los cambios de etiquetas y jamás emite el canal general al vaciarse',async t=>{
  const {catalog,read}=fixture(t);
  const old=(await (await read()).json()).draft;
  catalog[0].tags=[];catalog.push(video(4));forgetMemo();
  const next=(await (await read()).json()).draft;
  assert.notEqual(next.liveRev,old.liveRev);
  assert.deepEqual(next.items.map(i=>i.stockId),['4','3','1']);
  for(const item of catalog)item.tags=[];
  forgetMemo();
  const empty=(await (await read()).json()).draft;
  assert.deepEqual(empty.items,[]);
  assert.equal(empty.managedEmpty,true);
  catalog.length=0;forgetMemo();
  assert.equal((await read()).status,503);
});

test('la regla no modifica otros players y una lista manual no puede sustituir la portada',async t=>{
  const {read,env}=fixture(t);
  const other=(await (await read('virtual-otra-tienda')).json()).draft;
  assert.deepEqual(other.items,[]);
  assert.equal(other.name,'Por defecto');
  const request=new Request('https://admira.tv/api/playlist',{method:'POST',
    headers:{'Content-Type':'application/json','X-Notify-Key':'test'},
    body:JSON.stringify({screen:home,items:[]})});
  const result=await onRequestPost({request,env});
  assert.equal(result.status,422);
  assert.equal((await result.json()).error,'playlist_managed_by_tag');
});
