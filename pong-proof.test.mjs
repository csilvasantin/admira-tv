import test from 'node:test';
import assert from 'node:assert/strict';
import proof from './assets/pong-proof.js';
import {readFileSync} from 'node:fs';
function win({preview=false,embedded=false}={}){
  const state=new Map(),posts=[];const w={__ADTV_PREVIO:preview,location:{search:''},localStorage:{getItem:k=>state.get(k),setItem:(k,v)=>state.set(k,v)},AbortSignal,
    setInterval(){},addEventListener(){},async fetch(url,opts){posts.push(JSON.parse(opts.body));return {ok:true,json:async()=>({ok:true})};}};
  w.parent=embedded?{}:w;return {w,state,posts};
}
const point={pointId:String(Date.now()-2000),winner:'norte',scoreNorth:1,scoreSouth:0},item={id:'video-7'},evidence={media:'video',fallback:false,visibleMs:1200,frames:3};
test('only physical full-page players qualify',()=>{
  for(const options of [{preview:true},{embedded:true}])assert.equal(proof.eligible(win(options).w,'admiranext01-b'),false);
  assert.equal(proof.eligible(win().w,'virtual-admiranext01-vertical'),false);
  assert.equal(proof.eligible(win().w,'p7-mupi'),true);
});
test('images, fallback cards, unplayed and stalled video cannot enqueue receipts',()=>{
  const {w,state}=win(),p=proof.create(w,'admiranext01-b');
  for(const e of [{...evidence,media:'image'},{...evidence,fallback:true},{...evidence,visibleMs:999},{...evidence,frames:0}])assert.equal(p.record(point,item,e),false);
  assert.equal(state.size,0);
});
test('offline queue keeps one receipt across reloads and retries with the original emission time',async()=>{
  const {w,state,posts}=win();let failed=true;w.fetch=async(url,opts)=>{posts.push(JSON.parse(opts.body));if(failed)throw Error('offline');return {ok:true,json:async()=>({ok:true})};};
  const first=proof.create(w,'admiranext01-b');first.record(point,item,evidence);first.record(point,item,evidence);
  const queueKey='adtv_pong_proof_queue:admiranext01-b';const original=JSON.parse(state.get(queueKey));assert.equal(original.length,1);
  state.set('adtv_pong_proof_key:admiranext01-b','test-key');await first.flush();assert.equal(JSON.parse(state.get(queueKey)).length,1);
  failed=false;const reloaded=proof.create(w,'admiranext01-b');await new Promise(r=>setImmediate(r));await reloaded.flush();assert.equal(JSON.parse(state.get(queueKey)).length,0);assert.equal(posts.at(-1).at,original[0].at);
});
test('ad integration captures deterministic point identity and measures visible video progress',()=>{
  const html=readFileSync(new URL('./canal.html',import.meta.url),'utf8'),engine=readFileSync(new URL('./assets/pong-fondos.js',import.meta.url),'utf8');
  assert.match(engine,/pointId: String\(Math.round\(st.breakStart\)\)/);
  assert.match(html,/document.visibilityState==='visible'/);assert.match(html,/!layer.querySelector\('canvas\[data-fallback\]'\)/);assert.match(html,/visibleMs>=1000 && el._proofFrames>=2/);
});
