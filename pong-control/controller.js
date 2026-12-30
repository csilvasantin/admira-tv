
(function () {
  var API = '/pong-control/api/';
  var q = new URLSearchParams(location.search);
  var paddle = q.get('p') === 'sur' ? 'sur' : (q.get('p') === 'norte' ? 'norte' : '');
  var token = q.get('t') || '';
  var saved = ''; try { saved = localStorage.getItem('pongctl_lang') || ''; } catch (_) {}
  var preferred = q.get('lang') || saved || navigator.language || 'es';
  var lang = preferred.slice(0, 2) === 'en' ? 'en' : 'es';
  var demo = q.get('demo') === '1';
  var T = {
    es: { titulo: 'PONG · CONTROL DE PALA', norte: 'Pala izquierda · Fondo Norte · 05V Fnac', sur: 'Pala derecha · Fondo Sur · 01V Palacio',
      listo: 'Pulsa JUGAR para llevar esta pala durante 1 minuto.', jugar: '▶ JUGAR', soltar: '■ SOLTAR (vuelve la IA)',
      activo: '¡Tuya! Arrastra sobre la pista o usa ▲ ▼', ocupada: 'Otro móvil ya lleva esta pala. Prueba cuando termine.',
      caducado: 'Este QR ya caducó. Escanea el QR que aparece ahora en la pantalla.', fin: 'Se acabó el minuto: la pala vuelve a la IA. Escanea el QR nuevo para volver a jugar.',
      error: 'Sin conexión con la pantalla. Reintentando…', falta: 'Falta la pala. Escanea el QR de una de las pantallas.', otra: 'EN', subir:'Subir pala', bajar:'Bajar pala', pista:'Posición de la pala',
      completo:'Pantalla completa', salir:'Salir de pantalla completa', sinCompleto:'Tu navegador no permite pantalla completa. Usa el mando en esta pestaña.',
      compacto:'Vista compacta · plegado', amplio:'Vista amplia · desplegado', pausa:'Anuncio · tu minuto está en pausa',
      ayuda:'QR o NFC abren el mismo enlace. Una etiqueta con QR caducado requiere escanear el QR nuevo.', demo:'DEMO · pala simulada, sin órdenes a pantallas' },
    en: { titulo: 'PONG · PADDLE CONTROL', norte: 'Left paddle · North backdrop · 05V Fnac', sur: 'Right paddle · South backdrop · 01V Palacio',
      listo: 'Tap PLAY to drive this paddle for 1 minute.', jugar: '▶ PLAY', soltar: '■ RELEASE (back to AI)',
      activo: 'Yours! Drag on the track or use ▲ ▼', ocupada: 'Another phone already drives this paddle. Try again when it ends.',
      caducado: 'This QR has expired. Scan the QR now shown on the screen.', fin: 'The minute is over: the paddle is back to AI. Scan the new QR to play again.',
      error: 'No connection to the screen. Retrying…', falta: 'Missing paddle. Scan the QR on one of the screens.', otra: 'ES', subir:'Move paddle up', bajar:'Move paddle down', pista:'Paddle position',
      completo:'Full screen', salir:'Exit full screen', sinCompleto:'Your browser cannot enter full screen. Use the controller in this tab.',
      compacto:'Compact view · folded', amplio:'Wide view · unfolded', pausa:'Ad break · your minute is paused',
      ayuda:'QR and NFC open the same link. A tag with an expired QR requires scanning the new QR.', demo:'DEMO · simulated paddle, no screen commands' }
  };
  var claiming = false;
  var session = null, until = 0, offset = 0, y = 0.5, lastSent = 0, pending = false, queued = false, sendTimer = null, msg = '';
  var $ = function (id) { return document.getElementById(id); };
  function t(k) { return T[lang][k]; }
  function render() {
    document.documentElement.lang = lang;
    $('titulo').textContent = t('titulo');
    $('lang').textContent = t('otra');
    $('accion').textContent = session ? t('soltar') : t('jugar');
    $('accion').disabled = !paddle || claiming;
    $('fullscreen').textContent = document.fullscreenElement ? t('salir') : t('completo');
    $('arriba').setAttribute('aria-label', t('subir')); $('abajo').setAttribute('aria-label', t('bajar'));
    $('pista').setAttribute('aria-label', t('pista')); $('pista').setAttribute('aria-valuenow', Math.round(y * 100));
    $('arriba').disabled = $('abajo').disabled = !session || paused;
    $('pista').setAttribute('aria-disabled', !session || paused);
    $('layout').textContent = (demo ? t('demo') + ' · ' : '') + (window.matchMedia('(min-width:600px) and (min-height:500px)').matches ? t('amplio') : t('compacto'));
    $('ayuda').textContent = t('ayuda');
    $('anuncio').textContent = session && paused ? t('pausa') : '';
    document.body.classList.toggle('pausa', !!session && paused);
    document.body.classList.toggle('demo', demo);
    var base = paddle ? t(paddle) : t('falta');
    $('estado').textContent = base + ' · ' + (msg ? t(msg) : (session ? t('activo') : t('listo')));
    document.body.classList.toggle('activo', !!session);
    $('pala').style.top = (6 + y * 88) + '%';
  }
  // 30-dic: el minuto se pausa durante la pausa de anuncio/cartela; el servidor devuelve el «until» efectivo.
  var paused = false, remBase = null, remAt = 0;
  function applyClock(d) {
    if (!d || !d.ok) return;
    if (d.now) offset = d.now - Date.now();
    if (d.until) until = d.until;
    paused = !!d.paused; if(paused && hold) { clearInterval(hold); hold=null; } render();
    if (typeof d.remainingMs === 'number') { remBase = d.remainingMs; remAt = d.now || Date.now(); }
  }
  function pollClock() {
    if (!session) return;
    var polling = session;
    request('state').then(function (d) {
      if (session !== polling || !d || !d.ok) return;
      var c = d.control && d.control[paddle];
      if (d.now) offset = d.now - Date.now();
      if (!c) return;
      until = c.until; paused = !!c.paused; if(paused && hold) { clearInterval(hold); hold=null; } render();
      if (typeof c.remainingMs === 'number') { remBase = c.remainingMs; remAt = d.now; }
    }).catch(function () {});
  }
  setInterval(pollClock, 1000);
  function tick() {
    if (!session) { $('tiempo').textContent = ''; return; }
    var left = Math.max(0, until - (Date.now() + offset));
    if (paused && remBase !== null) left = remBase;
    $('tiempo').textContent = Math.ceil(left / 1000) + ' s';
    if (left <= 0) { session = null; msg = 'fin'; render(); }
  }
  setInterval(tick, 200);
  function request(op, body) {
    if (demo) return demoRequest(op, body);
    if (op === 'state') return fetch(API + op, { cache: 'no-store' }).then(function(r) { return r.json(); });
    return fetch(API + op, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), cache: 'no-store' })
      .then(function (r) { return r.json().then(function (d) { d.status = r.status; return d; }); });
  }
  function post(op,body) { return request(op,body); }
  $('accion').onclick = function () {
    if (claiming || !paddle) return;
    if (session) {
      var s = session; session = null; msg = '';
      post('release', { paddle: paddle, session: s }).catch(function () {});
      render(); return;
    }
    claiming = true; render();
    post('claim', { paddle: paddle, token: token }).then(function (d) {
      claiming = false;
      if (d.ok) { session = d.session; until = d.until; offset = d.now - Date.now(); applyClock(d); msg = ''; send(true); }
      else if (d.error === 'ocupada') msg = 'ocupada';
      else if (d.error === 'token') msg = 'caducado';
      else msg = 'error';
      render();
    }).catch(function () { claiming = false; msg = 'error'; render(); });
  };
  function send(force) {
    if (!session || paused) return;
    if (pending) { queued = true; return; }
    var now = Date.now();
    if (!force && now - lastSent < 60) {
      clearTimeout(sendTimer); sendTimer = setTimeout(function(){ send(true); }, 60 - (now - lastSent)); return;
    }
    clearTimeout(sendTimer);
    lastSent = now; pending = true;
    var s = session;
    post('input', { paddle: paddle, session: s, y: y }).then(function (d) {
      pending = false;
      if (d.ok && session === s) applyClock(d);
      if (!d.ok && d.error === 'sin_control' && session === s) { session = null; msg = 'fin'; render(); }
      if (queued) { queued = false; send(true); }
    }).catch(function () { pending = false; queued = false; });
  }
  function setY(v) { if (!session || paused) return; y = Math.max(0, Math.min(1, v)); render(); send(false); }
  var pista = $('pista'), dragging = false;
  function fromEvent(e) {
    var r = pista.getBoundingClientRect();
    setY(((e.clientY - r.top) / r.height - 0.06) / 0.88);
  }
  pista.addEventListener('pointerdown', function (e) { if (!session || paused) return; dragging = true; pista.setPointerCapture(e.pointerId); fromEvent(e); });
  pista.addEventListener('pointermove', function (e) { if (dragging) fromEvent(e); });
  pista.addEventListener('pointerup', function () { dragging = false; send(true); });
  pista.addEventListener('pointercancel', function () { dragging = false; });
  var hold = null;
  function startHold(dir) { if (!session || paused) return; stopHold(); hold = setInterval(function () { setY(y + dir * 0.035); }, 50); }
  function stopHold() { if (hold) clearInterval(hold); hold = null; send(true); }
  [['arriba', -1], ['abajo', 1]].forEach(function (p) {
    var b = $(p[0]);
    b.addEventListener('pointerdown', function (e) { e.preventDefault(); setY(y + p[1] * 0.05); startHold(p[1]); });
    b.addEventListener('pointerup', stopHold);
    b.addEventListener('pointerleave', stopHold);
    b.addEventListener('pointercancel', stopHold);
    b.addEventListener('click', function(e){ if(e.detail===0) setY(y+p[1]*.05); });
  });
  window.addEventListener('blur', stopHold);
  document.addEventListener('visibilitychange', function(){ if(document.hidden) { dragging=false; stopHold(); } });
  pista.addEventListener('keydown', function(e){ if(e.key==='ArrowUp'||e.key==='ArrowDown'){ e.preventDefault(); setY(y+(e.key==='ArrowUp'?-.05:.05)); } });
  window.addEventListener('resize', render);
  document.addEventListener('fullscreenchange', render);
  $('fullscreen').onclick = function(){
    var result;
    try { result = document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen(); }
    catch (_) { msg='sinCompleto'; render(); return; }
    Promise.resolve(result).catch(function(){ msg='sinCompleto'; render(); });
  };
  $('lang').onclick = function () { lang = lang === 'es' ? 'en' : 'es'; try { localStorage.setItem('pongctl_lang', lang); } catch (_) {} render(); };
  window.__pongctl = { estado: function () { return { paddle: paddle, activo: !!session, until: until, y: y, paused: paused }; } };

  // Explicit demo transport: never reaches the real claim/input/release API.
  var demoStart = 0, demoReleased = false, demoEvents = [], demoEngine = null;
  var demoEpoch = Math.floor(Date.now()/600000)*600000;
  function demoElapsed() {
    var age = demoStart ? Date.now()-demoStart : 0;
    return Math.max(0,age-Math.min(5000,Math.max(0,age-6000)));
  }
  function demoRequest(op, body) {
    var now = Date.now(), age = now - demoStart;
    var demoPaused = age >= 6000 && age < 11000;
    if (op === 'claim') { demoStart=now; demoReleased=false; demoEvents=[]; demoPaused=false; }
    var elapsed=demoElapsed(), remaining=Math.max(0,60000-elapsed), tick=Math.floor(elapsed/10);
    if(op==='claim'||op==='input'||op==='release') {
      demoEvents.push({tick:tick,paddle:paddle,kind:op,y:body.y,at:demoEpoch+elapsed});
      if(demoEngine) demoEngine.setTimeline(demoEvents);
    }
    if (op === 'release') demoReleased=true;
    var c={until:now+remaining, paused:demoPaused, remainingMs:remaining};
    var d={ok:true, now:now, session:'demo-only', ...c};
    if (op === 'state') d.control={norte:c,sur:c};
    return Promise.resolve(d);
  }
  if (demo) {
    var script=document.createElement('script'); script.src='/assets/pong-fondos.js';
    script.onload=function(){
      var P=window.AdmiraPongFondos; demoEngine=P.createEngine(); demoEngine.setTimeline(demoEvents);
      function draw(){
        var ctx=$('preview').getContext('2d'), w=1080,h=540;
        var state=demoEngine.stateAt(demoEpoch+demoElapsed());
        var sx=w/P.COURT_W,sy=h/P.COURT_H;
        ctx.fillStyle='#030806';ctx.fillRect(0,0,w,h);ctx.fillStyle='#7fe28d';
        ctx.fillRect(20,state.pNorte*sy,12,120*sy);ctx.fillRect(w-32,state.pSur*sy,12,120*sy);
        ctx.beginPath();ctx.arc(state.bx*sx,state.by*sy,8,0,Math.PI*2);ctx.fill();
        requestAnimationFrame(draw);
      }
      draw();
    }; document.head.appendChild(script);
  }
  render();
})();
