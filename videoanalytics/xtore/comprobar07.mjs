const b=document.querySelector('button'),p=document.querySelector('p');
const valid=()=>Date.now()<Date.parse('2026-12-11T10:52:00Z')&&window.top===window;
const auth=await fetch('/auth/session?project=digitalsignage-player').then(r=>r.json());
if(valid()&&auth.allowed&&auth.role==='owner'){
  b.disabled=false;
  p.textContent='Listo';
  b.onclick=async()=>{
    if(!valid())return;
    b.disabled=true;
    const r=await fetch('/api/audiencia-virtual',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({screen:'xtore-virtual-zapatillas',kind:'car'})});
    const d=await r.json().catch(()=>({}));
    p.textContent=JSON.stringify([r.status,d.error,d.relayed,d.status]);
  };
}else p.textContent='No disponible';
