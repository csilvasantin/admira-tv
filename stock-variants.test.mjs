import {test} from 'node:test';
import assert from 'node:assert/strict';
import './assets/stock-variants.js';
import './assets/terminator-catalog.js';
import {resolveContent,addressedContent} from './functions/api/_playlist-live.js';
import {onRequestGet,forgetMemo} from './functions/api/playlist.js';
import {catalogItems} from './functions/api/terminator-catalog.js';
import {decide} from './functions/api/_emision.js';

const V=globalThis.AdmiraStockVariants;
const url=id=>'https://stock.admira.store/stock/'+id+'/asset.mp4?v=100';
const vertical={id:'video-a',num:2600,url:url('video-a'),type:'video',motor:'local',title:'Fnac',
  tags:['callaofnac','callao','vertical','portrait'],ancho:1080,alto:1920};
const horizontal={id:'video-b',num:2602,url:url('video-b'),type:'video',motor:'adaptador',title:'Fnac 16:9',
  tags:['formato-alterno','par-video-a','horizontal','landscape','callao'],externalRef:vertical.id,ancho:1920,alto:1080};
const stock=[horizontal,vertical], variants=V.index(stock);
const entry={id:'slot-1',title:'Pase FNAC',stockId:vertical.id,asset:vertical.url,assetType:'video',seconds:23,
  lane:'municipal',tags:vertical.tags,overlay:{price:'2.99'}};
test('effective screen orientation from surface, configured rotation or explicit panel',()=>{
  assert.equal(V.display(1920,1080),'horizontal');
  assert.equal(V.display(1080,1920),'vertical');
  for(const angle of [90,270,-90])assert.equal(V.display(1920,1080,null,angle),'vertical');
  assert.equal(V.display(1080,1920,'landscape',90),'horizontal');
  assert.equal(V.display(1920,1080,'Portrait'),'vertical');
  assert.equal(V.display(100,100),'');
  assert.equal(V.display(0,0),'');
});
test('both directions, cache identity, editorial timing, clock and grid booking',()=>{
  const clip={...vertical,_dur:32,_previewSec:33,_syncDurationLocked:true,_fromCache:true};
  const h=variants.slot(clip,'landscape');
  assert.equal(h.url,horizontal.url);assert.equal(h.id,horizontal.id);assert.equal(h._num,2602);
  assert.ok(h.tags.includes('callaofnac'));assert.ok(!h.tags.includes('portrait'));
  assert.deepEqual([h._dur,h._previewSec,h._syncDurationLocked,h._fromCache],[32,33,true,false]);
  assert.equal(variants.slot(h,'portrait').url,vertical.url);
  assert.equal(variants.slot(horizontal,'horizontal'),horizontal);
  assert.equal(variants.slot({...vertical,id:'grid:booking',_grid:true},'horizontal').id,'grid:booking:video-b');
  assert.equal(variants.slot({...vertical,id:'default:video-a'},'horizontal').id,'default:video-b');
  assert.equal(variants.slot({...vertical,url:'https://api.admira.store/stock/asset/video-a?v=56'},'horizontal').url,horizontal.url);
  assert.equal(vertical.url,url('video-a'));
});
test('a photo, legacy Studio adaptation, bilingual labels and delayed index',()=>{
  const photo={...vertical,type:'image',ancho:null,alto:null,tags:['#LANDSCAPE'],url:vertical.url.replace('mp4','png')};
  const copy={...horizontal,type:'image',ancho:null,alto:null,externalRef:null,tags:['par-video-a','formato-alterno','#portrait'],url:horizontal.url.replace('mp4','png')};
  const i=V.index([photo,copy]);
  assert.equal(i.slot(photo,'vertical').url,copy.url);
  assert.equal(i.slot(copy,'horizontal').url,photo.url);
  const lag={...photo,tags:[]};
  assert.equal(V.index([lag,copy]).slot(copy,'landscape').url,lag.url);
  const legacy={...horizontal,tags:['adaptación','horizontal']};
  assert.equal(V.index([vertical,legacy]).slot(vertical,'landscape').url,legacy.url);
});
test('no guesses by title, no wrong language, expiry, hidden asset, square, URL, voice or external media',()=>{
  for(const overrides of [{oculto:true},{type:'image'},{url:'https://example.net/asset.mp4'},
    {catalogo:{hasta:'2000-01-01'}},{ancho:1080,alto:1080},{tags:['vozcontenido','par-video-a','landscape']},
    {tags:[...horizontal.tags,'content-language:de']},{tags:['formato-alterno','par-other']},
    {externalRef:'not-it'},{tags:[]},{tags:['formato-alterno','anamórfico']}]){
    assert.equal(V.index([vertical,{...horizontal,...overrides}]).slot(vertical,'horizontal'),vertical);
  }
  for(const fields of [{type:'audio'},{type:'interactive'},{url:'https://example.com'},{stockId:'other'}]){
    const it={...vertical,...fields};assert.equal(variants.slot(it,'landscape'),it);
  }
  assert.equal(variants.slot(vertical,''),vertical);
  assert.equal(V.index([vertical]).slot(vertical,'landscape'),vertical);
});
test('new renders cannot displace originals from the recent pool or duplicate a campaign',()=>{
  assert.deepEqual(V.feed([horizontal],stock),[vertical]);
  assert.equal(variants.unique(stock).length,1);
  const rule={type:'video',all:['fnaccallao'],none:[],any:[],limit:10,seconds:20,matchOrientation:true};
  const list=resolveContent(rule,stock,{orientation:'horizontal'});
  assert.equal(list.length,1);assert.equal(list[0].stockId,horizontal.id);
  assert.equal(list[0].seconds,20);
  assert.equal(resolveContent({...rule,all:['callao']},stock,{orientation:'vertical'}).length,1);
  assert.equal(addressedContent(stock,{screen:'callao-fnac',w:1920,h:1080})[0]?.asset,horizontal.url);
  assert.equal(addressedContent(stock,{screen:'not-this-display',w:1920,h:1080}).length,0);
});
test('player API switches the returned file without altering the saved playlist or manual repeats',async t=>{
  forgetMemo();
  const draft={rev:12,items:[entry,{...entry,id:'slot-2'}]};
  const env={ACCESS:{get:async()=>JSON.stringify(draft)}};
  const read=async q=>(await (await onRequestGet({env,request:new Request('https://admira.tv/api/playlist?screen=virtual-formats'+q)})).json()).draft;
  const f=t.mock.method(globalThis,'fetch',async u=>{
    assert.equal(u,'https://stock.admira.store/stock/index.json');return Response.json({items:stock});
  });
  assert.deepEqual((await read('')).items,draft.items);assert.equal(f.mock.callCount(),0);
  const h=await read('&w=1920&h=1080');
  assert.equal(h.rev,12);assert.deepEqual(h.items.map(it=>it.id),['slot-1','slot-2']);
  const [a]=h.items;
  assert.deepEqual([a.asset,a.stockId,a.sourceStockId,a.seconds,a.lane,a.overlay],[horizontal.url,horizontal.id,vertical.id,23,'municipal',entry.overlay]);
  assert.deepEqual((await read('&w=1920&h=1080&o=vertical')).items,draft.items);
  assert.deepEqual((await read('')).items,draft.items);
  assert.equal(f.mock.callCount(),1);
  forgetMemo();
});
test('player API applies the iOS file to the selected orientation, not to the programmed id',async t=>{
  forgetMemo();
  t.mock.method(globalThis,'fetch',async u=>u.endsWith('ios-h264-v1.json')?
    Response.json({version:1,items:{'video-b':{sourceBytes:100,bytes:88,ext:'mp4'}}}):Response.json({items:stock}));
  const env={ACCESS:{get:async()=>JSON.stringify({rev:77,items:[entry]})}};
  const request=new Request('https://admira.tv/api/playlist?screen=virtual-ipad&player=1&w=1600&h=900',
    {headers:{'User-Agent':'AdmiraNeXTiPadPlayer/2.0'}});
  const result=await (await onRequestGet({env,request})).json();
  assert.equal(result.draft.items[0].asset,'https://stock.admira.store/stock/video-b/asset-h264.mp4?v=88');
  forgetMemo();
});
test('emission preview resolves an older source and its newer render in the same way as the player',()=>{
  const d=decide({screen:'admiranext01-a',draft:{ok:true,draft:{items:[entry]}},stock:[horizontal],stockIndex:stock,screenDims:{w:1920,h:1080}});
  assert.equal(d.piezas.length,1);assert.equal(d.piezas[0].url,horizontal.url);
  assert.equal(d.piezas[0].num,2602);assert.equal(d.piezas[0].orientacion,'horizontal');
  assert.equal(d.piezas[0].formato,undefined);
});
test('one Stream Deck key and revision, per-panel files, validated disk readiness and no online fallback',async()=>{
  const items=catalogItems(stock,{items:[entry]});
  assert.equal(items.length,1);assert.equal(items[0].num,2600);assert.equal(items[0].formats.horizontal.num,2602);
  const revision='b'.repeat(64), downloads=[], files=new Map();
  const disk={match:async url=>files.get(url)?.clone(),put:async (url,r)=>files.set(url,r),keys:async()=>[]};
  const fetch=async path=>{if(path.startsWith('/'))return Response.json({items,revision});downloads.push(path);return new Response('media')};
  globalThis.location={href:'https://admira.tv/canal'};
  let orient='horizontal';
  const cat=globalThis.AdmiraTerminatorCatalog.create({fetch,caches:{open:async()=>disk},orientation:()=>orient,onProgress(){}});
  await cat.refresh();
  assert.equal((await cat.resolve(2600,revision)).id,horizontal.id);
  assert.deepEqual(downloads,[horizontal.url]);
  orient='vertical';
  assert.equal(await cat.resolve(2600,revision),null);
  await cat.refresh();
  assert.equal((await cat.resolve(2600,revision)).id,vertical.id);
  assert.deepEqual(downloads,[horizontal.url,vertical.url]);
});
