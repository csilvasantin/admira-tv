(function(root){
 'use strict';
 const model=typeof module!=='undefined'&&module.exports?require('./adjustment-model.js'):root.SurfaceAdjustment;
 const STORAGE='admira.callao.adjustments.v1';
 function create({inventory,storage,fetch:read=root.fetch.bind(root),onChange=()=>{}}){
  let local={},shared={},canEdit=false;
  try{const parsed=JSON.parse(storage.getItem(STORAGE)||'{}');if(parsed&&typeof parsed==='object'&&!Array.isArray(parsed))local=parsed}catch{}
  function record(s){return shared[model.key(s)]||null}
  function value(s){return model.validate(s,local[model.key(s)])||model.validate(s,record(s))||model.original(s)}
  async function load(){
   try{
    const r=await read('/api/surface-adjustments?site=callao',{credentials:'same-origin',cache:'no-store',signal:AbortSignal.timeout(8000)});
    if(!r.ok)throw Error('unavailable');const data=await r.json();if(data.ok!==true||!Array.isArray(data.adjustments))throw Error('unavailable');
    const next={};for(const d of data.adjustments){const s=inventory.get(d.id);if(s&&Number.isSafeInteger(d.revision)&&d.revision>0&&(model.validate(s,d)||(d.stale===true&&d.pano===s.pano)))next[model.key(s)]=d}
    shared=next;canEdit=data.canEdit===true;onChange();return true;
   }catch{canEdit=false;onChange();return false}
  }
  function saveLocal(s,draft){
   const clean=model.validate(s,draft);if(!clean)throw Error('geometry');
   const next={...local,[model.key(s)]:clean};storage.setItem(STORAGE,JSON.stringify(next));local=next;onChange();return clean;
  }
  function useShared(s){const next={...local};delete next[model.key(s)];storage.setItem(STORAGE,JSON.stringify(next));local=next;onChange()}
  async function saveShared(s,draft,revision){
   const clean=model.validate(s,draft);if(!clean)throw Error('geometry');
   const r=await read('/api/surface-adjustments?site=callao',{method:'PUT',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({adjustment:clean,revision}),signal:AbortSignal.timeout(12000)});
   if(!r.ok)throw Error(r.status===409?'conflict':r.status===403?'access':'unavailable');
   const data=await r.json();if(!data.ok||!model.validate(s,data.adjustment))throw Error('unavailable');shared[model.key(s)]=data.adjustment;
   let localCleanupFailed=false;
   try{useShared(s)}catch{
    localCleanupFailed=true;delete local[model.key(s)];
   }
   onChange();return {...data.adjustment,localCleanupFailed};
  }
  return {load,value,record,saveLocal,useShared,saveShared,canEdit:()=>canEdit,isLocal:s=>!!model.validate(s,local[model.key(s)])};
 }
 const api={create,STORAGE};if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.SurfaceAdjustmentStore=api;
})(typeof globalThis!=='undefined'?globalThis:this);
