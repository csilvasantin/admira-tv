import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFile} from 'node:fs/promises';

const source = await readFile(new URL('./sw.js',import.meta.url),'utf8');
function worker(fetcher,match=async()=>undefined) {
  const writes=[],matches=[];
  const context=vm.createContext({URL,Response,Set,fetch:fetcher,caches:{open:async()=>({put:async(...args)=>writes.push(args),match:async(...args)=>{matches.push(args);return match(...args);}})},self:{addEventListener(){},location:{origin:'https://admira.tv'}}});
  vm.runInContext(source,context);
  return {read:context.networkFirst,writes,matches};
}

test('authenticated monitor HTML is returned from the network without entering the offline cache',async()=>{
  for(const path of ['/reproduccion/','/envivo/','/%72eproduccion/']) {
    const sw=worker(async()=>new Response('private shell',{headers:{'Cache-Control':'private, no-store'}}));
    assert.equal(await (await sw.read({url:'https://admira.tv'+path},['/offline.html'])).text(),'private shell');
    assert.equal(sw.writes.length,0);
  }
});

test('earlier private cached HTML cannot bypass the session gate during a network failure',async()=>{
  const sw=worker(async()=>{throw Error('offline');},async key=>key==='/offline.html'?new Response('offline public shell'):new Response('private monitor',{headers:{'Cache-Control':'private, no-store'}}));
  const response=await sw.read({url:'https://admira.tv/reproduccion/'},['/offline.html']);
  assert.equal(await response.text(),'offline public shell');assert.equal(sw.matches.length,3);
});

test('the public channel still stores and reads its offline shell with no-cache headers',async()=>{
  const online=worker(async()=>new Response('channel shell',{headers:{'Cache-Control':'no-cache'}}));
  await online.read({url:'https://admira.tv/canal?screen=test'},['/canal']);
  assert.equal(online.writes.length,1);assert.equal(online.writes[0][0],'/canal');
  const offline=worker(async()=>{throw Error('offline');},async()=>new Response('saved channel',{headers:{'Cache-Control':'no-cache'}}));
  assert.equal(await (await offline.read({url:'https://admira.tv/canal?screen=test'},['/canal'])).text(),'saved channel');
});
