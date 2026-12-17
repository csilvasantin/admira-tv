import {test} from 'node:test';
import assert from 'node:assert/strict';
import {onRequestGet, forgetMemo} from './playlist.js';

const ua = 'AdmiraNeXTiPadPlayer/2.0.0 AdmiraPlayerCore';
const base = 'https://stock.admira.store/stock/abc-1/';
const item = {id:'stock-abc-1', stockId:'abc-1', assetType:'video', asset:base+'asset.mp4?v=10'};
const manifest = {version:1,items:{'abc-1':{ext:'mp4',sourceBytes:10,bytes:15}}};
async function get(items, userAgent=ua, player=1) {
  const request = new Request('https://admira.tv/api/playlist?screen=virtual-ios-test&player='+player,
    {headers:{'User-Agent':userAgent}});
  const env = {ACCESS:{get:async () => JSON.stringify({rev:12,items})}};
  const r = await onRequestGet({request,env});
  assert.equal(r.status,200);
  assert.equal(r.headers.get('access-control-allow-origin'),'*');
  return (await r.json()).draft;
}
test('iOS recibe el MP4 validado con el mismo id, orden y revisión. Se respeta la versión original',async t=>{
  forgetMemo();
  const f=t.mock.method(globalThis,'fetch',async url=>{
    assert.equal(url,'https://stock.admira.store/stock/ios-h264-v1.json');
    return Response.json(manifest);
  });
  const others=[{...item,asset:base+'asset.mp4?v=11'},{...item,assetType:'image'},
    {...item,stockId:'other'},{...item,asset:'https://example.net/asset.mp4?v=10'}];
  const r=await get([item,...others]);
  assert.equal(r.rev,12);
  assert.deepEqual(r.items,[{...item,asset:base+'asset-h264.mp4?v=15'},...others]);
  const api=await get([{...item,asset:'https://api.admira.store/stock/asset/abc-1?v=10'}]);
  assert.equal(api.items[0].asset,r.items[0].asset);
  assert.equal(f.mock.callCount(),1);
});
test('editor y otros players conservan sus direcciones sin consultar el índice',async t=>{
  forgetMemo();
  const f=t.mock.method(globalThis,'fetch',async ()=>Response.json(manifest));
  assert.deepEqual((await get([item],'Chrome')).items,[item]);
  assert.deepEqual((await get([item],ua,0)).items,[item]);
  assert.equal(f.mock.callCount(),0);
});
test('la falta de índice, la versión incorrecta o una copia inválida no interrumpen la emisión',async t=>{
  for (const bad of [null,{version:2,items:manifest.items},{version:1,items:{'abc-1':{bytes:-1}}}]) {
    forgetMemo();
    const f=t.mock.method(globalThis,'fetch',async ()=>{if(!bad)throw Error('offline');return Response.json(bad)});
    assert.deepEqual((await get([item])).items,[item]);
    f.mock.restore();
  }
});
