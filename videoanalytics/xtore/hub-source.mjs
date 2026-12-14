import {installLastFrameGuard} from './last-frame.mjs';
// Puerta Cam directa desde el hub de Digital Twin, a través del proxy de admira.tv (Carlos / Agus, 14-12-2026).
// El navegador solo conoce rutas propias de admira.tv: la URL firmada del hub se queda en el servidor.
export const HUB_MASTER='/videoanalytics/api/camara-puerta/index.m3u8';
export const HUB_STATUS='/videoanalytics/api/camara-puerta/estado';
export const HUB_PRESET_KEY='admira.xtore.hub.calibration.v1';
// El flujo del hub es la cámara completa (1280×720): sin encuadre guardado se analiza todo el fotograma.
export const HUB_DEFAULT_ROI=Object.freeze([0,0,1,1]);

export function wantsHubSource(params){
  const fuente=String(params?.get?.('fuente')||'').toLowerCase();
  return !(fuente==='pestana'||fuente==='pestaña'||fuente==='tab');
}

let hlsLoader=null;
export function loadHls(importer=()=>import('./hls.light.min.mjs')){
  if(!hlsLoader)hlsLoader=importer().then(m=>m.default||m.Hls||m).catch(error=>{hlsLoader=null;throw error;});
  return hlsLoader;
}

// ¿Puede esta sesión usar el hub? 200 = sí. 401/403 = sin sesión admin (se usa la pestaña como hasta ahora).
export async function hubAvailable(fetchImpl=(...a)=>fetch(...a)){
  try{
    const r=await fetchImpl(HUB_STATUS,{credentials:'same-origin',cache:'no-store',signal:AbortSignal.timeout(10000)});
    if(r.ok)return {ok:true,status:r.status};
    return {ok:false,status:r.status};
  }catch{return {ok:false,status:0};}
}

// Conecta el <video> al HLS del proxy. Devuelve un control con destroy() y estado.
export async function attachHubStream(video,{Hls,onFatal=()=>{},onReady=()=>{}}={}){
  video.srcObject=null;
  video.muted=true;video.playsInline=true;
  let hls=null, destroyed=false, recoveries=0, softRecoveries=0, watchdog=0, lastTime=-1, lastProgress=Date.now();
  // El último fotograma bueno se queda visible mientras el vídeo se vacía o recarga: nunca negro.
  const freeze=installLastFrameGuard(video);
  const control={
    kind:'hub',
    get recoveries(){return recoveries;},
    get softRecoveries(){return softRecoveries;},
    get freeze(){return freeze;},
    destroy(){destroyed=true;clearTimeout(watchdog);watchdog=0;try{hls?.destroy();}catch{}hls=null;freeze.destroy();video.removeAttribute('src');try{video.load();}catch{}},
    // Recarga completa: solo cuando la recuperación suave no basta. El fotograma congelado tapa el hueco.
    reload(){if(destroyed)return;recoveries++;freeze.capture();freeze.show();if(hls){try{hls.destroy();}catch{}hls=null;}start();},
    // Recuperación sin destruir el MediaSource: el vídeo conserva su imagen mientras vuelven los datos.
    recover(){
      if(destroyed)return false;
      if(!hls){control.reload();return false;}
      softRecoveries++;
      try{freeze.capture();hls.startLoad(-1);video.play().catch(()=>{});return true;}catch{control.reload();return false;}
    },
  };
  function start(){
    if(destroyed)return;
    if(Hls?.isSupported?.()){
      // Colchón mayor y baja latencia desactivada: menos cortes por tirones de red o cambio de lista.
      hls=new Hls({lowLatencyMode:false,liveSyncDurationCount:4,liveMaxLatencyDurationCount:12,maxBufferLength:20,maxMaxBufferLength:60,backBufferLength:10,manifestLoadingMaxRetry:6,levelLoadingMaxRetry:8,fragLoadingMaxRetry:8,fragLoadingRetryDelay:500});
      hls.on(Hls.Events.MANIFEST_PARSED,()=>{video.play().then(onReady).catch(()=>{});});
      hls.on(Hls.Events.FRAG_BUFFERED,()=>{softRecoveries=0;});
      hls.on(Hls.Events.ERROR,(_e,data)=>{
        if(!data?.fatal||destroyed)return;
        if(data.type===Hls.ErrorTypes.MEDIA_ERROR){try{hls.recoverMediaError();return;}catch{}}
        // Error de red fatal: se reintenta la carga sin vaciar el vídeo; si no se recupera, el vigilante recarga.
        if(data.type===Hls.ErrorTypes.NETWORK_ERROR&&softRecoveries<3){control.recover();return;}
        onFatal(data);
      });
      hls.loadSource(HUB_MASTER);
      hls.attachMedia(video);
    }else if(video.canPlayType('application/vnd.apple.mpegurl')){
      video.src=HUB_MASTER;
      video.play().then(onReady).catch(()=>{});
    }else onFatal({type:'unsupported'});
    if(!watchdog)watch();
  }
  // Vigilante: si el directo lleva 12 s sin avanzar (lista caducada, sesión cortada), se recarga tapando con el último fotograma.
  function watch(){
    if(destroyed)return;
    const t=video.currentTime;
    if(t!==lastTime&&video.readyState>=2&&!video.paused){lastTime=t;lastProgress=Date.now();}
    else if(Date.now()-lastProgress>12000&&!video.paused){lastProgress=Date.now();control.reload();}
    watchdog=setTimeout(watch,3000);
  }
  control.start=start;
  start();
  return control;
}
