/* Write-only player receipts. Virtual screens, previews, images and fallback cards never count. */
(function(root){
  'use strict';
  const SCREENS = /^(admiranext01-b|admiranext05-b|p7-mupi)$/;
  const ENDPOINT = 'https://admira.studio/api/pong-proof';
  function eligible(win, screen) {
    return SCREENS.test(screen) && win.parent === win && !win.__ADTV_PREVIO &&
      !new URLSearchParams(win.location.search).has('rundown');
  }
  function create(win, screen) {
    const storageKey = 'adtv_pong_proof_queue:'+screen;
    let queue = [], busy = false;
    try { queue = JSON.parse(win.localStorage.getItem(storageKey)||'[]'); } catch (_) {}
    if (!Array.isArray(queue)) queue = [];
    const save = () => { try { win.localStorage.setItem(storageKey,JSON.stringify(queue)); } catch (_) {} };
    async function flush() {
      if (busy || !eligible(win,screen)) return;
      let key = ''; try { key = win.localStorage.getItem('adtv_pong_proof_key:'+screen)||''; } catch (_) {}
      if (!key) return;
      busy = true;
      try {
        queue = queue.filter(x => x.at > Date.now()-7*86400000).slice(-256); save();
        while (queue.length) {
          const sending = queue[0];
          const r = await win.fetch(ENDPOINT,{method:'POST',credentials:'omit',cache:'no-store',
            signal:win.AbortSignal.timeout(10000), headers:{'Content-Type':'application/json',Authorization:'Bearer '+key},body:JSON.stringify(sending)});
          if (!r.ok) break;
          const d = await r.json(); if (!d.ok) break;
          queue = queue.filter(x => !(x.pointId===sending.pointId && x.pieceId===sending.pieceId)); save();
        }
      } catch (_) {} finally { busy = false; }
    }
    function record(point, item, evidence) {
      if (!eligible(win,screen) || !point || !item || !/^[a-zA-Z0-9._:-]{1,120}$/.test(String(item.id)) ||
          !evidence || evidence.media!=='video' || evidence.fallback || evidence.visibleMs<1000 || evidence.frames<2) return false;
      const receipt = {screen,pointId:point.pointId,pieceId:String(item.id),at:Date.now(),
        winner:point.winner,scoreNorth:point.scoreNorth,scoreSouth:point.scoreSouth,
        media:'video',fallback:false,visibleMs:Math.round(evidence.visibleMs),frames:evidence.frames};
      if (!queue.some(x=>x.pointId===receipt.pointId&&x.pieceId===receipt.pieceId)) { queue.push(receipt); queue=queue.slice(-256); save(); }
      flush(); return true;
    }
    if (eligible(win,screen)) { win.setInterval(flush,15000); win.addEventListener('online',flush); flush(); }
    return {record,flush};
  }
  const api = {create,eligible};
  if (typeof module!=='undefined'&&module.exports) module.exports=api;
  else root.AdmiraPongProof=api;
})(typeof window!=='undefined'?window:globalThis);
