// Capa de «último fotograma» para el directo del hub (Carlos, 14-12-2026: la pantalla parpadeaba en negro).
// Mientras el <video> se vacía, espera datos o se vuelve a enganchar, se pinta encima el último fotograma bueno.
export function installLastFrameGuard(video,{document=video.ownerDocument}={}){
  const overlay=document.createElement('canvas');
  overlay.id='scene-freeze';overlay.setAttribute('aria-hidden','true');
  Object.assign(overlay.style,{position:'absolute',pointerEvents:'none',display:'none',zIndex:'1'});
  const parent=video.parentElement;
  parent?.insertBefore(overlay,video.nextSibling);
  let have=false,visible=false,timer=0,shown=0;
  const ctx=overlay.getContext('2d');
  function capture(){
    if(video.readyState<2||!video.videoWidth||video.seeking)return false;
    try{
      if(overlay.width!==video.videoWidth||overlay.height!==video.videoHeight){overlay.width=video.videoWidth;overlay.height=video.videoHeight;}
      ctx.drawImage(video,0,0);have=true;return true;
    }catch{return false;}
  }
  function place(){
    const s=overlay.style;
    s.left=video.offsetLeft+'px';s.top=video.offsetTop+'px';s.width=video.offsetWidth+'px';s.height=video.offsetHeight+'px';
  }
  function show(){
    if(!have||visible)return;
    place();overlay.style.display='block';visible=true;shown++;
  }
  function hide(){if(!visible)return;overlay.style.display='none';visible=false;}
  function gap(){if(visible)return;capture();show();}
  function back(){if(video.readyState>=2&&!video.paused&&!video.seeking){hide();capture();}}
  video.addEventListener('emptied',gap);
  video.addEventListener('loadstart',()=>{if(have&&video.readyState<2)gap();});
  for(const e of ['waiting','stalled'])video.addEventListener(e,()=>{if(video.readyState<3)gap();});
  for(const e of ['playing','canplay','timeupdate','seeked'])video.addEventListener(e,back);
  const tick=()=>{if(!visible)capture();timer=setTimeout(tick,200);};
  tick();
  return {overlay,capture,show,hide,
    get visible(){return visible;},get shown(){return shown;},get have(){return have;},
    destroy(){clearTimeout(timer);hide();overlay.remove();}};
}
