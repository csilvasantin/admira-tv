/* Self-reported playback diagnostics. No URLs, UA, commands, cookies or errors leave the player. */
(function(root){
  'use strict';
  var allowed=/^(p7-mupi|terminator-philips|admiranext01-b|admiranext05-b|virtual-admiranext0[15]-vertical)$/;
  function visible(win, el){
    if(!el||el.hidden) return false;
    var s=win.getComputedStyle(el);
    return s.display!=='none'&&s.visibility!=='hidden'&&s.visibility!=='collapse'&&Number(s.opacity)!==0;
  }
  function snapshot(win){
    var q=new URLSearchParams(win.location.search), screen=String(q.get('screen')||'').toLowerCase();
    if(!allowed.test(screen)||q.has('rundown')) return null;
    var source=win.__ADTV_PREVIO?'preview':(/^virtual-/.test(screen)?'virtual':'player');
    // Embedded previews never stand in for the physical screen, even after operator login.
    if(win.parent!==win&&source==='player') source='preview';
    var c=win.ADM_PONG_FONDOS, side=c&&c.side||'', mode='playlist';
    var ad=win.document.getElementById('admPongAdLayer');
    if(visible(win,ad)){
      var children=ad.children, top=null;
      for(var i=0;i<children.length;i++) if(visible(win,children[i])) top=children[i];
      mode=top?(top.hasAttribute('data-fallback')?'cartela':'anuncio'):'unknown';
    }else if(c&&c.active){
      mode=c.telemetryMode||(side==='completo'?'pong-completo':'pong');
    }else if(win.__ADTV_TELEMETRY_STATE){
      try{ if(win.__ADTV_TELEMETRY_STATE().card) mode='cartela'; }catch(_){}
    }
    if(win.__ADTV_PREVIO) mode='previo';
    return {screen:screen,v:String(win.ADMIRA_VERSION||''),source:source,mode:mode,
      previo:win.__ADTV_PREVIO?1:0,pong:c?(c.active?'on':'off'):'sin-script',side:side};
  }
  function install(win){
    var last='', sentAt=0, busy=false, image=null, timer=null;
    function report(force){
      var b=snapshot(win); if(!b||!b.v||busy) return;
      var sig=JSON.stringify(b), now=Date.now();
      if(!force&&sig===last&&now-sentAt<30000) return;
      last=sig;sentAt=now;busy=true;
      function fallback(){
        var qs=[];for(var k in b) qs.push(k+'='+encodeURIComponent(b[k]));
        image=new win.Image();image.src='/api/pong-telemetry?'+qs.join('&')+'&t='+now;
      }
      try{
        Promise.resolve(win.fetch('/api/pong-telemetry',{method:'POST',headers:{'Content-Type':'application/json'},
          body:sig,cache:'no-store',keepalive:true})).then(function(r){if(!r.ok)fallback();},fallback).then(function(){busy=false;});
      }catch(_){fallback();busy=false;}
    }
    function start(){if(timer)return;report(true);timer=win.setInterval(function(){report(false);},1000);}
    if(win.document.readyState==='complete')start();else win.addEventListener('load',start);
    win.addEventListener('online',function(){report(true);});
    win.addEventListener('pagehide',function(){if(timer)win.clearInterval(timer);timer=null;});
    win.addEventListener('pageshow',start);
    return {report:report};
  }
  var api={snapshot:snapshot,install:install};
  if(typeof module!=='undefined'&&module.exports) module.exports=api;
  else {root.AdmiraPongTelemetry=api;install(root);}
})(typeof window!=='undefined'?window:globalThis);
