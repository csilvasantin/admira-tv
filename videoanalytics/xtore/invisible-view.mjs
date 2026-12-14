// «Modo invisible» (Carlos, 14-12-2026): las personas se vuelven transparentes y se ve el fondo a través de ellas.
// Reutiliza el fondo temporal de «H · Ocultar personas» (clean-street.mjs, 12-09-2026): la vista limpia se calcula
// sobre la zona analizada y aquí se proyecta sobre el escenario completo, encima del vídeo en directo.
// Mismo estilo que Modo Depredador y excluyente con él.
export function installInvisibleView({document,onToggle=()=>{}}){
  const $=id=>document.getElementById(id);
  const button=$('invisible-toggle'),canvas=$('invisible-view'),stage=$('stage'),scene=$('scene'),roiBox=$('roi'),clean=$('clean-preview');
  let enabled=false;
  function setEnabled(value){
    value=!!value;
    if(value===enabled)return;
    enabled=value;
    button.setAttribute('aria-pressed',String(enabled));
    stage.classList.toggle('invisible-active',enabled);
    canvas.hidden=!enabled;
    if(!enabled){canvas.width=1;canvas.height=1;}
    onToggle(enabled);
  }
  button.addEventListener('click',()=>setEnabled(!enabled));
  // Pinta el fotograma actual con las personas sustituidas por el fondo aprendido.
  function render(){
    if(!enabled)return;
    const w=stage.clientWidth,h=stage.clientHeight;
    if(!w||!h||scene.readyState<2||!scene.videoWidth)return;
    if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;}
    const c=canvas.getContext('2d');
    c.drawImage(scene,0,0,w,h);
    // Solo se usa la vista limpia si tiene un fotograma reciente; si no (esperando, caducado), se ve el directo tal cual.
    const fresh=/fondo temporal|zona tapada|fondo reiniciado/.test($('clean-status')?.textContent||'');
    if(fresh&&!clean.hidden&&clean.width>1&&clean.height>1){
      const x=roiBox.offsetLeft,y=roiBox.offsetTop,rw=roiBox.offsetWidth,rh=roiBox.offsetHeight;
      if(rw>0&&rh>0)c.drawImage(clean,x,y,rw,rh);
    }
  }
  return {get enabled(){return enabled;},setEnabled,render};
}
