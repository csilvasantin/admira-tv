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
  let hls=null, destroyed=false, recoveries=0;
  const control={
    kind:'hub',
    get recoveries(){return recoveries;},
    destroy(){destroyed=true;try{hls?.destroy();}catch{}hls=null;video.removeAttribute('src');try{video.load();}catch{}},
    reload(){if(destroyed)return;recoveries++;if(hls){try{hls.destroy();}catch{}hls=null;}start();},
  };
  function start(){
    if(destroyed)return;
    if(Hls?.isSupported?.()){
      hls=new Hls({liveSyncDurationCount:3,liveMaxLatencyDurationCount:8,maxBufferLength:10,backBufferLength:0,manifestLoadingMaxRetry:6,levelLoadingMaxRetry:6,fragLoadingMaxRetry:6});
      hls.on(Hls.Events.MANIFEST_PARSED,()=>{video.play().then(onReady).catch(()=>{});});
      hls.on(Hls.Events.ERROR,(_e,data)=>{
        if(!data?.fatal||destroyed)return;
        if(data.type===Hls.ErrorTypes.MEDIA_ERROR){try{hls.recoverMediaError();return;}catch{}}
        onFatal(data);
      });
      hls.loadSource(HUB_MASTER);
      hls.attachMedia(video);
    }else if(video.canPlayType('application/vnd.apple.mpegurl')){
      video.src=HUB_MASTER;
      video.play().then(onReady).catch(()=>{});
    }else onFatal({type:'unsupported'});
  }
  control.start=start;
  start();
  return control;
}
