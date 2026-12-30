(function(){
  'use strict';
  const $=id=>document.getElementById(id);
  const words={
    es:{title:'Pong · Telemetría de pantalla',refresh:'Actualizar',demo:'Ver simulación',live:'Volver a datos reales',note:'Último informe enviado por cada player. Un previo o un virtual nunca confirma la pantalla física. Actualización cada 15 segundos.',privacy:'Sin cámara, imágenes ni datos personales. Es un autoinforme del software: no prueba que el panel esté encendido ni autentica el dispositivo. Un informe pierde vigencia tras 90 segundos.',heads:['Pantalla','Versión cargada','Modo','Último informe','Estado'],missing:'Sin informe',fresh:'Reciente',stale:'Antiguo',error:'No se pudo leer la telemetría. No se muestran datos antiguos como actuales.',login:'Inicia sesión con permiso de player',loading:'Consultando…',sim:'SIMULACIÓN · datos de ejemplo; no confirman ningún dispositivo.',updated:'Datos reales consultados',preview:'Previo separado',modes:{playlist:'Playlist',previo:'Previo',pong:'Pong parcial','pong-completo':'Pong · partida completa',cartela:'Cartela',anuncio:'Anuncio',unknown:'Desconocido'}},
    en:{title:'Pong · Screen telemetry',refresh:'Refresh',demo:'View simulation',live:'Back to live data',note:'Latest report sent by each player. A preview or virtual screen never confirms the physical screen. Refreshes every 15 seconds.',privacy:'No camera, images or personal data. This is a software self-report: it does not prove that the panel is powered on or authenticate the device. Reports become stale after 90 seconds.',heads:['Screen','Loaded version','Mode','Last report','Status'],missing:'No report',fresh:'Recent',stale:'Stale',error:'Could not read telemetry. Old data is not displayed as current.',login:'Sign in with player permission',loading:'Loading…',sim:'SIMULATION · sample data; does not confirm any device.',updated:'Live data checked',preview:'Separate preview',modes:{playlist:'Playlist',previo:'Preview',pong:'Partial Pong','pong-completo':'Pong · full match',cartela:'Brand card',anuncio:'Advertisement',unknown:'Unknown'}}
  };
  let lang=new URLSearchParams(location.search).get('lang')==='en'?'en':'es', simulated=false, data=null, generation=0, failed=false;
  const ids=[['p7-mupi','Philips 07'],['admiranext05-b','05V'],['admiranext01-b','01V']];
  function t(){return words[lang];}
  function td(row,text,cls){const cell=document.createElement('td');cell.textContent=text;if(cls)cell.className=cls;row.appendChild(cell);}
  function render(){
    document.documentElement.lang=lang;$('lang').value=lang;
    for(const k of ['title','refresh','note','privacy','login']) $(k).textContent=t()[k];
    $('demo').textContent=t()[simulated?'live':'demo'];
    const selected=simulated&&data?.screens?.['p7-mupi']?.mode||'pong-completo';$('mode').hidden=!simulated;$('mode').replaceChildren();
    for(const mode of ['playlist','previo','pong-completo','cartela','anuncio']){const o=document.createElement('option');o.value=mode;o.textContent=t().modes[mode];$('mode').appendChild(o);}$('mode').value=selected;
    $('head').replaceChildren();
    const head=document.createElement('tr');t().heads.forEach(h=>{const el=document.createElement('th');el.textContent=h;head.appendChild(el);});$('head').appendChild(head);
    $('rows').replaceChildren();
    if(failed&&!simulated){$('status').textContent=t().error;return;}
    ids.forEach(([id,label])=>{
      const rec=data?.screens?.[id], row=document.createElement('tr');td(row,label);
      td(row,rec?.version||'—');td(row,rec?t().modes[rec.mode]||t().modes.unknown:'—');
      td(row,rec?new Date(rec.at).toLocaleString(lang==='es'?'es-ES':'en-GB'):'—');
      const fresh=rec&&Date.now()-rec.at<=90000;
      td(row,rec?t()[fresh?'fresh':'stale']:t().missing,fresh?'fresh':'stale');$('rows').appendChild(row);
      const preview=data?.previews?.[id];if(preview){const r=document.createElement('tr');td(r,label+' · '+t().preview);td(r,preview.version);td(r,t().modes.previo);td(r,new Date(preview.at).toLocaleString(lang));td(r,t().preview);$('rows').appendChild(r);}
    });
    $('status').textContent=simulated?t().sim:(data?t().updated:t().loading);
  }
  async function load(){
    if(simulated)return;const ticket=++generation;
    try{
      const r=await fetch('/api/pong-telemetry?read=1',{credentials:'same-origin',cache:'no-store'});
      if(ticket!==generation)return;
      if(!r.ok){$('login').hidden=!(r.status===401||r.status===403);throw Error('access');}
      const d=await r.json();if(ticket!==generation)return;if(!d.ok)throw Error('report');data=d;failed=false;$('login').hidden=true;
    }catch(_){if(ticket!==generation)return;data=null;failed=true;}
    render();
  }
  $('lang').onchange=()=>{lang=$('lang').value;render();};
  $('refresh').onclick=load;
  $('mode').onchange=()=>{if(simulated&&data){data.screens['p7-mupi'].mode=$('mode').value;render();}};
  $('demo').onclick=()=>{
    generation++;simulated=!simulated;data=null;failed=false;$('login').hidden=true;
    if(simulated){const now=Date.now();data={screens:{'p7-mupi':{version:'v.30.12.2026.demo',mode:'pong-completo',at:now},'admiranext05-b':{version:'v.30.12.2026.demo',mode:'anuncio',at:now-120000}}};render();}
    else{render();load();}
  };
  render();load();setInterval(()=>{if(!simulated)load();else render();},15000);
})();
