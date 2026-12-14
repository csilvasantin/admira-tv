const LABELS={person:'Personas',car:'Coches',motorcycle:'Motos',bicycle:'Bicis',scooter:'Patinetes',bus:'Autobuses',truck:'Camiones'};
const label=k=>LABELS[k]||k.charAt(0).toUpperCase()+k.slice(1);
const KNOWN=new Set(['person','car','motorcycle','bicycle','scooter','bus','truck']);
const color=k=>'var(--'+(KNOWN.has(k)?k:'other')+')';
const $=id=>document.getElementById(id);
const madridDay=at=>new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Madrid',year:'numeric',month:'2-digit',day:'2-digit'}).format(at);
const madridTime=iso=>new Intl.DateTimeFormat('es-ES',{timeZone:'Europe/Madrid',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date(iso));
const longDay=day=>new Intl.DateTimeFormat('es-ES',{timeZone:'UTC',weekday:'long',day:'numeric',month:'long',year:'numeric'}).format(new Date(day+'T12:00:00Z'));
const shift=(day,n)=>new Date(Date.parse(day+'T12:00:00Z')+n*86400000).toISOString().slice(0,10);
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
    el('td',{text:h.etiqueta+(h.actual?' · ahora':'')}),...clases.map(k=>el('td',{text:String(h.clases[k]??0)})),el('td',{text:String(h.total)})])));
  $('foot').replaceChildren(el('td',{text:'Total'}),...clases.map(k=>el('td',{text:String(d.totales[k]??0)})),el('td',{text:String(d.totales.total)}));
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
