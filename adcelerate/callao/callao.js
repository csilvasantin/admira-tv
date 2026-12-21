/* Callao uses the CanalKiosk optical model, linked walk and isolated player.
 * Only public GET reads are performed. Nothing controls physical screens. */
'use strict';
const $=id=>document.getElementById(id),inventory=CallaoSurfaces.forDemo(new URLSearchParams(location.search).get('demo'));
if(inventory.title==='PalacioPrensa4D'){
 document.title='PalacioPrensa4D · Admira';
 $('demo-title').textContent=inventory.title;$('demo-summary').textContent='Madrid · 5 superficies del gemelo';
 $('back').textContent='← '+inventory.title;$('back').href='https://www.admira.live/windows95/?abrir=palacioprensa4d';
 $('help-scope').textContent='Son las cinco superficies de Palacio de la Prensa de esta demo, no un inventario comercial del operador.';
 $('plaza').setAttribute('aria-label','Palacio de la Prensa en Street View');
}
let panorama,walk,stopped=false,emission=true,tourTimer=null,tourGeneration=0,focusGeneration=0,selected=inventory.all[0];
let marking=false,marks=[];
const panels=new Map(),players=new Map(),feeds=new Map(),loads=new Map();
const screenSelect=$('screen'),mapping=$('mapping');
for(const s of inventory.all){
 const option=document.createElement('option');option.value=s.id;option.textContent=String(s.number).padStart(2,'0')+' · '+s.label;screenSelect.append(option);
 const canvas=document.createElement('canvas');canvas.width=s.width;canvas.height=s.height;canvas.className='screen';canvas.dataset.screenId=s.id;canvas.hidden=true;canvas.tabIndex=0;canvas.setAttribute('role','button');canvas.setAttribute('aria-label','Ver '+s.label);
 canvas.onclick=()=>focus(s);canvas.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();focus(s)}};mapping.append(canvas);panels.set(s.id,canvas);
}
function status(text){$('status').textContent=text}
function cancelTour(){++tourGeneration;clearTimeout(tourTimer);tourTimer=null;$('tour').setAttribute('aria-pressed','false');$('tour').textContent='▶ Recorrer pantallas'}
// Explicit catalogue visits are returns, not walking links. Re-seeding also
// invalidates a pending hop; StreetWalk must not invent a neighbouring connection.
function jumpTo(pano,pov){walk.setSite({homePano:pano,homePov:pov});return walk.command({action:'home'})}
function navigate(s){
 if(!panorama||!walk){status('Espera a que termine de cargar la plaza.');return Promise.resolve(false)}
 if(!s.pano||!s.corners){status(s.label+' · superficie pendiente de calibración; se conserva en el inventario de la demo.');return Promise.resolve(false)}
 selected=s;screenSelect.value=s.id;renderMediaStatus();const generation=++focusGeneration;
 const top=document.querySelector('header').getBoundingClientRect().bottom+16;
 const bottom=Math.max(50,innerHeight-document.querySelector('footer').getBoundingClientRect().top+12);
 const pov=DoohSurfaces.fit(s,innerWidth,innerHeight,{top,bottom,side:Math.min(80,innerWidth*.04)});
 panorama.setPov({heading:pov.heading,pitch:pov.pitch});panorama.setZoom(pov.zoom);
 if(panorama.getPano()!==s.pano||walk.getState().status==='error')jumpTo(s.pano,pov);
 status('Buscando '+s.label+'…');loadFeed(s);
 return new Promise(resolve=>{
  const start=performance.now();
  function ready(){
   if(stopped||generation!==focusGeneration)return resolve(false);
   const state=walk.getState();
   if(state.pano===s.pano&&['ready','unavailable'].includes(state.status)&&panorama.getStatus()==='OK'){
    panorama.setPov({heading:pov.heading,pitch:pov.pitch});panorama.setZoom(pov.zoom);
    requestAnimationFrame(()=>requestAnimationFrame(()=>{if(generation!==focusGeneration)return resolve(false);layout();status(s.label+' · #'+s.tag);resolve(true)}));return;
   }
   if(state.status==='error'||performance.now()-start>15000){status('No se pudo cargar '+s.label+'. Puedes reintentar o volver a la plaza.');return resolve(false)}
   setTimeout(ready,100);
  }ready();
 });
}
function focus(s){cancelTour();return navigate(s)}
function layout(){
 if(!panorama)return;
 const pano=panorama.getPano(),pov=panorama.getPov(),zoom=panorama.getZoom(),here=inventory.at(pano);
 if(!pov||!Number.isFinite(zoom))return;
 for(const s of inventory.all){
  const canvas=panels.get(s.id),visible=emission&&here.includes(s)&&panorama.getStatus()==='OK';canvas.hidden=!visible;if(!visible)continue;
  const points=['tl','tr','br','bl'].map(k=>DoohSurfaces.project(...s.corners[k],pov,zoom,innerWidth,innerHeight));
  if(points.some(p=>!p)){canvas.hidden=true;continue}
  canvas.style.transform=quadWarp(s.width,s.height,points);loadFeed(s);
 }
 if(new URLSearchParams(location.search).has('cal'))$('pose').textContent=JSON.stringify({pano,heading:pov.heading,pitch:pov.pitch,zoom,width:innerWidth,height:innerHeight},null,2);
}
async function loadFeed(s,retry=false){
 if(stopped)return;if(loads.has(s.tag))return loads.get(s.tag);if(feeds.has(s.tag)&&!retry)return;
 const controller=new AbortController();const timeout=setTimeout(()=>controller.abort(),22000);
 const promise=(async()=>{
  try{
   const url=new URL('/api/emision',location.origin);url.search=new URLSearchParams({screen:s.screen,tag:s.tag});
   const response=await fetch(url,{signal:controller.signal,cache:'no-store'});if(!response.ok)throw Error('emision');
   const data=await response.json(),items=inventory.mediaItems(data,s.tag);if(stopped)return;
   const unchanged=JSON.stringify(feeds.get(s.tag))===JSON.stringify(items);
   feeds.set(s.tag,items);if(unchanged){renderMediaStatus();return}
   const old=players.get(s.tag);old?.dispose();players.delete(s.tag);
   if(items.length)players.set(s.tag,ScreenPlayer.create({items,createVideo:()=>document.createElement('video'),createImage:()=>new Image(),onState:()=>renderMediaStatus()}));
   renderMediaStatus();
  }catch(error){if(!stopped){feeds.delete(s.tag);$('retry').hidden=false;if(selected.tag===s.tag)$('media-status').textContent='Emisión no disponible · reintentar'}}
  finally{clearTimeout(timeout);loads.delete(s.tag)}
 })();loads.set(s.tag,{promise,controller});return promise;
}
function renderMediaStatus(){
 const player=players.get(selected.tag),items=feeds.get(selected.tag);
 $('media-status').textContent=player?({playing:'Emitiendo',blocked:'Pulsa Reintentar para reproducir',error:'Contenido no disponible',loading:'Cargando contenido',paused:'Pausado'}[player.state().status]||'')+' · '+(player.item?.title||'#'+selected.tag):items?'Sin contenido con #'+selected.tag:'Cargando #'+selected.tag+'…';
 $('retry').hidden=!(player&&['blocked','error'].includes(player.state().status));
}
function paint(){
 if(stopped)return;requestAnimationFrame(paint);
 for(const s of inventory.at(panorama?.getPano())){
  const canvas=panels.get(s.id);if(canvas.hidden)continue;const ctx=canvas.getContext('2d'),player=players.get(s.tag),src=player?.source,W=s.width,H=s.height;
  ctx.fillStyle='#10212a';ctx.fillRect(0,0,W,H);
  const sw=src?.videoWidth||src?.naturalWidth,sh=src?.videoHeight||src?.naturalHeight;
  if(sw&&sh){const scale=Math.min(W/sw,H/sh);try{ctx.drawImage(src,(W-sw*scale)/2,(H-sh*scale)/2,sw*scale,sh*scale)}catch(_){}}
  else{ctx.fillStyle='#bafd6f';ctx.textAlign='center';ctx.font='bold '+Math.min(W*.09,H*.2)+'px system-ui';ctx.fillText('admira.tv',W/2,H*.43);ctx.font=Math.min(W*.04,H*.09)+'px system-ui';ctx.fillText('#'+s.tag,W/2,H*.61);ctx.fillText(feeds.has(s.tag)?'Sin contenido asignado':'Cargando emisión…',W/2,H*.76)}
 }
}
async function boot(){
 try{
  status('Cargando Google Street View…');$('retry').hidden=true;
  await new Promise((resolve,reject)=>{
   if(window.google?.maps?.StreetViewPanorama)return resolve();
   const script=document.createElement('script');const url=new URL('https://maps.googleapis.com/maps/api/js');url.search=new URLSearchParams({key:window.ADMIRA_GOOGLE_MAPS_KEY,v:'weekly',language:'es',loading:'async',callback:'callaoMapsReady'});
   const timeout=setTimeout(()=>reject(Error('maps-timeout')),15000);window.callaoMapsReady=()=>{clearTimeout(timeout);resolve()};window.gm_authFailure=()=>{clearTimeout(timeout);status('Google Maps no permite cargar esta vista desde este dominio.');$('retry').hidden=false;reject(Error('maps-origin'))};script.onerror=()=>{clearTimeout(timeout);reject(Error('maps-load'))};script.src=url.href;script.async=true;document.head.append(script);
  });
  if(stopped)return;
  const e=inventory.entry;
  panorama=new google.maps.StreetViewPanorama($('plaza'),{pano:e.pano,pov:e.pov,zoom:e.pov.zoom,disableDefaultUI:true,linksControl:true,clickToGo:true,scrollwheel:true,showRoadLabels:false,imageDateControl:true,fullscreenControl:false,motionTracking:false,motionTrackingControl:false});
  walk=StreetWalk.create({panorama,service:new google.maps.StreetViewService(),initialPano:e.pano,homePano:e.pano,homePov:e.pov,onPanoChange:()=>{for(const panel of panels.values())panel.hidden=true},onState:state=>{
   $('date').textContent=state.date?'Fotografía: '+state.date:'';$('retry').hidden=state.status!=='error';
   if(state.status==='error')status('No se puede cargar este panorama. Reintenta o vuelve a la plaza.');else if(state.status==='loading')status('Cargando panorama…');
   else if(!tourTimer)status(state.links.length?'Plaza del Callao · arrastra para mirar y sigue las flechas para caminar.':'Vista panorámica · sin conexiones para caminar.');
   for(const id of ['screen','focus','tour','overlays'])$(id).disabled=!['ready','unavailable'].includes(state.status);
   $('home').disabled=state.status==='loading';layout();
  }});
  for(const name of ['pov_changed','zoom_changed','pano_changed','status_changed'])panorama.addListener(name,layout);
  requestAnimationFrame(paint);layout();
 }catch(error){status('No se pudo abrir Google Street View.');$('retry').hidden=false}
}
screenSelect.onchange=()=>focus(inventory.get(screenSelect.value));$('focus').onclick=()=>focus(inventory.get(screenSelect.value));
$('home').onclick=()=>{cancelTour();++focusGeneration;if(walk)jumpTo(inventory.entry.pano,inventory.entry.pov)};
$('overlays').onclick=()=>{emission=!emission;$('overlays').textContent=emission?'Ocultar emisión':'Mostrar emisión';$('overlays').setAttribute('aria-pressed',String(emission));layout()};
$('tour').onclick=()=>{
 if($('tour').getAttribute('aria-pressed')==='true')return cancelTour();
 cancelTour();const generation=tourGeneration;$('tour').setAttribute('aria-pressed','true');$('tour').textContent='Ⅱ Detener recorrido';let index=Math.max(0,inventory.all.indexOf(selected));
 async function next(){if(stopped||generation!==tourGeneration)return;const ok=await navigate(inventory.all[index]);if(generation!==tourGeneration)return;if(!ok)return cancelTour();index=(index+1)%inventory.all.length;tourTimer=setTimeout(next,9000)}next();
};
$('retry').onclick=()=>{const p=players.get(selected.tag);if(p&&['blocked','error'].includes(p.state().status))p.command({action:'play'});else if(!panorama)boot();else{jumpTo(inventory.entry.pano,inventory.entry.pov);loadFeed(selected,true)}};
$('help').onclick=()=>{const open=$('help-panel').hidden;$('help-panel').hidden=!open;$('help').setAttribute('aria-expanded',String(open))};
for(const type of ['pointerdown','wheel','keydown'])$('plaza').addEventListener(type,()=>{cancelTour();++focusGeneration},{passive:true});
addEventListener('resize',layout);
document.addEventListener('visibilitychange',()=>{if(document.hidden){cancelTour();++focusGeneration;for(const player of players.values())player.command({action:'pause'})}else for(const player of players.values())player.command({action:'play'})});
addEventListener('pagehide',()=>{stopped=true;cancelTour();++focusGeneration;walk?.dispose();for(const player of players.values())player.dispose();for(const load of loads.values())load.controller.abort()});
if(new URLSearchParams(location.search).has('cal')){
 $('calibration').hidden=false;
 $('cal-pano').value=inventory.entry.pano;
 $('cal-view').onsubmit=e=>{e.preventDefault();cancelTour();++focusGeneration;
  const pano=$('cal-pano').value.trim(),heading=Number($('cal-heading').value),pitch=Number($('cal-pitch').value),zoom=Number($('cal-zoom').value);
  if(!panorama||!walk||!pano||pano.length>250||![heading,pitch,zoom].every(Number.isFinite)||pitch< -85||pitch>85||zoom<0||zoom>5)return;
  if(panorama.getPano()!==pano)jumpTo(pano,{heading,pitch,zoom});panorama.setPov({heading,pitch});panorama.setZoom(zoom);layout();
 };
 $('mark').onclick=()=>{marking=!marking;mapping.classList.toggle('marking',marking);$('mark').textContent=marking?'Cancelar marcas':'Marcar TL → TR → BR → BL'};
 $('clear').onclick=()=>{marks=[];$('corners').textContent='';mapping.querySelectorAll('.cal-point').forEach(p=>p.remove())};
 mapping.addEventListener('click',e=>{if(!marking||!panorama)return;e.preventDefault();e.stopPropagation();
  const p=document.createElement('span');p.className='cal-point';p.style.left=e.clientX+'px';p.style.top=e.clientY+'px';mapping.append(p);
  marks.push(DoohSurfaces.unproject(e.clientX,e.clientY,panorama.getPov(),panorama.getZoom(),innerWidth,innerHeight));
  $('corners').textContent=JSON.stringify(Object.fromEntries(marks.map((p,i)=>[['tl','tr','br','bl'][i%4],p.map(n=>+n.toFixed(7))])),null,2);
  if(marks.length===4){marking=false;mapping.classList.remove('marking');$('mark').textContent='Marcar TL → TR → BR → BL'}
 },true);
}
const refreshTimer=setInterval(()=>{
 if(!stopped&&!document.hidden)for(const tag of feeds.keys()){
  const s=inventory.all.find(s=>s.tag===tag);if(s)loadFeed(s,true);
 }
},60000);
addEventListener('pagehide',()=>clearInterval(refreshTimer));
boot();
