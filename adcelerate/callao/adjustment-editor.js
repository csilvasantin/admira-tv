/* Visual controls; the adapter owns camera, geometry and media rendering. */
(function(root){
 'use strict';
 function create({inventory,store,getView,visit,render,readOnlyControls,camera}){
  const $=id=>document.getElementById(id),model=SurfaceAdjustment,handles=$('adjust-handles');
  let surface=null,draft=null,initial=null,history=[],revision=0,busy=false,opening=false,selected=0,grid=true,drag=null;
  const message=text=>$('adjust-status').textContent=text;
  function controls(){
   for(const e of $('adjust-panel').querySelectorAll('button,select,input'))e.disabled=busy;
   for(const e of handles.children)e.disabled=busy;
   $('adjust-save-project').disabled=busy||!store.canEdit();$('adjust-save-local').disabled=busy;
   $('adjust-close').disabled=busy;$('adjust-undo').disabled=busy||!history.length;
   $('adjust-auth').hidden=store.canEdit();$('adjust-source').textContent=surface?(store.isLocal(surface)?'Ajuste local de este navegador':store.record(surface)?.stale?'Original · el guardado anterior necesita revisión':store.record(surface)?'Ajuste compartido del proyecto':'Ajuste original'):'';
  }
  function edit(value,remember=true){
   const clean=model.validate(surface,value);if(!clean){message('Los bordes no pueden cruzarse.');return false}
   if(remember){history.push(model.clone(draft));if(history.length>60)history.shift()}
   draft=clean;controls();render();return true;
  }
  function point(index){return draft.rows[Math.floor(index/2)][index%2?'right':'left']}
  function move(index,x,y,remember=true){
   const v=getView();if(!v||v.pano!==surface.pano)return;
   const d=model.clone(draft);d.rows[Math.floor(index/2)][index%2?'right':'left']=DoohSurfaces.unproject(x,y,v,v.zoom,v.width,v.height).map(n=>+n.toFixed(9));
   if(edit(d,remember)){selected=index;message('Cambios sin guardar. Arrastra otro punto o guarda el ajuste.')}
  }
  function nudge(dx,dy){if(!draft||busy)return;const v=getView(),p=DoohSurfaces.project(...point(selected),v,v.zoom,v.width,v.height);if(p)move(selected,p[0]+dx,p[1]+dy)}
  function handleName(row,side){return row===0?(side?'Superior derecha':'Superior izquierda'):row===draft.rows.length-1?(side?'Inferior derecha':'Inferior izquierda'):'Tramo '+row+' · '+(side?'derecha':'izquierda')}
  function buildHandles(){
   handles.replaceChildren();$('adjust-point').replaceChildren();
   draft.rows.forEach((row,i)=>['left','right'].forEach((side,j)=>{
    const index=i*2+j,b=document.createElement('button');b.type='button';b.className='adjust-point';b.dataset.point=index;b.setAttribute('aria-label',handleName(i,j));b.title=handleName(i,j)+' · flechas para afinar';b.textContent=index+1;
    b.onpointerdown=e=>{if(busy)return;e.preventDefault();e.stopPropagation();selected=index;drag={index,start:model.clone(draft),changed:false};b.setPointerCapture(e.pointerId);b.focus();render()};
    b.onpointermove=e=>{if(!drag||drag.index!==index||busy)return;const before=JSON.stringify(draft);move(index,e.clientX,e.clientY,false);drag.changed ||=before!==JSON.stringify(draft)};
    const end=()=>{if(drag?.changed){history.push(drag.start);controls()}drag=null};b.onpointerup=end;b.onpointercancel=end;b.onlostpointercapture=end;
    b.onkeydown=e=>{const deltas={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]};if(deltas[e.key]){e.preventDefault();e.stopPropagation();selected=index;const step=e.shiftKey?10:1;nudge(...deltas[e.key].map(n=>n*step))}};
    b.onclick=e=>{e.preventDefault();selected=index;render()};handles.append(b);
    const option=document.createElement('option');option.value=index;option.textContent=(index+1)+' · '+handleName(i,j);$('adjust-point').append(option);
   }));
  }
  function layout(){
   if(!draft)return;const v=getView(),valid=v&&v.pano===surface.pano;
   handles.hidden=!valid;if(!valid)return;
   [...handles.children].forEach((button,index)=>{const p=DoohSurfaces.project(...point(index),v,v.zoom,v.width,v.height);button.hidden=!p;if(p){button.style.left=p[0]+'px';button.style.top=p[1]+'px'}button.setAttribute('aria-pressed',String(index===selected))});
   $('adjust-point-name').textContent='Punto '+(selected+1)+' · '+handleName(Math.floor(selected/2),selected%2);
   $('adjust-point').value=selected;
   const u=new URL(location.href);u.searchParams.delete('cal');u.searchParams.set('ajuste',surface.id);u.hash='ajuste='+encodeURIComponent(JSON.stringify(draft));$('adjust-open').href=u.href;
  }
  async function open(imported){
   if(opening||draft)return;opening=true;
   try{
    const id=typeof imported?.id==='string'?imported.id:$('screen').value,s=inventory.get(id);if(!s)return;
    const view=getView();if(!view||view.pano!==s.pano){if(!await visit(s))return}
    surface=s;draft=model.validate(s,imported)||store.value(s);initial=model.clone(draft);revision=store.record(s)?.revision||0;history=[];selected=0;
    $('adjust-panel').hidden=false;$('adjust').setAttribute('aria-expanded','true');$('adjust-title').textContent='Ajuste · '+s.label;
    document.body.classList.add('adjusting');$('calibration').hidden=true;readOnlyControls(true);buildHandles();$('adjust-fit').value=draft.fit;controls();render();
    message('Arrastra los puntos sobre los bordes. Flechas: 1 píxel; Mayús + flechas: 10.');$('adjust-close').focus();
   }finally{opening=false}
  }
  function close(){
   if(busy)return;draft=null;surface=null;history=[];drag=null;handles.replaceChildren();handles.hidden=true;$('adjust-panel').hidden=true;
   $('adjust').setAttribute('aria-expanded','false');document.body.classList.remove('adjusting');$('calibration').hidden=!new URLSearchParams(location.search).has('cal');readOnlyControls(false);render();$('adjust').focus();
  }
  $('adjust').onclick=()=>draft?close():open();$('adjust-close').onclick=close;
  $('adjust-point').onchange=()=>{selected=Number($('adjust-point').value);render()};
  $('adjust-camera-in').onclick=()=>camera({zoom:.3});$('adjust-camera-out').onclick=()=>camera({zoom:-.3});$('adjust-center').onclick=()=>camera({point:point(selected)});
  $('adjust-undo').onclick=()=>{if(busy||!history.length)return;draft=history.pop();$('adjust-fit').value=draft.fit;controls();render();message('Último cambio deshecho.')};
  $('adjust-original').onclick=()=>{if(!busy&&edit(model.original(surface))){$('adjust-fit').value=draft.fit;message('Original en vista previa. Guarda para conservarlo o cierra para descartar.')}};
  $('adjust-saved').onclick=()=>{if(!busy&&edit(initial)){$('adjust-fit').value=draft.fit;message('Recuperado el ajuste con el que abriste el editor.')}};
  $('adjust-shared').onclick=async()=>{
   if(busy)return;busy=true;controls();message('Cargando el ajuste compartido…');
   try{if(!await store.load())throw Error('load');const saved=store.record(surface),value=model.validate(surface,saved)||model.original(surface);store.useShared(surface);edit(value);initial=model.clone(value);revision=saved?.revision||0;$('adjust-fit').value=draft.fit;message('Usando el ajuste del proyecto en este navegador.')}
   catch{message('No se pudo cargar el compartido. Tus cambios siguen aquí.')}
   finally{busy=false;controls()}
  };
  $('adjust-fit').onchange=()=>{if(busy)return;const d=model.clone(draft);d.fit=$('adjust-fit').value;edit(d);message('Modo de contenido cambiado; guarda para conservarlo.')};
  for(const [id,dx,dy] of [['adjust-left',-1,0],['adjust-right',1,0],['adjust-up',0,-1],['adjust-down',0,1]])$(id).onclick=()=>nudge(dx*Number($('adjust-step').value),dy*Number($('adjust-step').value));
  function scale(sx,sy){
   if(!draft||busy)return;const v=getView(),d=model.clone(draft),pts=d.rows.flatMap(r=>[r.left,r.right]).map(p=>DoohSurfaces.project(...p,v,v.zoom,v.width,v.height));
   if(pts.some(p=>!p))return;const cx=pts.reduce((a,p)=>a+p[0],0)/pts.length,cy=pts.reduce((a,p)=>a+p[1],0)/pts.length;
   d.rows.forEach((r,i)=>['left','right'].forEach((side,j)=>{const p=pts[i*2+j];r[side]=DoohSurfaces.unproject(cx+(p[0]-cx)*sx,cy+(p[1]-cy)*sy,v,v.zoom,v.width,v.height)}));
   if(edit(d))message('Proporciones cambiadas; guarda para conservarlas.');
  }
  $('adjust-narrow').onclick=()=>scale(.98,1);$('adjust-wide').onclick=()=>scale(1.02,1);$('adjust-short').onclick=()=>scale(1,.98);$('adjust-tall').onclick=()=>scale(1,1.02);
  $('adjust-grid').onclick=()=>{grid=!grid;$('adjust-grid').setAttribute('aria-pressed',String(grid));render()};
  $('adjust-opacity').oninput=render;
  $('adjust-check-session').onclick=async()=>{message('Comprobando acceso…');const ok=await store.load();controls();message(ok?(store.canEdit()?'Puedes guardar este ajuste en el proyecto.':'Sin acceso de edición. Inicia sesión en admira.tv o guarda en este navegador.'):'No se pudo comprobar el proyecto. Puedes guardar en este navegador.')};
  $('adjust-save-local').onclick=()=>{
   try{store.saveLocal(surface,draft);initial=model.clone(draft);history=[];controls();message('Guardado en este navegador. Se recuperará al volver a abrir la demo.')}
   catch{message('El navegador no permitió guardar. Conserva esta ventana o abre el ajuste aparte.')}
  };
  $('adjust-save-project').onclick=async()=>{
   if(busy||!store.canEdit())return;busy=true;controls();message('Guardando en el proyecto…');
   try{const saved=await store.saveShared(surface,draft,revision);revision=saved.revision;initial=model.clone(draft);history=[];message('Guardado en el proyecto · revisión '+revision+'. Los demás visores lo recibirán al actualizar.'+(saved.localCleanupFailed?' Este navegador no permitió retirar su ajuste local anterior; pulsa «Usar compartido» antes de recargar.':''))}
   catch(error){message(error.message==='conflict'?'Otro ajuste se guardó antes. Tus cambios siguen aquí: guárdalos localmente o cierra y vuelve a abrir para cargar el compartido.':error.message==='access'?'La sesión no permite compartir. Abre esta vista aparte con tu cuenta.':'No se pudo guardar en el proyecto. Tus cambios siguen aquí; puedes guardarlos en este navegador.')}
   finally{busy=false;controls()}
  };
  return {open,close,layout,active:()=>!!draft,busy:()=>busy,grid:()=>!!draft&&grid,opacity:()=>draft?Number($('adjust-opacity').value)/100:1,
   geometry:s=>model.geometry(s,draft?.id===s.id?draft:store.value(s)),changed:()=>{controls();if(!draft)render()}};
 }
 root.SurfaceAdjustmentEditor={create};
})(typeof globalThis!=='undefined'?globalThis:this);
