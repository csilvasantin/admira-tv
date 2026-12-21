/* Independent screen tags with an explicit shared fallback. Public reads only. */
(function(root){
 'use strict';
 function create({read,createPlayer,onChange=()=>{},timeoutMs=22000}){
  const channels=new Map(),routes=new Map();let stopped=false;
  const changed=()=>{if(!stopped)onChange()};
  function channel(tag){if(!channels.has(tag))channels.set(tag,{tag,loaded:false,items:[],error:false,player:null,pending:null});return channels.get(tag)}
  function readChannel(surface,tag,force,cycle){
   if(cycle?.has(tag))return cycle.get(tag);
   const c=channel(tag);
   let promise=c.pending;
   if(!promise&&(!c.loaded||force)){
    const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),timeoutMs);c.controller=controller;
    promise=(async()=>{
     try{
      const items=await Promise.resolve().then(()=>read(surface,tag,controller.signal));if(stopped)return c;
      if(JSON.stringify(c.items)!==JSON.stringify(items)){c.player?.dispose();c.player=null}
      c.items=items;c.error=false;c.loaded=true;
     }catch(error){if(!stopped){c.error=true;c.loaded=true;c.player?.dispose();c.player=null}}
     finally{clearTimeout(timeout);c.pending=null;c.controller=null}
     return c;
    })();c.pending=promise;
   }
   promise=promise||Promise.resolve(c);cycle?.set(tag,promise);return promise;
  }
  function prune(){
   const used=new Set([...routes.values()].filter(r=>r.loaded&&!r.error).map(r=>r.sourceTag));
   for(const c of channels.values())if(c.player&&!used.has(c.tag)){c.player.dispose();c.player=null}
  }
  function load(surface,force=false,cycle){
   if(stopped)return Promise.resolve();
   let r=routes.get(surface.id);
   if(!r){r={surface,loaded:false,error:false,sourceTag:surface.tag,pending:null};routes.set(surface.id,r)}
   if(r.pending)return r.pending;if(r.loaded&&!force)return Promise.resolve();
   r.pending=(async()=>{
    try{
     let c=await readChannel(surface,surface.tag,force,cycle);
     // A failed specific read is an error, never permission to play shared content.
     if(!stopped&&!c.error&&!c.items.length&&surface.groupTag)c=await readChannel(surface,surface.groupTag,force,cycle);
     if(stopped)return;
     r.sourceTag=c.tag;r.loaded=true;r.error=c.error;
     if(!c.error&&c.items.length&&!c.player)c.player=createPlayer(c.items,changed);
     prune();changed();
    }catch(error){if(!stopped){r.loaded=true;r.error=true;prune();changed()}}
    finally{r.pending=null}
   })();return r.pending;
  }
  return {
   load,
   get(surface){
    const r=routes.get(surface.id),c=r&&channels.get(r.sourceTag);
    return {status:!r?.loaded?'loading':r.error||c?.error?'error':'ready',
     player:r?.loaded&&!r.error&&!c?.error?c?.player:null,items:c?.items||[],
     sourceTag:r?.sourceTag||surface.tag,fallback:!!r&&r.sourceTag!==surface.tag};
   },
   refresh(){const cycle=new Map();return Promise.all([...routes.values()].map(r=>load(r.surface,true,cycle)))},
   players(){return [...channels.values()].map(c=>c.player).filter(Boolean)},
   dispose(){stopped=true;for(const c of channels.values()){c.controller?.abort();c.player?.dispose();c.player=null}}
  };
 }
 const api={create};if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.CallaoFeedRouter=api;
})(typeof globalThis!=='undefined'?globalThis:this);
