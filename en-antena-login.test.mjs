import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFile} from 'node:fs/promises';
import {onRequest} from './functions/en-antena/_middleware.js';

const gate=await readFile(new URL('./auth-gate.js',import.meta.url),'utf8');

const TOKEN='en-antena-test-session';
const EMAIL='reader@example.test';
function accessStore({expired=false,denied=false}={}){
  const entries={
    ['admira-tv:auth:session:'+TOKEN]:JSON.stringify({email:EMAIL,expiresAt:expired?Date.now()-1:Date.now()+3600000}),
    'admira-tv:users:v3':JSON.stringify({v:3,users:[{email:EMAIL,status:'active',roles:denied?{}:{'digitalsignage-player':'viewer'}}],projects:[{id:'digitalsignage-player'}]}),
  };
  return {get:async key=>entries[key]||null,put(){throw Error('unexpected auth write');},delete(){throw Error('unexpected auth delete');}};
}
const request=(path='/en-antena/',{cookie=true,method='GET'}={})=>new Request('https://admira.tv'+path,{method,headers:cookie?{Cookie:'__Host-atv_session='+TOKEN}:{}});
const never=()=>{throw Error('login middleware must not render or load the placeholder');};
const privateHeaders=result=>{
  assert.match(result.headers.get('Cache-Control'),/private.*no-store/);
  assert.equal(result.headers.get('Vary'),'Cookie');
  assert.equal(result.headers.get('X-Content-Type-Options'),'nosniff');
};

test('anonymous entry, index aliases and assets return only the existing login shell',async()=>{
  for(const path of['/en-antena','/en-antena/','/en-antena/index','/en-antena/index.html','/en-antena/anything.js']){
    const result=await onRequest({request:request(path,{cookie:false}),env:{},next:never});
    assert.equal(result.status,401);privateHeaders(result);
    const html=await result.text();
    assert.match(html,/data-auth-server-session/);assert.match(html,/src="\/auth-gate\.js\?v=en-antena-8391"/);
    assert.doesNotMatch(html,/airNowChannels|Actual broadcast|starbucks|source_screen|stock\.admira/i);
    assert.equal(result.headers.get('Location'),null);
  }
});

test('an expired cookie cannot open the home destination',async()=>{
  const result=await onRequest({request:request(),env:{ACCESS:accessStore({expired:true})},next:never});
  assert.equal(result.status,401);privateHeaders(result);assert.equal(result.headers.get('Location'),null);
});

test('a session without digitalsignage-player permission receives a private 403 shell',async()=>{
  const result=await onRequest({request:request(),env:{ACCESS:accessStore({denied:true})},next:never});
  assert.equal(result.status,403);privateHeaders(result);
  assert.match(await result.text(),/Access denied/);assert.equal(result.headers.get('Location'),null);
});

test('authorized ES/EN access redirects only to the homepage block while preserving private headers',async()=>{
  for(const[query,location]of[['','/#en-antena-ahora'],['?lang=es','/?lang=es#en-antena-ahora'],['?lang=en','/?lang=en#en-antena-ahora']]){
    const result=await onRequest({request:request('/en-antena/'+query),env:{ACCESS:accessStore()},next:never});
    assert.equal(result.status,302);assert.equal(result.headers.get('Location'),location);
    privateHeaders(result);assert.equal(await result.text(),'');
  }
});

test('untrusted return destinations and non-whitelisted languages never affect the fixed redirect',async()=>{
  for(const query of['?lang=fr','?lang=EN','?lang=https://evil.example','?return_to=https://evil.example','?next=//evil.example&screen=private','?lang=es&return_to=https://evil.example','?lang=%0d%0aLocation:https://evil.example']){
    const result=await onRequest({request:request('/en-antena/'+query),env:{ACCESS:accessStore()},next:never});
    assert.equal(result.status,302);
    assert.equal(result.headers.get('Location'),query.startsWith('?lang=es&')?'/?lang=es#en-antena-ahora':'/#en-antena-ahora');
    privateHeaders(result);
  }
});

test('HEAD keeps the access decision and redirect headers without an HTML body',async()=>{
  const anonymous=await onRequest({request:request('/en-antena/',{cookie:false,method:'HEAD'}),env:{},next:never});
  assert.equal(anonymous.status,401);assert.equal(await anonymous.text(),'');privateHeaders(anonymous);
  const authorized=await onRequest({request:request('/en-antena/?lang=en',{method:'HEAD'}),env:{ACCESS:accessStore()},next:never});
  assert.equal(authorized.status,302);assert.equal(authorized.headers.get('Location'),'/?lang=en#en-antena-ahora');
  assert.equal(await authorized.text(),'');privateHeaders(authorized);
});

test('write methods are rejected before invoking authorization',async()=>{
  for(const method of['POST','PUT','PATCH','DELETE']){
    const result=await onRequest({request:request('/en-antena/',{method}),env:{},next:never},{authorize:never});
    assert.equal(result.status,405);assert.equal(result.headers.get('Allow'),'GET, HEAD');privateHeaders(result);
  }
});

test('the actual browser auth gate maps en-antena aliases to digitalsignage-player permission',async()=>{
  for(const path of['/en-antena','/en-antena/','/en-antena/index','/en-antena/index.html']){
    for(const allowed of[true,false]){
      const classes=new Set(),calls=[];
      const head={appendChild(){}};
      const document={body:null,head,
        documentElement:{hasAttribute:name=>name==='data-auth-server-session',classList:{add:name=>classes.add(name),remove:name=>classes.delete(name),contains:name=>classes.has(name)}},
        getElementById:()=>null,createElement:()=>({}),addEventListener(){},
      };
      const fetch=async(url,init)=>{
        calls.push({url,init});
        return {ok:true,status:200,json:async()=>({ok:true,allowed})};
      };
      const window={fetch};
      // Execute the complete production script. DOMContentLoaded and Google
      // loading stay pending; its real first-party permission probe runs now.
      vm.runInNewContext(gate,{window,document,fetch,location:new URL('https://admira.tv'+path),localStorage:{getItem:()=>null},Promise,Date,JSON,Headers,URL,encodeURIComponent});
      await new Promise(resolve=>setImmediate(resolve));
      assert.equal(calls.length,1,path);
      assert.equal(calls[0].url,'/auth/session?project=digitalsignage-player',path);
      assert.equal(calls[0].init.credentials,'same-origin');
      assert.equal(calls[0].init.cache,'no-store');
      assert.equal(classes.has('gate-locked'),!allowed,'the exact permission controls the gate');
    }
  }
});
