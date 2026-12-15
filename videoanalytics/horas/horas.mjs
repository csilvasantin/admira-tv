const LABELS={person:'Personas',car:'Coches',motorcycle:'Motos',bicycle:'Bicis',scooter:'Patinetes',bus:'Autobuses',truck:'Camiones'};
const label=k=>LABELS[k]||k.charAt(0).toUpperCase()+k.slice(1);
const KNOWN=new Set(['person','car','motorcycle','bicycle','scooter','bus','truck']);
const color=k=>'var(--'+(KNOWN.has(k)?k:'other')+')';
const $=id=>document.getElementById(id);
const madridDay=at=>new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Madrid',year:'numeric',month:'2-digit',day:'2-digit'}).format(at);
const madridTime=iso=>new Intl.DateTimeFormat('es-ES',{timeZone:'Europe/Madrid',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date(iso));
const longDay=day=>new Intl.DateTimeFormat('es-ES',{timeZone:'UTC',weekday:'long',day:'numeric',month:'long',year:'numeric'}).format(new Date(day+'T12:00:00Z'));
const shift=(day,n)=>new Date(Date.parse(day+'T12:00:00Z')+n*86400000).toISOString().slice(0,10);
const VEHICULOS=['car','motorcycle','bicycle'];
let ultimo=null;
let fecha=new URLSearchParams(location.search).get('fecha')||madridDay(Date.now());
let timer=null;

function el(tag,props={},children=[]){const e=document.createElement(tag);for(const [k,v] of Object.entries(props)){if(k==='text')e.textContent=v;else if(k==='style')e.setAttribute('style',v);else e.setAttribute(k,v);}for(const c of children)e.append(c);return e;}

function render(d){
  const clases=d.clases.filter(k=>['person','car','motorcycle','bicycle'].includes(k)||d.totales[k]>0);
  $('estado').textContent=d.esHoy?(d.analisis?.estado==='analizando'?'● Analizando':d.analisis?.estado==='parado'?'Análisis parado':'Estado desconocido'):'Día cerrado';
  $('estado').className='badge'+(d.esHoy&&d.analisis?.estado==='analizando'?' live':d.esHoy&&d.analisis?.estado==='parado'?' stopped':'');
  const aviso=$('aviso');
  if(d.aviso==='analisis_parado'){const desde=d.analisis?.ultimoLatido?madridTime(d.analisis.ultimoLatido):'';aviso.textContent='⚠ Análisis de la cámara parado'+(desde?' desde '+desde:'');aviso.hidden=false;}
  else aviso.hidden=true;
  const totals=$('totals');totals.replaceChildren(el('article',{class:'total'},[el('h2',{text:'Total del día'}),el('strong',{text:String(d.totales.total)})]));
  for(const k of clases)totals.append(el('article',{style:'--c:'+color(k)},[el('h2',{text:label(k)}),el('strong',{text:String(d.totales[k]??0)})]));
  $('legend').replaceChildren(...clases.map(k=>el('li',{style:'--c:'+color(k)},[el('i'),label(k)])));
  const max=Math.max(1,...d.horas.map(h=>h.total));
  $('chart').replaceChildren(...d.horas.map(h=>{
    const stack=el('div',{class:'stack',style:'height:'+(h.total?Math.max(2,Math.round(h.total/max*100)):0)+'%',title:h.etiqueta+' · '+h.total+' pasos'});
    for(const k of clases)if(h.clases[k])stack.append(el('div',{class:'seg',style:'--c:'+color(k)+';height:'+(h.clases[k]/h.total*100)+'%'}));
    const bars=el('div',{class:'bars'},[stack]);
    const n=el('span',{class:'n',text:h.total?String(h.total):''});n.style.bottom=(h.total?Math.max(2,Math.round(h.total/max*100)):0)+'%';bars.append(n);
    return el('div',{class:'col'+(h.actual?' actual':'')},[bars,el('span',{class:'h',text:String(h.hora).padStart(2,'0')})]);
  }));
  $('chart').setAttribute('aria-label','Gráfico de pasos por hora del '+longDay(d.fecha));
  $('caption').textContent='Pasos guardados por hora de Madrid · '+longDay(d.fecha)+(d.esHoy?' · hasta las '+madridTime(d.hasta):'');
  $('head').replaceChildren(el('th',{scope:'col',text:'Hora'}),...clases.map(k=>el('th',{scope:'col',text:label(k)})),el('th',{scope:'col',text:'Total'}));
  $('rows').replaceChildren(...d.horas.map(h=>el('tr',{class:(h.actual?'actual ':'')+(h.total?'':'zero')},[
    el('td',{text:h.etiqueta+(h.actual?' · ahora':'')}),...clases.map(k=>{
      const n=h.clases[k]??0;
      if(!VEHICULOS.includes(k)||!n)return el('td',{text:String(n)});
      const td=el('td',{class:'evid'});const b=el('button',{type:'button',class:'evid-btn',text:String(n),title:'Ver evidencias de '+label(k).toLowerCase()+' a las '+h.etiqueta});
      b.addEventListener('click',()=>showEvidence(h.hora,k));td.append(b);return td;}),el('td',{text:String(h.total)})])));
  $('foot').replaceChildren(el('td',{text:'Total'}),...clases.map(k=>el('td',{text:String(d.totales[k]??0)})),el('td',{text:String(d.totales.total)}));
  ultimo=d;
  const hoy=madridDay(Date.now());
  $('day').value=d.fecha;$('day').max=hoy;$('next').disabled=d.fecha>=hoy;
}

async function load(){
  try{
    const r=await fetch('/videoanalytics/api/pasos-horas?fecha='+encodeURIComponent(fecha),{cache:'no-store'});
    const d=await r.json();
    if(!r.ok||d.ok!==true)throw new Error(d.error||'error');
    render(d);
  }catch(e){
    $('estado').textContent='No se pudieron leer los datos';$('estado').className='badge stopped';
  }
}
function go(day){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(day))return;
  fecha=day>madridDay(Date.now())?madridDay(Date.now()):day;
  evidencias=null;evidenciasFecha=null;
  const u=new URL(location.href);if(fecha===madridDay(Date.now()))u.searchParams.delete('fecha');else u.searchParams.set('fecha',fecha);history.replaceState(null,'',u);
  load();
}
$('day').addEventListener('change',e=>go(e.target.value));
$('prev').addEventListener('click',()=>go(shift(fecha,-1)));
$('next').addEventListener('click',()=>go(shift(fecha,1)));
$('today').addEventListener('click',()=>go(madridDay(Date.now())));
function schedule(){clearInterval(timer);timer=setInterval(()=>{if(!document.hidden){if(fecha!==$('day').value&&$('day').value)fecha=$('day').value;load();}},60000);}
document.addEventListener('visibilitychange',()=>{if(!document.hidden)load();});
load();schedule();

// ── Evidencias de vehículos (solo administrador) ──
const stampFull=at=>new Intl.DateTimeFormat('es-ES',{timeZone:'Europe/Madrid',day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).format(new Date(at)).replace(',','');
let evidencias=null, evidenciasFecha=null;
const objectUrls=[];
async function loadEvidenceList(){
  if(evidenciasFecha===fecha&&evidencias)return evidencias;
  const r=await fetch('/videoanalytics/api/evidencias?fecha='+encodeURIComponent(fecha),{credentials:'same-origin',cache:'no-store'});
  if(r.status===401||r.status===403){$('evidencias-login').hidden=false;throw new Error('login');}
  const d=await r.json();
  if(!r.ok||d.ok!==true)throw new Error('error');
  $('evidencias-login').hidden=true;
  evidencias=d;evidenciasFecha=fecha;
  const total=Object.values(d.vehiculos||{}).reduce((a,b)=>a+b,0);
  $('evidencias-resumen').textContent=d.items.length+' evidencias de '+total+' pasos de vehículos del día';
  return d;
}
async function showEvidence(hora,kind){
  const grid=$('evidencias-grid');
  $('evidencias-estado').textContent='Cargando evidencias…';
  grid.replaceChildren();
  for(const u of objectUrls.splice(0))URL.revokeObjectURL(u);
  try{
    const d=await loadEvidenceList();
    const items=d.items.filter(i=>i.kind===kind&&(hora===null||i.hora===hora));
    $('evidencias-estado').textContent=items.length?(label(kind)+' · '+(hora===null?'todo el día':String(hora).padStart(2,'0')+':00')+' · '+items.length+(items.length===1?' evidencia':' evidencias')):'No hay evidencias guardadas para '+(label(kind).toLowerCase())+(hora===null?' en este día':' a las '+String(hora).padStart(2,'0')+':00')+'. Las evidencias se guardan desde la publicación de esta función.';
    for(const item of items){
      const fig=el('figure',{class:'evidencia'});
      const img=el('img',{alt:label(kind)+' · '+stampFull(item.at),loading:'lazy'});
      fig.append(img,el('figcaption',{text:stampFull(item.at)+' · '+label(kind)}));
      img.addEventListener('click',()=>{$('evidencia-img').src=img.src;$('evidencia-zoom').showModal();});
      grid.append(fig);
      fetch('/videoanalytics/api/evidencias?id='+encodeURIComponent(item.id),{credentials:'same-origin',cache:'no-store'}).then(async r=>{if(r.ok){const u=URL.createObjectURL(await r.blob());objectUrls.push(u);img.src=u;}}).catch(()=>{});
    }
  }catch(e){
    $('evidencias-estado').textContent=e.message==='login'?'Evidencias protegidas: inicia sesión como administrador.':'No se pudieron leer las evidencias.';
  }
  $('evidencias').scrollIntoView({behavior:'smooth',block:'start'});
}
$('evidencia-cerrar').addEventListener('click',()=>$('evidencia-zoom').close());

// ── Volcar a Xperiencia (PortAventuraNeXT) ──
const destino='portaventuranext';
const horaCorta=ts=>new Intl.DateTimeFormat('es-ES',{timeZone:'Europe/Madrid',hour:'2-digit',minute:'2-digit'}).format(new Date(ts));
const desglose=v=>v.persona+' personas, '+v.coche+' coches, '+v.moto+' motos, '+v.bici+' bicis';
function volcadoTexto(v){
  if(!v)return 'Todavía no hay ningún volcado a PortAventuraNeXT.';
  return 'Último volcado a PortAventuraNeXT: '+stampFull(v.ts)+' · día '+v.fecha.split('-').reverse().join('/')+' · '+v.persona+' personas → FerrariLand · '+(v.coche+v.moto+v.bici)+' vehículos → P. Admira ('+v.coche+' coches, '+v.moto+' motos, '+v.bici+' bicis)';
}
// Seguimiento del volcado recién enviado (Carlos, 15-12-2026): «Enviado» y después «Recibido por PortAventuraNeXT»
// cuando el proxy del mapa 3D confirma que ha leído ese volcado. Si no llega, o si no llevaba gente, se avisa.
const ESPERA_ACUSE_MS=150000;
let seguimiento=null;
function pintarSeguimiento(v){
  const est=$('volcado-estado'), s=seguimiento;
  if(!s)return false;
  const enviado='Enviado · '+horaCorta(s.volcado.ts)+' · '+desglose(s.volcado)+'. ';
  if(s.volcado.persona===0){
    est.textContent='⚠ Enviado · '+horaCorta(s.volcado.ts)+' · el volcado lleva 0 personas de la Sneaker Xperience, así que FerrariLand no recibirá paseantes.'+(s.volcado.coche+s.volcado.moto+s.volcado.bici?' P. Admira sí recibe '+(s.volcado.coche+s.volcado.moto+s.volcado.bici)+' vehículos.':'')+'';
    est.dataset.estado='error';seguimiento=null;return true;
  }
  // El mismo volcado: por id y, si faltara el id en alguna de las dos respuestas, por su hora exacta.
  const mismo=!!v&&((s.volcado.id!=null&&v.id!=null)?Number(v.id)===Number(s.volcado.id):v.ts===s.volcado.ts);
  if(mismo&&v.recibido){
    est.textContent='✓ Recibido por PortAventuraNeXT · '+horaCorta(v.recibido)+' · '+desglose(v)+' · datos de los paseantes por delante de la Sneaker Xperience.';
    est.dataset.estado='recibido';seguimiento=null;return true;
  }
  if(Date.now()-s.desde>ESPERA_ACUSE_MS){
    est.textContent='⚠ '+enviado+'PortAventuraNeXT no ha confirmado la lectura en '+Math.round(ESPERA_ACUSE_MS/1000)+' s. Comprueba que el mapa 3D de PortAventuraNeXT esté abierto (es quien lee el volcado) y vuelve a volcar.';
    est.dataset.estado='error';seguimiento=null;return true;
  }
  est.textContent=enviado+'Esperando confirmación de PortAventuraNeXT…';
  est.dataset.estado='enviado';
  return true;
}
async function loadVolcado(){
  try{
    const r=await fetch('/videoanalytics/api/volcado?destino='+destino,{cache:'no-store'});
    const d=await r.json();
    if(!r.ok||d.ok!==true)throw new Error('error');
    if(seguimiento){pintarSeguimiento(d.volcado);return;}
    if(!$('volcado-estado').dataset.aviso)$('volcado-estado').textContent=volcadoTexto(d.volcado)+(d.volcado?.recibido?' · recibido por PortAventuraNeXT a las '+horaCorta(d.volcado.recibido):'');
  }catch{if(!seguimiento)$('volcado-estado').textContent='No se pudo leer el último volcado.';}
}
$('volcar').addEventListener('click',async()=>{
  const b=$('volcar');b.disabled=true;
  const est=$('volcado-estado');delete est.dataset.aviso;delete est.dataset.estado;seguimiento=null;
  try{
    const body={fecha,destino};
    if(ultimo&&ultimo.fecha===fecha)Object.assign(body,{persona:ultimo.totales.person||0,coche:ultimo.totales.car||0,moto:ultimo.totales.motorcycle||0,bici:ultimo.totales.bicycle||0});
    const r=await fetch('/videoanalytics/api/volcado',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
    const d=await r.json().catch(()=>({}));
    if(r.status===401||r.status===403){est.textContent='Para volcar necesitas iniciar sesión como administrador de Admira.tv.';est.dataset.aviso='1';}
    else if(!r.ok||d.ok!==true){est.textContent='No se pudo registrar el volcado.';est.dataset.aviso='1';}
    else{
      est.dataset.aviso='1';
      seguimiento={volcado:d.volcado,desde:Date.now()};
      pintarSeguimiento(null);
      loadVolcado(); // primera comprobación inmediata: el mapa suele confirmar en pocos segundos
      const sondeo=setInterval(async()=>{if(!seguimiento){clearInterval(sondeo);return;}await loadVolcado();if(!seguimiento)clearInterval(sondeo);},5000);
    }
  }catch{est.textContent='No se pudo registrar el volcado.';est.dataset.aviso='1';}
  finally{b.disabled=false;}
});
loadVolcado();setInterval(()=>{if(!document.hidden)loadVolcado();},60000);

// «Poner todo en marcha» desde la demo Win95 de Zapatillas (Carlos, 15-12-2026): con ?volcar=1 se pulsa
// «Volcar a Xperiencia» una sola vez, en cuanto están los recuentos del día, con la misma sesión de administrador.
if(new URLSearchParams(location.search).get('volcar')==='1'){
  const esperar=setInterval(()=>{if(!ultimo)return;clearInterval(esperar);const u=new URL(location.href);u.searchParams.delete('volcar');history.replaceState(null,'',u);$('volcar').click();},250);
  setTimeout(()=>clearInterval(esperar),20000);
}
