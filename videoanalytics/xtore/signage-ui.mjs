import {SignageBridge,playerURL} from './signage.mjs?v=mute-default-1';
import {PlayerDataBridge} from './player-data.mjs';
import {PlayerAudioBridge} from './player-audio.mjs';
import {XTORE_VIRTUAL_SCREEN} from './virtual-player.mjs';
import {BusFollower} from './bus-follower.mjs?v=sincro07-1';
// FLT-100400: publica SOLO la categoría en el bus del player virtual para los equipos emparejados.
// Mismo origen y sesión del portal; sin sesión válida el relé responde 401 y el player local sigue igual.
// Live observations are short lived. Avoid the browser's keepalive quota
// and never resend a superseded observation or an expired presence.
export function makeAudienceRelay(send,report){
  let revision=0;
  return async kind=>{
    const current=++revision;
    const start=Date.now();
    for(let attempt=0;attempt<2;attempt++){
      try{
        const r=await send('/api/audiencia-virtual',{method:'POST',credentials:'same-origin',
          signal:AbortSignal.timeout(800),headers:{'content-type':'application/json'},
          body:JSON.stringify({screen:XTORE_VIRTUAL_SCREEN,kind})});
        if(current!==revision)return;
        if(!r.ok&&r.status<500){report('Bus Xtore HTTP '+r.status);return;}
        if(r.ok){
          const d=await r.json();
          if(current!==revision)return;
          if(d.ok&&(kind==='none'||d.relayed===true)){
            report(kind==='none'?'':'Bus Xtore conectado');
            return;
          }
        }
      }catch{}
      if(current!==revision)return;
      if(kind==='none'||Date.now()-start>450)break;
    }
    report('Bus Xtore sin confirmar');
  };
}
const LABEL={none:'Bucle general',person:'Persona',car:'Coche',motorcycle:'Moto',bicycle:'Bici'};
export function installSignageUI({document,window,onMirror=()=>{},onStop=()=>{}}){
  const $=id=>document.getElementById(id);
  const relayAudience=makeAudienceRelay((url,options)=>window.fetch(url,options),text=>{
    const status=$('signage-relay');
    if(status)status.textContent=text;
  });
  let iframe=null,bridge=null,dataBridge=null,eligible=false,analysisEnabled=false,emissionTimer=0,emissionSeen=false,emissionDelayed=false,mediaReported=false,manuallyOff=false,failed=false;
  let manualAllowed=true,manualTestActive=false,audioBridge=null,playerMuted=true,audioPending=false;
  // Sincro con la Philips07: sin análisis en esta página, el Mupi sigue el bus del analizador 24/7.
  let follower=null,manualUntil=0,followUsed=false,followerDisabled=false;
  let playback=null,playbackAt=0,playbackProgressAt=0,audioBlocked=false;
  let autoRecoverTimer=0,autoRecoverCount=0;
  const MAX_AUTO_RECOVER=3;
  // Por defecto arranca muteado en carga y recarga (Carlos, 22-dic-2026); el usuario puede activar el sonido manualmente.
  function controls(){
    $('start-signage').disabled=!eligible||!!iframe;$('stop-signage').disabled=!iframe;
    $('mute-signage').disabled=!eligible||!iframe||!bridge?.ready||audioPending;
    $('mute-signage').textContent=audioPending?'Cambiando sonido…':playerMuted?'🔊 Activar sonido':'🔇 Silenciar player';
    $('mute-signage').setAttribute('aria-pressed',String(playerMuted));
    for(const kind of ['person','car','motorcycle','bicycle','none'])$(`test-${kind}`).disabled=!eligible||!bridge?.ready||!manualAllowed;
    syncFollower();
  }
  function followStatus(text){const el=$('signage-relay');if(el)el.textContent=text;}
  // If anything fails while this page follows the bus, fall back to the previous behaviour (loop, no
  // following) and restart the player once, instead of leaving it «detenido por error».
  function followFallback(message){
    if(!followUsed||followerDisabled)return false;
    followerDisabled=true;failed=false;
    try{console.warn('[Xtore] Sincro Philips07 desactivada en esta página:',message);}catch{}
    stop('Sincro con la Philips07 desactivada en esta página ('+message+'). El player sigue con su bucle.');
    setTimeout(()=>{if(!manuallyOff&&eligible&&!iframe)start();},1500);
    followStatus('Sincro Philips07 desactivada en esta página · bucle normal');
    return true;
  }
  function syncFollower(){
    const should=!followerDisabled&&!!iframe&&!!bridge?.ready&&eligible&&!analysisEnabled&&!document.hidden;
    if(should&&!follower){
      follower=new BusFollower({fetch:(url,options)=>window.fetch(url,options),onKind:(kind,info)=>{
        if(!bridge?.ready||analysisEnabled||Date.now()<manualUntil)return;
        bridge.follow(kind);
        followStatus(kind==='none'?'Sincro Philips07 · bucle (sin detección en el bus)':'Sincro Philips07 · '+LABEL[kind]+(info?.renew?'':' · nuevo evento del bus'));
      },onState:state=>{if(!state.ok&&state.fails===5)followStatus('Sincro Philips07 · bus sin respuesta, reintentando');}});
      followUsed=true;follower.start();followStatus('Sincro Philips07 · siguiendo el bus del analizador');
    }else if(!should&&follower){
      const f=follower;follower=null;
      // Analysis on this page takes over: do not neutralise its own orders.
      if(analysisEnabled)f.onKind=()=>{};
      f.stop();
    }
  }
  function scheduleAutoRecover(message){
    if(manuallyOff||!eligible||autoRecoverCount>=MAX_AUTO_RECOVER)return false;
    autoRecoverCount+=1;failed=false;
    const delay=2000*autoRecoverCount;
    stop(`${message} Reintentando automáticamente (${autoRecoverCount}/${MAX_AUTO_RECOVER})…`);
    autoRecoverTimer=setTimeout(()=>{autoRecoverTimer=0;if(!manuallyOff&&eligible&&!iframe)start();},delay);
    return true;
  }
  function stop(message='Player en pausa mientras la pestaña está oculta. Al volver se reanuda la música; el análisis solo se recupera si estaba activo y vuelve vídeo válido.'){
    clearTimeout(autoRecoverTimer);autoRecoverTimer=0;
    playback=null;playbackAt=0;playbackProgressAt=0;audioBlocked=false;
    if(follower){const f=follower;follower=null;f.onKind=()=>{};f.stop();}
    onStop();clearTimeout(emissionTimer);bridge?.stop();bridge=null;dataBridge?.stop();dataBridge=null;audioBridge?.stop();audioBridge=null;audioPending=false;manualTestActive=false;
    if(iframe){iframe.remove();iframe=null;}
    $('signage-idle-label').textContent=failed?'Player detenido por error':manuallyOff?'Player apagado':'Player en espera';
    $('signage-idle').hidden=false;$('signage-status').textContent=message;controls();
    $('signage-media').textContent='Sin emisión activa';
    $('signage-command').textContent='Canal de órdenes cerrado';
    $('signage-audio').textContent='';
  }
  function start(){
    if(!eligible||iframe)return;
    followUsed=false;
    iframe=document.createElement('iframe');
    iframe.title='Player virtual Xtore · música y cartelería condicionada';
    // Opaque origin even when Xtore is on admira.tv. No parent DOM, cookies or
    // shared localStorage access; the player must tolerate unavailable storage.
    iframe.setAttribute('sandbox','allow-scripts');
    iframe.setAttribute('allow',"autoplay; camera 'none'; microphone 'none'; geolocation 'none'");
    iframe.referrerPolicy='no-referrer';iframe.tabIndex=0;
    const loadingFrame=iframe;let loaded=false;
    iframe.addEventListener('load',()=>{
      if(iframe!==loadingFrame)return;
      if(loaded){if(followFallback('el player intentó navegar'))return;failed=true;stop('El player intentó navegar. Se ha cerrado su canal de órdenes.');return;}loaded=true;
    });
    const src=new URL(playerURL(XTORE_VIRTUAL_SCREEN,window.location?.origin));
    src.searchParams.set('muted',playerMuted?'1':'0');
    // Modo prueba de sincro (apagado por defecto): el mismo ?xtoreSyncDebug=1 de esta página pasa al Mupi.
    try{if(/^(1|on|true)$/i.test(new URLSearchParams(window.location?.search||'').get('xtoreSyncDebug')||''))src.searchParams.set('xtoreSyncDebug','1');}catch{}
    iframe.src=src.href;
    $('signage').append(iframe);$('signage-idle').hidden=true;
    dataBridge=new PlayerDataBridge({target:iframe.contentWindow});
    audioBridge=new PlayerAudioBridge({target:iframe.contentWindow,onState:state=>{
      audioPending=state.pending;
      if(typeof state.muted==='boolean'){
        playerMuted=state.muted;
      }
      $('signage-audio').textContent=state.error|| (state.pending?'Aplicando cambio de sonido…':playerMuted?'Player silenciado.':'Silencio desactivado en el player.');
      controls();
    }});
    emissionSeen=false;emissionDelayed=false;mediaReported=false;
    // Slow media is not a dead command channel. Keep the same player alive so
    // catalogue retries can recover; only actual media may confirm playback.
    emissionTimer=setTimeout(()=>{if(!emissionSeen){emissionDelayed=true;$('signage-status').textContent='Carga demorada · sin emisión confirmada. Reintentando sin apagar el player.';}},30000);
    bridge=new SignageBridge({target:iframe.contentWindow,relay:relayAudience,onFailure:message=>{if(followFallback(message))return;if(scheduleAutoRecover(message))return;failed=true;stop(message);},onState:state=>{
        if(state.type==='follow-rejected'){followStatus('Sincro Philips07 · el player no aceptó '+(LABEL[state.kind]||state.kind)+' · sigue su emisión');return;}
        if(state.type!=='ack')audioBlocked=state.phase==='audio-blocked';
        if(state.type==='ack'){
          autoRecoverCount=0;
          $('signage-command').textContent=`${LABEL[state.kind]} · orden aceptada${state.kind==='none'?'':analysisEnabled?', presencia o cola de salida':follower&&Date.now()>=manualUntil?', decisión del bus del analizador (la misma que la Philips07)':', prueba manual de 6 s'}. No confirma una creatividad concreta.`;
          // An ACK is control-plane evidence, not a new playback event. The
          // neutral ACK after pause/expiry must not erase confirmed playback.
          if(!mediaReported&&!emissionDelayed)$('signage-status').textContent='Canal conectado · esperando emisión';
        }else if(state.phase==='playlist-unavailable'){
          mediaReported=true;clearTimeout(emissionTimer);
          $('signage-status').textContent='Playlist no disponible · reintentando consulta';
          $('signage-media').textContent='No se ha podido comprobar si hay una playlist asociada. Se consulta de nuevo cada 30 s; un fallo de red no significa playlist vacía.';
        }else if(state.phase==='playlist-empty'){
          mediaReported=true;clearTimeout(emissionTimer);
          $('signage-status').textContent=state.musicSource==='playlist'?'Playlist asociada sin medios reproducibles':'Sin contenidos reproducibles con #musica';
          $('signage-media').textContent='Se reintenta la consulta. Sin playlist asociada se usan los cinco últimos audios o vídeos musicales de Pixeria con #musica; nunca se amplía a otros temas.';
        }else if(state.phase==='audio-blocked'){
          mediaReported=true;clearTimeout(emissionTimer);
          $('signage-status').textContent='Sonido pendiente de permiso del navegador';
          $('signage-media').textContent='Pulsa el botón de sonido dentro del player virtual. La pista espera: no avanza mientras el navegador bloquea el audio.';
        }else if(state.phase==='selected'){
          mediaReported=true;
          $('signage-status').textContent='Cargando contenido · emisión pendiente';
          $('signage-media').textContent='Pieza seleccionada; todavía no confirma reproducción ni carga.';
        }else{
          mediaReported=true;
          emissionSeen=true;clearTimeout(emissionTimer);
          $('signage-status').textContent=`${state.loop?(state.music?(state.musicSource==='pixeria-musica'?'Pixeria #musica · últimos 5':'Playlist musical asociada'):'Bucle general'):'Contenido condicionado'} · ${state.phase==='playing'?'reproduciendo':state.phase==='poster-loaded'?'miniatura de respaldo':'interactivo cargado'}`;
          $('signage-media').textContent=state.phase==='playing'?(state.mediaType==='audio'?(state.muted===true||state.volume===0?'Audio iniciado en silencio.':'Audio iniciado por el navegador; no confirma el volumen de los altavoces del equipo.'):'El player confirma vídeo/audio iniciado o imagen cargada.'):state.phase==='poster-loaded'?'Miniatura cargada; este vídeo no ha confirmado reproducción.':'Evento de carga del interactivo recibido; no confirma contenido visible ni reproducción interna.';
        }
        controls();
      }});
    $('signage-status').textContent='Cargando player · comprobando canal de órdenes…';
    $('signage-media').textContent='Sin confirmación de emisión';
    $('signage-command').textContent='Comprobando canal de órdenes…';
    bridge.start();controls();
  }
  $('start-signage').addEventListener('click',()=>{manuallyOff=false;failed=false;autoRecoverCount=0;clearTimeout(autoRecoverTimer);autoRecoverTimer=0;start();});
  $('stop-signage').addEventListener('click',()=>{manuallyOff=true;clearTimeout(autoRecoverTimer);autoRecoverTimer=0;stop('Player apagado manualmente. Pulsa Reanudar bucle para volver.');});
  $('mute-signage').addEventListener('click',()=>{
    if(eligible&&iframe&&bridge?.ready&&!audioPending)audioBridge?.setMuted(!playerMuted);
  });
  for(const kind of ['person','car','motorcycle','bicycle','none'])$(`test-${kind}`).addEventListener('click',()=>{
    if(!eligible||!bridge?.ready||!manualAllowed||document.hidden)return;
    manualTestActive=kind!=='none';manualUntil=kind==='none'?0:Date.now()+6500;
    if(kind==='none')bridge.neutral();else bridge.passage([{class:kind}]);
    $('signage-test-status').textContent=`Última prueba manual: ${LABEL[kind]}. ${kind==='none'?'Vuelta a playlist.':'Vigencia máxima 6 s desde el clic.'} Sin detección, captura ni incremento de contadores.`;
  });
  window.addEventListener('message',event=>{
    if(iframe&&event.source===iframe.contentWindow&&event.origin==='null'&&event.data?.source==='admira-tv-canal'&&event.data.event==='mirror-state'){const next=event.data.playback;if(next&&(next.id!==playback?.id||next.position!==playback?.position))playbackProgressAt=Date.now();playback=next;playbackAt=Date.now();onMirror(playback);}
    bridge?.receive(event);audioBridge?.receive(event);void dataBridge?.receive(event);
  });
  controls();
  return {
    resume(){manuallyOff=false;failed=false;autoRecoverCount=0;clearTimeout(autoRecoverTimer);autoRecoverTimer=0;start();},
    snapshot(){return {running:!!iframe,audioBlocked,playing:!!iframe&&!!bridge?.ready&&!!playback&&!playback.paused&&Date.now()-playbackAt<1500&&(playback.type==='image'||Date.now()-playbackProgressAt<1500),audioEnabled:!!audioBridge?.state&&!audioBridge.state.muted&&audioBridge.state.volume>0&&!audioBlocked};},
    setEligible(value){eligible=value;if(!value&&iframe)stop();else if(value&&!iframe&&!manuallyOff&&!failed)start();controls();},
    setAnalysis(value,allowManual=!value){
      const next=value===true;
      manualAllowed=allowManual===true&&!next;
      if(!manualAllowed&&manualTestActive){bridge?.neutral();manualTestActive=false;}
      if(analysisEnabled&&!next)bridge?.neutral();
      analysisEnabled=next;
      $('signage-mode').textContent=next?'Audiencia activa · la música se interrumpe solo con regla y contenido disponibles.':'Música por defecto · analizador inactivo. No necesita compartir vídeo.';
      controls();
    },
    stop,neutral:()=>bridge?.neutral(),passage:events=>{if(analysisEnabled)bridge?.passage(events);},
    presence:observations=>{if(analysisEnabled)bridge?.presence(observations);}
  };
}
