/* admira-nav.js — chrome unificado de admira.tv (barra superior Codex + sidebar plegable + panel detalle).
 * Uso en cualquier página:
 *   <script src="/admira-nav.js" data-active="calendar" data-title="Calendario de emisión" defer></script>
 * data-active: flota|apps|calendar|condicional|canal|mural|comprar|adcelerate|alta|help   ·   data-title: subtítulo de la barra.
 * Estado (plegado/detalle) compartido entre páginas vía localStorage.
 * El ítem "Apps" despliega un submenú (flyout en desktop · acordeón en móvil) con las 20 apps del stack,
 * cuyo estado ●/○ vive en window.AdmiraApps (fuente única que también consume /apps/). v.08.07.2026.r19 */
(function(){
  if(window.__admnav) return; window.__admnav=true;
  var s=document.currentScript;
  var cfg=window.ADMIRA_NAV||{};
  var active=(s&&s.dataset.active)||cfg.active||'';
  var title=(s&&s.dataset.title)||cfg.title||'';
  var brandTag=(cfg&&cfg.brandTag)||(s&&s.dataset.brand)||'tv';  // sufijo de marca "Admira · tv" (configurable por página)
  function _norm(u){return String(u).replace(/^https?:\/\/[^/]+/,'').replace(/index\.html$/,'').replace(/\/+$/,'')||'/';}
  // SELLO. Se pinta en UN solo sitio: la barra vertical de Opciones (pie del raíl
  // y ficha de detalle). Nada de repetirlo en el pie de cada página — dos sellos
  // que se desincronizan son peor que ninguno (Carlos, 2026-08-04).
  //
  // El valor bueno es el del despliegue: /version.json lo REGENERA deploy.sh en
  // cada publicación, así que siempre está en canon y al día. Antes había aquí un
  // literal escrito a mano que se quedaba viejo solo, y lo veían las 14 páginas
  // que no declaran ADMIRA_VERSION. La página puede seguir declarando el suyo
  // (window.ADMIRA_VERSION) y se usa mientras llega el real.
  var VER=window.ADMIRA_VERSION||'';
  // Marcador honesto mientras viaja /version.json: mejor «…» que un hueco o que
  // una version que nadie ha comprobado.
  try{ var _ap=document.getElementById('appVer'); if(_ap && !_ap.textContent.trim()) _ap.textContent='…'; }catch(e){}
  function pintaVersion(v){
    if(!v) return;
    VER=v;
    // /version.json puede contestar ANTES de que el documento este parseado del
    // todo. Los rotulos que crea el propio nav ya existen, pero los que van en el
    // HTML de la pagina (como el #appVer del pie del CMS) todavia no: se pintaban
    // «al vacio» y se quedaban en blanco para siempre. Se repite al terminar de
    // cargar, que es cuando existen todos.
    // Y NO basta con repetirlo al cargar: admira-frame recoloca el pie del CMS
    // dentro del panel de opciones despues, y el rotulo vuelve a aparecer vacio.
    // Modelar ese ciclo de vida desde aqui es adivinar; vigilar unos segundos es
    // barato y no falla. Se corta solo: no queda ningun temporizador vivo.
    try{
      var _t0=Date.now();
      // La ventana se agota SIEMPRE. La version anterior paraba en cuanto los tres
      // rotulos existian, y ahi estaba el fallo: el problema no es que falten, es
      // que algo los vacia DESPUES de pintarlos. Parar al verlos era parar justo
      // antes de que hiciera falta.
      var _vig=setInterval(function(){
        ['admFoot','adm-d-ver','appVer'].forEach(function(id){
          var n=document.getElementById(id);
          if(n && n.textContent!==VER) n.textContent=VER;
        });
        if(Date.now()-_t0>8000) clearInterval(_vig);
      }, 400);
    }catch(e){}
    try{ if(window.AdmiraNav) window.AdmiraNav.ver=v; }catch(e){}
    // `appVer` es el rótulo del CMS de flota. Faltaba aquí, así que el CMS pintaba
    // su literal y NADIE se lo corregía: el 12-ago enseñaba una versión de JULIO
    // mientras servía la del día. El sitio de la versión es uno solo.
    ['admFoot','adm-d-ver','appVer'].forEach(function(id){
      var n=document.getElementById(id); if(n) n.textContent=v;
    });
  }
  try{
    fetch('/version.json',{cache:'no-store'})
      .then(function(r){ return r.ok?r.json():null; })
      .then(function(d){ if(d&&d.version) pintaVersion(d.version); })
      .catch(function(){});
  }catch(e){}
  // Extensiones opcionales (las usa cms.html): cfg.topRight (HTML controles barra), cfg.extraNav (HTML items sidebar),
  // cfg.detailTop (HTML secciones detalle), cfg.onDetail (fn al abrir/refrescar el detalle).

  var ITEMS=[
    {k:'apps',       h:'/apps/',                            ic:'▦', t:'Apps'},
    // Flota (/cms.html), Calendario (/cms/calendar/) y Parrilla (/parrilla/) NO van en el raíl:
    // ya viven en el conmutador de emisión de la barra superior (emiSwitchHTML). Aquí sobraban → quitados.
    {k:'playlists',  h:'/playlists/',                       ic:'≣', t:'Playlists'},
    {k:'condicional',h:'/condicional.html',                 ic:'🎯', t:'Condicional'},
    {k:'canal',      h:'/canal.html', blank:true,           ic:'📺', t:'Canal'},
    {k:'mural',      h:'/wall/',                            ic:'🖥', t:'Mural'},
    {k:'comprar',    h:'/comprar/',                         ic:'🛒', t:'Comprar'},
    // ADcelerate ya NO va en el raíl de opciones: su sitio canónico es la lanzadera (window.AdmiraApps).
    {k:'alta',       h:'/alta.html',                        ic:'➕',       t:'Alta'},
    {k:'help',       h:'/help/',                            ic:'❓',       t:'Ayuda'}
  ];
  if(!active){ var _here=_norm(location.pathname);
    for(var _i=0;_i<ITEMS.length;_i++){ if(_norm(ITEMS[_i].h)===_here){active=ITEMS[_i].k;break;} }
    // Flota, Calendario y Parrilla salieron de ITEMS (viven en el conmutador de emisión de la barra superior);
    // mapa de rutas para que ese conmutador siga marcando la pestaña activa aunque la página no pase data-active.
    if(!active){ active=({'/cms.html':'flota','/cms/calendar':'calendar','/parrilla':'parrilla'})[_here]||''; }
  }

  // Atajos de teclado site-wide: "g" seguido de la tecla salta de sección (mnemónico).
  var SHORTCUTS=[
    {k:'h', h:'/',                 t:'Inicio'},
    {k:'a', h:'/apps/',            t:'Apps'},
    {k:'f', h:'/cms.html',         t:'Flota'},
    {k:'l', h:'/cms/calendar/',    t:'Calendario'},
    {k:'p', h:'/parrilla/',        t:'Parrilla'},
    {k:'i', h:'/playlists/',       t:'Playlists'},
    {k:'d', h:'/condicional.html', t:'Condicional'},
    {k:'c', h:'/canal.html',       t:'Canal', blank:true},
    {k:'m', h:'/wall/',            t:'Mural'},
    {k:'o', h:'/comprar/',         t:'Comprar'},
    {k:'e', h:'/adcelerate/',      t:'ADcelerate'},
    {k:'y', h:'/player/',          t:'Player'},
    {k:'s', h:'/support/',         t:'Soporte'},
    {k:'x', h:'/help/',            t:'Ayuda'}
  ];

  // Iconos monolínea estilo Matrix (verde fósforo + glow, vía CSS). Heredan currentColor.
  var _S='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">';
  var ICONS={
    flota:       _S+'<circle cx="12" cy="9" r="1.5"/><path d="M12 10.5V20M8.5 20h7"/><path d="M8.3 6.4a4.8 4.8 0 0 0 0 7.2M15.7 6.4a4.8 4.8 0 0 1 0 7.2"/><path d="M6 4.2a8 8 0 0 0 0 11.6M18 4.2a8 8 0 0 1 0 11.6"/></svg>',
    calendar:    _S+'<rect x="3.5" y="5" width="17" height="15" rx="2.5"/><path d="M3.5 9.2h17M8 3.5v3M16 3.5v3"/><circle cx="8.5" cy="13.5" r=".9" fill="currentColor" stroke="none"/><circle cx="12" cy="13.5" r=".9" fill="currentColor" stroke="none"/><circle cx="15.5" cy="13.5" r=".9" fill="currentColor" stroke="none"/></svg>',
    playlists:   _S+'<path d="M4 6.5h10M4 11h10M4 15.5h6"/><path d="M16.5 12.4 21 15l-4.5 2.6z" fill="currentColor" stroke="none"/></svg>',
    parrilla:    _S+'<path d="M4 5h16M4 10h16M4 15h16M4 20h16"/><circle cx="8" cy="5" r="1.6" fill="currentColor" stroke="none"/><circle cx="16" cy="10" r="1.6" fill="currentColor" stroke="none"/><circle cx="8" cy="15" r="1.6" fill="currentColor" stroke="none"/><circle cx="16" cy="20" r="1.6" fill="currentColor" stroke="none"/></svg>',
    condicional: _S+'<circle cx="12" cy="12" r="7.5"/><circle cx="12" cy="12" r="3"/><path d="M12 1.6v3M12 19.4v3M1.6 12h3M19.4 12h3"/></svg>',
    canal:       _S+'<rect x="3" y="4.5" width="18" height="12" rx="2"/><path d="M8 20h8M12 16.5V20"/><path d="M10.4 8.1l4.2 2.9-4.2 2.9z" fill="currentColor" stroke="none"/></svg>',
    mural:       _S+'<rect x="3.5" y="3.5" width="7" height="7" rx="1.3"/><rect x="13.5" y="3.5" width="7" height="7" rx="1.3"/><rect x="3.5" y="13.5" width="7" height="7" rx="1.3"/><rect x="13.5" y="13.5" width="7" height="7" rx="1.3"/></svg>',
    comprar:     _S+'<circle cx="9" cy="20" r="1.4"/><circle cx="17" cy="20" r="1.4"/><path d="M2.5 3.6h2.3l2.2 11.1a1.5 1.5 0 0 0 1.5 1.2h7.7a1.5 1.5 0 0 0 1.5-1.2l1.3-6.9H6.1"/></svg>',
    adcelerate:  _S+'<path d="M3.5 10v4a1.5 1.5 0 0 0 1.5 1.5h2l7 4.5V4L7 8.5H5A1.5 1.5 0 0 0 3.5 10z"/><path d="M17.5 8.5a5 5 0 0 1 0 7M20 6a8.5 8.5 0 0 1 0 12"/></svg>',
    alta:        _S+'<rect x="3.5" y="3.5" width="17" height="17" rx="3.5"/><path d="M12 8v8M8 12h8"/></svg>',
    help:        _S+'<circle cx="12" cy="12" r="8.5"/><path d="M9.6 9.3a2.5 2.5 0 0 1 4.9.7c0 1.7-2.4 2-2.4 3.5"/><circle cx="12" cy="16.6" r=".5" fill="currentColor" stroke="none"/></svg>',
    control:     _S+'<path d="M5 4v16M12 4v16M19 4v16"/><circle cx="5" cy="9" r="2"/><circle cx="12" cy="14.5" r="2"/><circle cx="19" cy="7" r="2"/></svg>',
    programar:   _S+'<rect x="3.5" y="5" width="17" height="15" rx="2.5"/><path d="M3.5 9.2h17M8 3.5v3M16 3.5v3M12 12v5M9.5 14.5h5"/></svg>',
    /* Lanzadera de aplicaciones (20 apps del stack Admira, réplica mejorada de new.admira.mobi) */
    apps:               _S+'<rect x="3.5" y="3.5" width="5" height="5" rx="1.4"/><rect x="9.5" y="3.5" width="5" height="5" rx="1.4"/><rect x="15.5" y="3.5" width="5" height="5" rx="1.4"/><rect x="3.5" y="9.5" width="5" height="5" rx="1.4"/><rect x="9.5" y="9.5" width="5" height="5" rx="1.4"/><rect x="15.5" y="9.5" width="5" height="5" rx="1.4"/><rect x="3.5" y="15.5" width="5" height="5" rx="1.4"/><rect x="9.5" y="15.5" width="5" height="5" rx="1.4"/><rect x="15.5" y="15.5" width="5" height="5" rx="1.4"/></svg>',
    dashboard:          _S+'<path d="M3.6 16.5a8.4 8.4 0 0 1 16.8 0"/><path d="M12 16.5l4.2-4.6"/><circle cx="12" cy="16.5" r="1.3" fill="currentColor" stroke="none"/><path d="M5.7 12.6l.8.8M12 7.2v1.4M18.3 12.6l-.8.8"/></svg>',
    digitalsignage:     _S+'<rect x="4" y="3.5" width="16" height="11" rx="1.8"/><path d="M12 14.5V20M8.5 20h7M7.5 7h6M7.5 10h9"/></svg>',
    contentcatalogue:   _S+'<path d="M12 3.2 3.5 7.3 12 11.4 20.5 7.3 12 3.2Z"/><path d="M3.5 12 12 16.1 20.5 12M3.5 16.6 12 20.7 20.5 16.6"/></svg>',
    support:            _S+'<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="3.3"/><path d="M6 6l3.6 3.6M18 6l-3.6 3.6M6 18l3.6-3.6M18 18l-3.6-3.6"/></svg>',
    pushnotifications:  _S+'<path d="M6.5 10a5.5 5.5 0 0 1 11 0c0 4 1.5 5.5 1.5 5.5H5s1.5-1.5 1.5-5.5Z"/><path d="M10 18.5a2 2 0 0 0 4 0"/></svg>',
    virtualassistant:   _S+'<path d="M4 4.5h16a1.5 1.5 0 0 1 1.5 1.5v9a1.5 1.5 0 0 1-1.5 1.5h-9l-4.5 3.5V16.5H4A1.5 1.5 0 0 1 2.5 15V6A1.5 1.5 0 0 1 4 4.5Z"/><path d="M12 7.6l.85 1.75 1.75.85-1.75.85L12 13.6l-.85-1.75-1.75-.85 1.75-.85Z" fill="currentColor" stroke="none"/></svg>',
    accesscontrol:      _S+'<path d="M12 2.6 5 5.3v5.2c0 4.4 3 8.2 7 9.4 4-1.2 7-5 7-9.4V5.3Z"/><circle cx="12" cy="10.3" r="1.7"/><path d="M12 12v2.6"/></svg>',
    gamification:       _S+'<path d="M7 4.5h10v3a5 5 0 0 1-10 0Z"/><path d="M7 5.5H4.5V7a2.5 2.5 0 0 0 2.5 2.5M17 5.5h2.5V7a2.5 2.5 0 0 1-2.5 2.5"/><path d="M12 12.5V16M9.5 20l.5-4h4l.5 4Z"/></svg>',
    iotmanager:         _S+'<circle cx="12" cy="12" r="2.2"/><circle cx="12" cy="4.2" r="1.6"/><circle cx="12" cy="19.8" r="1.6"/><circle cx="4.6" cy="8" r="1.6"/><circle cx="19.4" cy="8" r="1.6"/><path d="M12 5.8v4M12 14.2v4M10.1 11l-4-2.2M13.9 11l4-2.2"/></svg>',
    videoanalytics:     _S+'<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z"/><circle cx="12" cy="12" r="2.6"/></svg>',
    radioanalytics:     _S+'<circle cx="12" cy="12" r="1.9" fill="currentColor" stroke="none"/><path d="M8.6 8.6a4.8 4.8 0 0 0 0 6.8M15.4 8.6a4.8 4.8 0 0 1 0 6.8M6.2 6.2a8.2 8.2 0 0 0 0 11.6M17.8 6.2a8.2 8.2 0 0 1 0 11.6"/></svg>',
    socialwifi:         _S+'<path d="M2.6 8.6a13 13 0 0 1 18.8 0M5.7 11.9a8.4 8.4 0 0 1 12.6 0M8.7 15.1a4 4 0 0 1 6.6 0"/><circle cx="12" cy="18.4" r="1.1" fill="currentColor" stroke="none"/></svg>',
    queuemanager:       _S+'<path d="M3.5 8A1.5 1.5 0 0 1 5 6.5h14A1.5 1.5 0 0 1 20.5 8v1.6a1.9 1.9 0 0 0 0 4.8V16A1.5 1.5 0 0 1 19 17.5H5A1.5 1.5 0 0 1 3.5 16v-1.6a1.9 1.9 0 0 0 0-4.8Z"/><path d="M13.5 7v10"/></svg>',
    roombooking:        _S+'<rect x="4" y="3.5" width="16" height="17" rx="2"/><path d="M4 8.2h16M8.5 2v3M15.5 2v3"/><circle cx="12" cy="14" r="3.1"/><path d="M12 12.4V14l1.2 1.2"/></svg>',
    audiobranding:      _S+'<path d="M9 17V5.2l9-2V15"/><circle cx="6.5" cy="17" r="2.4"/><circle cx="15.5" cy="15" r="2.4"/></svg>',
    olfactorymarketing: _S+'<path d="M9 9.5h6l.8 8.2a1.9 1.9 0 0 1-1.9 2.1H10.1a1.9 1.9 0 0 1-1.9-2.1Z"/><path d="M10 9.5V7h4v2.5"/><path d="M12 2.4c-1 1 1 1.5 0 2.7M15.2 3.1c-.8.7.7 1.1 0 2.1"/></svg>',
    virtualreality:     _S+'<path d="M3.5 8.5A1.5 1.5 0 0 1 5 7h14a1.5 1.5 0 0 1 1.5 1.5v6A1.5 1.5 0 0 1 19 15h-2.9a1.5 1.5 0 0 1-1.2-.6l-1.1-1.5a2 2 0 0 0-3.6 0l-1.1 1.5a1.5 1.5 0 0 1-1.2.6H5a1.5 1.5 0 0 1-1.5-1.5Z"/></svg>',
    augmentedreality:   _S+'<path d="M4 8V5.5A1.5 1.5 0 0 1 5.5 4H8M16 4h2.5A1.5 1.5 0 0 1 20 5.5V8M20 16v2.5a1.5 1.5 0 0 1-1.5 1.5H16M8 20H5.5A1.5 1.5 0 0 1 4 18.5V16"/><path d="M12 8.3 15.4 10v4L12 15.7 8.6 14v-4Z"/><path d="M12 8.3V12l3.4-2M12 12v3.7M12 12 8.6 10"/></svg>',
    xpaceos:            _S+'<path d="M12 2.6 3.8 7.1v9.8L12 21.4l8.2-4.5V7.1Z"/><path d="M3.8 7.1 12 11.7l8.2-4.6M12 11.7v9.7"/></svg>',
    yarig:              _S+'<circle cx="12" cy="7.2" r="2.6"/><circle cx="5.8" cy="10.4" r="2.2"/><circle cx="18.2" cy="10.4" r="2.2"/><path d="M8.3 18.5a3.8 3.8 0 0 1 7.4 0M2.4 17.2a3.3 3.3 0 0 1 4.4-2.4M21.6 17.2a3.3 3.3 0 0 0-4.4-2.4"/></svg>'
  };
  function IC(k){ return ICONS[k]||''; }
  try{ window.AdmiraIcon=IC; window.AdmiraIconSet=ICONS; }catch(_){}
  // Fuente única del RAÍL de navegación para admira-frame: cuando una página no aporta
  // su propio [data-af-slot="left"], admira-frame construye el panel OPCIONES a partir de
  // aquí (mismos ítems + Control ↗ que el raíl heredado .admside, y la página activa).
  try{ window.AdmiraNav={ items:ITEMS, active:active, ver:VER,
    control:{ h:'https://www.xpaceos.com/control/', t:'Control ↗', blank:true, ic:'control' } }; }catch(_){}

  /* Las 20 apps del stack Admira, en el ORDEN exacto de la lanzadera legacy (new.admira.mobi) + XpaceOS y Yarig.ai al final.
   * FUENTE ÚNICA de estado ●/○: la lanzadera /apps/ y el submenú del sidebar beben de aquí (window.AdmiraApps).
   * st: 'live' = ● en antena · 'wip' = ○ en construcción. Al encender una app, se cambia SOLO aquí. */
  var APPS=[
    {s:'dashboard',          nm:'Dashboard',            en:'Dashboard',           ds:'Los KPIs de tu red en una pantalla.',            st:'live'},
    {s:'digitalsignage',     nm:'Cartelería Digital',   en:'Digital Signage',     ds:'Programa y emite tu cartelería en la red.',      st:'live'},
    {s:'contentcatalogue',   nm:'Catálogo',             en:'Content Catalogue',   ds:'Tu biblioteca de creativos, lista para antena.', st:'live'},
    {s:'support',            nm:'Soporte',              en:'Support',             ds:'Incidencias, tickets y ayuda del ecosistema.',   st:'live'},
    {s:'pushnotifications',  nm:'Notificaciones',       en:'Push Notifications',  ds:'La flota se avisa sola: aviso operativo y de contenido.', st:'live'},
    {s:'virtualassistant',   nm:'Asistente',            en:'Virtual Assistant',   ds:'El asistente IA que responde y opera por ti.',   st:'live'},
    {s:'adcelerate',         nm:'ADcelerate',           en:'Ad Stack',            ds:'El ad stack: segmentación y programática sobre la red.', st:'live'},
    {s:'gamification',       nm:'Gamificación',         en:'Gamification',        ds:'Retos, puntos y recompensas para tu audiencia.',  st:'live'},
    {s:'iotmanager',         nm:'IoT',                  en:'IoT Manager',         ds:'Cada pantalla, player y sensor, en un mapa vivo.', st:'live'},
    {s:'videoanalytics',     nm:'Analítica de vídeo',   en:'Video Analytics',     ds:'Audiencia y atención medidas por cámara.',        st:'live'},
    {s:'radioanalytics',     nm:'Analítica de radio',   en:'Radio Analytics',     ds:'Cuenta la afluencia anónima, sin identificar a nadie.', st:'live'},
    {s:'socialwifi',         nm:'Social WiFi',          en:'Social Wifi',         ds:'WiFi de invitados que convierte visitas en datos.',st:'live'},
    {s:'queuemanager',       nm:'Colas',                en:'Queue Manager',       ds:'Mide la espera real y simula la cola en el gemelo.', st:'live'},
    {s:'roombooking',        nm:'Salas',                en:'Room Booking',        ds:'Reserva espacios y salas al instante.',           st:'live'},
    {s:'audiobranding',      nm:'Audiobranding',        en:'Audiobranding',       ds:'La identidad sonora de tu espacio, con IA.',      st:'live'},
    {s:'olfactorymarketing', nm:'Marketing olfativo',   en:'Olfactory Marketing', ds:'El aroma como canal de marca.',                   st:'live'},
    {s:'virtualreality',     nm:'Realidad virtual',     en:'Virtual Reality',     ds:'Experiencias inmersivas para tu marca.',          st:'live'},
    {s:'augmentedreality',   nm:'Realidad aumentada',   en:'Augmented Reality',   ds:'Capas digitales sobre el mundo real.',            st:'live'},
    {s:'xpaceos',            nm:'XpaceOS',              en:'Digital Twins',       ds:'El gemelo digital de tu espacio, vivo.',          st:'live'},
    {s:'yarig',              nm:'Yarig.ai',             en:'Team Building',       ds:'El teambuilding de tu equipo, jugado con IA.',    st:'live'}
  ];
  try{ window.AdmiraApps=APPS; }catch(_){}

  var CSS = [
   /* #8073 · móvil y Fold: con viewport-fit=cover la barra baja lo que mida la muesca (safe-area) y todo lo que
    * cuelga de --admtb (raíl, detalle, paneles, contenido) se desplaza con ella. Sin muesca, env() vale 0. */
   ":root{--admtb:calc(52px + env(safe-area-inset-top,0px))}",
   "html.admnav{--admnw:64px;--admrw:0px;padding-top:var(--admtb);padding-left:var(--admnw);padding-right:var(--admrw);",
     "transition:padding .18s ease;box-sizing:border-box;overflow-x:hidden}",
   /* los paneles off-canvas (drawer izq · detalle der) no deben generar scroll horizontal a ningún ancho */
   "html.admnav body{overflow-x:hidden}",
   "html.admnav.admnav-open{--admnw:var(--admow,238px)}",
   "html.admnav.admnav-det{--admrw:var(--admdw,320px)}",
   /* modo experto: reserva de scroll al fondo para que el contenido no quede tapado por la consola.
      Va en el body (Chrome ignora padding-bottom en el elemento raíz html, sí lo respeta en body) */
   "html.admnav.admnav-exp body{padding-bottom:var(--admexph,200px)}",
   "html.admnav body>header:not(.admtop){top:var(--admtb)!important}",
   /* barra superior Codex */
   ".admtop{position:fixed;top:0;left:0;right:0;height:var(--admtb);z-index:45;display:flex;align-items:center;gap:11px;",
     "box-sizing:border-box;padding:env(safe-area-inset-top,0px) max(12px,env(safe-area-inset-right,0px)) 0 max(12px,env(safe-area-inset-left,0px));background:#0a0e16ee;backdrop-filter:blur(10px);border-bottom:1px solid #1e2940;",
     "font:14px -apple-system,Segoe UI,Roboto,sans-serif;color:#cdd8e8}",
   ".admtop .admtog{flex:none;width:34px;height:34px;border-radius:9px;border:1px solid #1e2940;background:#0e1420;color:#cdd8e8;",
     "font-size:16px;cursor:pointer;display:grid;place-items:center}",
   ".admtop .admtog:hover{border-color:#7aa2ff;color:#fff}",
   ".admtop .admtog.on{background:#7aa2ff;border-color:#7aa2ff;color:#04110b}",
   ".admtop .admbrand{font-weight:800;letter-spacing:.5px;font-size:16px;white-space:nowrap;color:#cdd8e8;min-width:0;flex-shrink:1;overflow:hidden;text-overflow:ellipsis}",
   /* la barra nunca desborda a lo ancho (cero scroll horizontal 320-1440): la marca trunca, los controles fijos no encogen */
   ".admtop .admseg{flex:none}",
   ".admtop .admbrand b{color:#7aa2ff}",
   ".admtop .admhome{text-decoration:none;color:inherit}.admtop .yk-wm-n{color:#FF3366}.admtop .yk-wm-e{color:#FFCC00}.admtop .yk-wm-x{color:#33FF99}.admtop .yk-wm-t{color:#FF33CC}",
   ".admtop .admhome{color:inherit;text-decoration:none;border-radius:6px;padding:1px 5px;margin:0 -3px;transition:color .15s,background .15s}",
   ".admtop .admhome:hover{color:#fff;background:#13203a}",
   ".admtop .admpgsub{color:#8595ad;font-size:12px;white-space:nowrap}",
   ".admtop .admsp{flex:1}",
   /* enlaces de ecosistema en la barra superior (cfg.topRight) */
   ".admtop .admtR{color:#9fb0c6;text-decoration:none;font:600 13px -apple-system,Segoe UI,sans-serif;padding:5px 9px;border-radius:8px;transition:color .15s,background .15s}",
   ".admtop .admtR:hover{color:#fff;background:#13203a}",
   ".admtop .admtR-cta{color:#04110b;background:#7aa2ff}",
   ".admtop .admtR-cta:hover{background:#9bb8ff}",
   /* «Acceso»: enlace rotulado con icono escudo verde fósforo, coherente con la barra */
   ".admtop .admtR-acceso{display:inline-flex;align-items:center;gap:6px}",
   ".admtop .admtR-acceso .admtR-ic{display:inline-grid;place-items:center;width:16px;height:16px}",
   ".admtop .admtR-acceso .admtR-ic svg{width:16px;height:16px;color:#3df08a;filter:drop-shadow(0 0 2px rgba(61,240,138,.5))}",
   "@media(max-width:760px){.admtop .admpgsub{display:none}.admtop .admtR:not(.admtR-cta):not(.admtR-acceso){display:none}}",
   /* en móvil, «Acceso» conserva el escudo pero oculta el rótulo para no saturar la barra */
   "@media(max-width:760px){.admtop .admtR-acceso .admtR-lbl{display:none}}",
   /* conmutador de pestañas en la barra superior (p.ej. Planificar ↔ Calendario) */
   ".admtop .admseg{display:inline-flex;align-items:center;gap:2px;background:#0e1420;border:1px solid #1e2940;border-radius:10px;padding:2px}",
   ".admtop .admseg a{display:inline-flex;align-items:center;gap:6px;color:#9fb0c6;text-decoration:none;font:600 12.5px -apple-system,Segoe UI,sans-serif;padding:5px 11px;border-radius:8px;transition:color .15s,background .15s;white-space:nowrap}",
   ".admtop .admseg a:hover{color:#fff;background:#13203a}",
   ".admtop .admseg a.on{color:#04110b;background:#3df08a}",
   ".admtop .admseg a svg{width:15px;height:15px;flex:none}",
   /* con «Acceso» + iconos-ventana en la barra, a ancho medio (≤880) el conmutador pasa a
    * icono-solo para que la MARCA (Admira · tv) no se colapse. Los títulos siguen en tooltip. */
   /* #8073: ☰ Opciones · ▤ Avanzado · ⌘ Experto llevan rótulo hasta 720 px (canon de la suite); para que quepan, el
    * conmutador y «Acceso» pasan antes a icono-solo (≤1280). Títulos y aria-label se quedan. */
   "@media(max-width:1280px){.admtop .admseg a .lbl{display:none}.admtop .admtR-acceso .admtR-lbl{display:none}}",
   /* el subtítulo de página (p.ej. «Parrilla por Xpacio», ~245px) es lo más ancho de la barra:
    * con 4 pestañas + extras (Playlists/Acceso/CTA) solo cabe todo a partir de ~1013px, así que
    * se oculta hasta ≤1100 para garantizar cero scroll horizontal y que la marca no se colapse
    * (la marca «Admira · tv» y el <title> ya dan contexto de la página). */
   "@media(max-width:1100px){.admtop .admpgsub{display:none}}",
   /* móvil estrecho: con 4 pestañas (Parrilla·Flota·Planificar·Calendario) + CTA de página
    * (p.ej. «Ver canal» en /parrilla) + Acceso + toggles, la barra se comprime para NO desbordar
    * (cero scroll horizontal a 375px): se reducen los gaps y el padding del conmutador. */
   "@media(max-width:560px){.admtop{gap:7px;padding:0 8px}.admtop .admseg{gap:1px}.admtop .admseg a{padding:5px 8px}}",
   "@media(max-width:400px){.admtop{gap:5px}.admtop .admseg a{padding:5px 6px}}",
   /* sidebar */
   ".admside{position:fixed;left:0;top:var(--admtb);bottom:0;width:var(--admnw);background:#080b12;border-right:1px solid #1e2940;",
     "z-index:40;display:flex;flex-direction:column;gap:3px;padding:10px 9px;overflow-x:hidden;overflow-y:auto;",
     "transition:width .18s ease;scrollbar-width:thin}",
   ".admside::-webkit-scrollbar{width:6px}.admside::-webkit-scrollbar-thumb{background:#1e2940;border-radius:3px}",
   ".admni{display:flex;align-items:center;gap:13px;width:100%;padding:9px 10px;border-radius:11px;border:1px solid transparent;",
     "background:transparent;color:#cdd8e8;font:600 13px -apple-system,Segoe UI,sans-serif;cursor:pointer;",
     "text-decoration:none;white-space:nowrap;overflow:hidden;text-align:left;position:relative}",
   ".admni:hover{background:#13203a;border-color:#26385e;color:#fff}",
   ".admni.on{background:rgba(122,162,255,.13);border-color:#2a3a66;color:#fff}",
   ".admni.on::before{content:'';position:absolute;left:1px;top:8px;bottom:8px;width:3px;border-radius:3px;background:#7aa2ff}",
   ".admni .ic{flex:none;width:24px;height:24px;display:grid;place-items:center}",
   /* iconos Matrix: verde fósforo + glow, heredan currentColor */
   ".admni .ic svg{width:20px;height:20px;display:block;color:#3df08a;filter:drop-shadow(0 0 2.5px rgba(61,240,138,.5));transition:color .15s,filter .15s}",
   ".admni:hover .ic svg{color:#8effc4;filter:drop-shadow(0 0 5px rgba(61,240,138,.85))}",
   ".admni.on .ic svg{color:#9dffce;filter:drop-shadow(0 0 6px rgba(61,240,138,.95))}",
   ".admlinks a .dic{display:inline-grid;place-items:center;width:18px;height:18px;vertical-align:-4px;margin-right:8px}",
   ".admlinks a .dic svg{width:15px;height:15px;color:#3df08a;filter:drop-shadow(0 0 2px rgba(61,240,138,.45))}",
   ".admlinks a:hover .dic svg{color:#8effc4}",
   ".admni .t{transition:opacity .12s}",
   "@media(min-width:681px){html.admnav:not(.admnav-open) .admni:hover::after{content:attr(title);position:absolute;left:calc(100% + 12px);top:50%;transform:translateY(-50%);background:#0e1420;border:1px solid #26385e;color:#cdd8e8;padding:5px 9px;border-radius:7px;font:600 12px -apple-system,Segoe UI,sans-serif;white-space:nowrap;z-index:60;box-shadow:0 6px 18px #0008;pointer-events:none}}",
   /* submenú de Apps: acceso directo a las 20 apps desde el sidebar (flyout desktop · acordeón móvil) */
   ".admni-grp{position:relative}",
   ".admni-caret{position:absolute;top:8px;right:7px;width:22px;height:22px;border:0;background:transparent;color:#8595ad;cursor:pointer;display:grid;place-items:center;border-radius:6px;padding:0;z-index:2}",
   ".admni-caret:hover{color:#8effc4;background:#13203a}",
   ".admni-caret svg{width:13px;height:13px;transition:transform .18s ease}",
   ".admni-grp.admsub-open .admni-caret svg{transform:rotate(90deg)}",
   ".admni-caret:focus-visible{outline:2px solid #3df08a;outline-offset:1px}",
   /* colapsado en desktop: sin caret (el flyout abre por hover/foco sobre el icono) */
   "@media(min-width:681px){html.admnav:not(.admnav-open) .admni-caret{display:none}}",
   ".admsub{margin:0;padding:0;list-style:none}",
   ".admsub[hidden]{display:none}",
   ".admsi{display:flex;align-items:center;gap:10px;padding:7px 9px;border-radius:9px;color:#cdd8e8;text-decoration:none;",
     "font:600 12.5px -apple-system,Segoe UI,sans-serif;white-space:nowrap;border:1px solid transparent}",
   ".admsi:hover{background:#13203a;border-color:#26385e;color:#fff}",
   ".admsi:focus-visible{outline:2px solid #3df08a;outline-offset:1px}",
   ".admsi.on{background:rgba(122,162,255,.13);border-color:#2a3a66;color:#fff}",
   ".admsi .mic{flex:none;width:18px;height:18px;display:grid;place-items:center}",
   ".admsi .mic svg{width:16px;height:16px;color:#3df08a;filter:drop-shadow(0 0 2px rgba(61,240,138,.45));transition:color .15s,filter .15s}",
   ".admsi:hover .mic svg{color:#8effc4;filter:drop-shadow(0 0 4px rgba(61,240,138,.8))}",
   ".admsi .mnm{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis}",
   ".admsi .mdot{flex:none;width:7px;height:7px;border-radius:50%}",
   ".admsi .mdot.live{background:#3df08a;box-shadow:0 0 6px #3df08a}",
   ".admsi .mdot.wip{background:transparent;border:1.5px solid #f5b431}",
   /* desktop: flyout fijo — position:fixed escapa del overflow del sidebar (sin scroll horizontal) */
   "@media(min-width:681px){",
     ".admsub{position:fixed;top:0;left:0;width:250px;max-height:74vh;overflow-y:auto;background:#0b1119;border:1px solid #26385e;",
       "border-radius:12px;padding:6px;z-index:60;box-shadow:0 14px 40px #000b;scrollbar-width:thin}",
     ".admsub::-webkit-scrollbar{width:6px}.admsub::-webkit-scrollbar-thumb{background:#1e2940;border-radius:3px}",
   "}",
   /* móvil (drawer): acordeón embebido bajo el ítem Apps */
   "@media(max-width:680px){",
     ".admsub{display:flex;flex-direction:column;gap:1px;margin:2px 0 4px 10px;padding:2px 0 2px 8px;border-left:1px solid #1e2940}",
   "}",
   ".admsep{height:1px;background:#1e2940;margin:7px 6px}",
   ".admspace{flex:1;min-height:6px}",
   ".admfoot{padding:6px 10px;color:#8595ad;font:600 11px ui-monospace,monospace;white-space:nowrap;overflow:hidden}",
   "html.admnav:not(.admnav-open) .admni .t,html.admnav:not(.admnav-open) .admfoot{opacity:0;pointer-events:none}",
   /* panel detalle */
   ".admdet{position:fixed;top:var(--admtb);right:0;bottom:0;width:var(--admdw,320px);background:#080b12;border-left:1px solid #1e2940;",
     "z-index:40;transform:translateX(100%);transition:transform .18s ease;overflow-y:auto;padding:14px 14px 30px;",
     "display:flex;flex-direction:column;gap:12px;color:#cdd8e8;font:14px -apple-system,Segoe UI,sans-serif;scrollbar-width:thin}",
   ".admdet::-webkit-scrollbar{width:6px}.admdet::-webkit-scrollbar-thumb{background:#1e2940;border-radius:3px}",
   "html.admnav.admnav-det .admdet{transform:none}",
   ".admdet .hd{display:flex;align-items:center;gap:8px;font-size:15px;font-weight:800}",
   ".admdet .pro{font:700 9.5px ui-monospace,monospace;color:#7aa2ff;border:1px solid #2a3a66;border-radius:999px;padding:1px 6px;letter-spacing:.5px}",
   ".admsec{background:#0e131c;border:1px solid #1e2940;border-radius:12px;padding:10px 12px}",
   ".admsec h4{margin:0 0 6px;font:700 11px ui-monospace,monospace;color:#8595ad;text-transform:uppercase;letter-spacing:.5px}",
   ".admrow{display:flex;justify-content:space-between;gap:10px;padding:3px 0;font-size:12.5px;color:#8595ad}",
   ".admrow b{color:#cdd8e8;font-weight:700;font-family:ui-monospace,monospace}",
   ".admkeys{font:11.5px ui-monospace,monospace;color:#8595ad;line-height:1.9}",
   ".admlinks{display:flex;flex-direction:column;gap:6px}",
   ".admlinks a{color:#cdd8e8;text-decoration:none;font-size:13px;font-weight:600;padding:6px 9px;border-radius:8px;border:1px solid #1e2940;background:#0e1420}",
   ".admlinks a:hover{border-color:#7aa2ff;color:#fff}",
   ".admscrim{position:fixed;inset:0;background:#000a;z-index:39;display:none}",
   /* panel EXPERTO inferior (consola) — respeta sidebar/detalle vía --admnw/--admrw (edge-to-edge en móvil) */
   ".admexp{position:fixed;left:var(--admnw);right:var(--admrw);bottom:0;height:var(--admexph,200px);z-index:44;",
     "background:#080b12;border-top:1px solid #1e2940;display:none;flex-direction:column;overflow:hidden;",
     "color:#cdd8e8;font:14px -apple-system,Segoe UI,sans-serif}",
   "html.admnav.admnav-exp .admexp{display:flex}",
   ".admexp .admexp-hd{display:flex;align-items:center;gap:8px;padding:10px 14px 6px;font-size:14px;font-weight:800;color:#cdd8e8}",
   ".admexp .admexp-bd{display:flex;flex-direction:column;gap:6px;min-height:0;flex:1;padding:2px 14px 10px;font:12.5px ui-monospace,monospace;color:#8595ad}",
   /* asas de arrastre (raíles redimensionables) — role=separator */
   ".admrz{position:fixed;z-index:46;background:transparent;touch-action:none}",
   ".admrz:hover,.admrz.drag{background:rgba(61,240,138,.28)}",
   ".admrz:focus-visible{outline:2px solid #3df08a;outline-offset:-2px}",
   ".admrz-side{top:var(--admtb);bottom:0;left:var(--admnw);width:8px;margin-left:-4px;cursor:col-resize;display:none}",
   ".admrz-det{top:var(--admtb);bottom:0;right:var(--admrw);width:8px;margin-right:-4px;cursor:col-resize;display:none}",
   ".admrz-exp{position:absolute;top:0;left:0;right:0;height:8px;margin-top:-4px;cursor:row-resize}",
   /* drag SOLO en desktop (>820px): en móvil el sidebar es drawer y el detalle es min(320px,86vw) */
   "@media(min-width:821px){html.admnav.admnav-open .admrz-side{display:block}html.admnav.admnav-det .admrz-det{display:block}}",
   "@media(max-width:820px){.admrz-exp{display:none}}",
   /* accesibilidad: skip-link, focus visible por teclado, reduced-motion */
   ".admskip{position:fixed;left:8px;top:-60px;z-index:70;background:#3df08a;color:#04110b;font:700 13px -apple-system,Segoe UI,sans-serif;padding:9px 14px;border-radius:9px;text-decoration:none;transition:top .15s}",
   ".admskip:focus{top:8px;outline:2px solid #04110b;outline-offset:2px}",
   ".admtop a:focus-visible,.admtop button:focus-visible,.admni:focus-visible,.admlinks a:focus-visible,.admseg a:focus-visible,.admhome:focus-visible{outline:2px solid #3df08a;outline-offset:2px;border-radius:8px}",
   /* ── Overlay de atajos de teclado (g+tecla · ?) — estilo Matrix ── */
   ".admhelp{position:fixed;inset:0;z-index:200;display:none;align-items:center;justify-content:center;padding:20px;background:rgba(2,10,6,.82);backdrop-filter:blur(3px);-webkit-backdrop-filter:blur(3px);box-sizing:border-box}",
   ".admhelp.open{display:flex}",
   ".admhelp-card{width:min(560px,92vw);max-height:84vh;overflow:auto;box-sizing:border-box;background:#0a1410;border:1px solid #1c3b2a;border-radius:14px;box-shadow:0 0 0 1px rgba(61,240,138,.12),0 24px 70px #000c,0 0 40px rgba(61,240,138,.08);padding:20px 22px;color:#cdd8e8}",
   ".admhelp-hd{display:flex;align-items:center;justify-content:space-between;gap:12px;margin:0 0 14px}",
   ".admhelp-hd h2{margin:0;font:700 14px ui-monospace,monospace;color:#3df08a;letter-spacing:.5px;text-transform:uppercase;text-shadow:0 0 8px rgba(61,240,138,.4)}",
   ".admhelp-x{background:none;border:1px solid #234;border-radius:8px;color:#8595ad;font:700 14px ui-monospace,monospace;width:30px;height:30px;cursor:pointer;line-height:1;flex:0 0 auto}",
   ".admhelp-x:hover,.admhelp-x:focus-visible{color:#3df08a;border-color:#3df08a;outline:none}",
   ".admhelp-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:8px 16px}",
   ".admhelp-row{display:flex;align-items:center;gap:9px;font:12.5px ui-monospace,monospace;color:#9fb0c4;min-width:0}",
   ".admhelp-row .lb{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}",
   ".admhelp kbd{display:inline-block;min-width:16px;text-align:center;padding:2px 6px;background:#04110b;border:1px solid #235c3e;border-bottom-width:2px;border-radius:6px;color:#3df08a;font:700 11px ui-monospace,monospace;box-shadow:0 0 6px rgba(61,240,138,.15);flex:0 0 auto}",
   ".admhelp-ft{margin:14px 0 0;padding-top:12px;border-top:1px solid #16281e;font:11px ui-monospace,monospace;color:#5f7085;line-height:1.9}",
   "@media(prefers-reduced-motion:reduce){*,*::before,*::after{animation-duration:.001ms!important;animation-iteration-count:1!important;transition-duration:.001ms!important;scroll-behavior:auto!important}}",
   "@media(max-width:680px){",
     "html.admnav{padding-left:0;padding-right:0}",
     ".admside{width:238px;transform:translateX(-100%);transition:transform .2s ease;box-shadow:12px 0 40px #000c}",
     "html.admnav.admnav-open .admside{transform:none}",
     "html.admnav:not(.admnav-open) .admni .t,html.admnav:not(.admnav-open) .admfoot{opacity:1;pointer-events:auto}",
     "html.admnav.admnav-open .admscrim{display:block}",
     ".admdet{width:min(320px,86vw)}",
     ".admexp{left:0;right:0}",
   "}"
  ].join("");

  var _esc=function(x){return String(x==null?'':x).replace(/[<>&"]/g,function(c){return {'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;'}[c];});};
  function appsSubHTML(){
    var cur=_norm(location.pathname);
    var items=APPS.map(function(a){
      var on=(_norm('/'+a.s)===cur);
      // «Online» = la app está disponible. OJO: el «En antena» de la sección
      // «Red en antena» (más abajo) NO es esto — ahí significa pantallas
      // EMITIENDO, que es el término correcto de un canal DOOH y se queda.
      var stTxt=a.st==='live'?'Online':'Coming soon';
      return '<a class="admsi'+(on?' on':'')+'" role="menuitem" href="/'+a.s+'/" tabindex="-1"'+(on?' aria-current="page"':'')+
        ' aria-label="'+_esc(a.nm)+' — '+stTxt+'">'+
        '<span class="mic" aria-hidden="true">'+IC(a.s)+'</span>'+
        '<span class="mnm">'+_esc(a.nm)+'</span>'+
        '<span class="mdot '+a.st+'" aria-hidden="true"></span>'+
      '</a>';
    }).join("");
    return '<div class="admsub" id="admAppsSub" role="menu" aria-label="Aplicaciones" hidden>'+items+'</div>';
  }
  function appsGroupHTML(i){
    var on=(i.k===active);
    return '<div class="admni-grp" id="admAppsGrp">'+
      '<a class="admni'+(on?' on':'')+'" id="admAppsLink" href="'+i.h+'"'+(on?' aria-current="page"':'')+' title="'+i.t+' — atajo a las 20 apps"><span class="ic">'+IC(i.k)+'</span><span class="t">'+i.t+'</span></a>'+
      '<button class="admni-caret" id="admAppsCaret" type="button" aria-expanded="false" aria-controls="admAppsSub" aria-label="Desplegar las 20 apps">'+
        '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>'+
      '</button>'+
      appsSubHTML()+
    '</div>';
  }
  function navHTML(){
    var lis=ITEMS.map(function(i){
      if(i.k==='apps') return appsGroupHTML(i);
      return '<a class="admni'+(i.k===active?' on':'')+'" href="'+i.h+'"'+(i.blank?' target="_blank" rel="noopener"':'')+(i.k===active?' aria-current="page"':'')+' title="'+i.t+'"><span class="ic">'+IC(i.k)+'</span><span class="t">'+i.t+'</span></a>';
    }).join("");
    return '<aside class="admside" id="admSide" aria-label="Navegación">'+lis+
      (cfg.extraNav||'')+
      '<div class="admspace"></div>'+
      '<div class="admsep"></div>'+
      '<a class="admni" href="https://www.xpaceos.com/control/" target="_blank" rel="noopener" title="Control de propietario (XpaceOS)"><span class="ic">'+IC('control')+'</span><span class="t">Control ↗</span></a>'+
      '<div class="admfoot" id="admFoot">'+VER+'</div>'+
    '</aside>';
  }
  function detHTML(){
    var links=ITEMS.map(function(i){return '<a href="'+i.h+'"'+(i.blank?' target="_blank" rel="noopener"':'')+'><span class="dic">'+IC(i.k)+'</span>'+i.t+'</a>';}).join("");
    return '<aside class="admdet" id="admDet" aria-label="Detalle">'+
      '<div class="hd">Detalle <span class="pro">PRO</span></div>'+
      (cfg.detailTop||'')+
      '<div class="admsec"><h4>Red en antena</h4>'+
        '<div class="admrow"><span>Pantallas</span><b id="adm-d-scr">—</b></div>'+
        '<div class="admrow"><span>En antena</span><b id="adm-d-air">—</b></div>'+
        '<div class="admrow"><span>Circuitos</span><b id="adm-d-cir">—</b></div>'+
      '</div>'+
      '<div class="admsec"><h4>Sistema</h4>'+
        '<div class="admrow"><span>Página</span><b id="adm-d-page">'+(title||active||'—')+'</b></div>'+
        '<div class="admrow"><span>Fuente</span><b>api.admira.store</b></div>'+
        '<div class="admrow"><span>API</span><b id="adm-d-api">—</b></div>'+
        '<div class="admrow"><span>Hora</span><b id="adm-d-time">—</b></div>'+
        '<div class="admrow"><span>Versión</span><b id="adm-d-ver">'+VER+'</b></div>'+
      '</div>'+
      '<div class="admsec"><h4>Atajos</h4><div class="admkeys">m menú · d detalle</div></div>'+
      '<div class="admsec"><h4>Navegación</h4><div class="admlinks">'+links+'</div></div>'+
    '</aside>';
  }
  function expHTML(){
    // Panel EXPERTO inferior (placeholder). El asa .admrz-exp redimensiona el alto (borde superior).
    return '<aside class="admexp" id="admExp" aria-label="Modo experto" aria-hidden="true">'+
      '<div class="admrz admrz-exp" id="admRzExp" aria-label="Redimensionar consola experto"></div>'+
      '<div class="admexp-hd">⌘ EXPERTO · CLI</div>'+
      '<div class="admexp-bd">'+
        '<div id="admExpLog" role="log" style="flex:1;min-height:0;overflow:auto;white-space:pre-wrap"></div>'+
        '<form id="admExpForm" autocomplete="off" style="display:flex;gap:8px;align-items:center">'+
          '<span aria-hidden="true">›</span>'+
          '<input id="admExpIn" type="text" placeholder="/help" spellcheck="false" aria-label="Orden del CLI" style="flex:1;background:#0b1220;color:#e8eef8;border:1px solid #243044;border-radius:8px;padding:8px 10px;font:inherit">'+
          '<button type="submit" style="background:#123048;color:#9fd8ff;border:1px solid #2a7fa6;border-radius:8px;padding:8px 10px;cursor:pointer">Ejecutar</button>'+
        '</form></div></aside>';
  }
  function emiSwitchHTML(){
    // Conmutador de emisión Parrilla · Flota · Planificar ↔ Calendario, disponible en TODA página del chrome.
    // «Parrilla» (/parrilla/) va PRIMERO, delante de «Flota». «Flota» (antena) precede a «Planificar»;
    // ambas viven en /cms.html (Flota = la red en antena, Planificar = ?prog=1 la parrilla). Se distinguen por prog.
    var isProg=/(?:^|[?&])prog=1(?:&|$)/.test(location.search);
    var onFlota=(active==='flota');
    return '<span class="admseg" role="group" aria-label="Emisión">'+
      '<a class="'+(active==='parrilla'?'on':'')+'" href="/parrilla/" aria-label="Parrilla" title="Parrilla — la parrilla de emisión">'+IC('parrilla')+'<span class="lbl">Parrilla</span></a>'+
      '<a class="'+(onFlota&&!isProg?'on':'')+'" href="/cms.html" aria-label="Flota" title="Flota — la red en antena">'+IC('flota')+'<span class="lbl">Flota</span></a>'+
      '<a class="'+(onFlota&&isProg?'on':'')+'" href="/cms.html?prog=1" aria-label="Planificar emisión" title="Planificar emisión — programar la parrilla">'+IC('programar')+'<span class="lbl">Planificar</span></a>'+
      '<a class="'+(active==='calendar'?'on':'')+'" href="/cms/calendar/" aria-label="Calendario de emisión" title="Calendario de emisión">'+IC('calendar')+'<span class="lbl">Calendario</span></a>'+
    '</span>';
  }
  function topHTML(){
    return '<header class="admtop">'+
      '<button class="admtog" id="admNavTog" aria-label="Plegar o desplegar el menú" aria-expanded="false" title="Plegar / desplegar menú (m)">☰</button>'+
      // Menú superior de marca (#8073): el logotipo ADmiraNeXT de toda la suite, y el producto detrás.
      '<span class="admbrand"><a href="/" class="admhome" title="Volver a la home · Admira.tv" aria-label="ADmiraNeXT · Inicio de admira.tv"><span class="yk-wm-admira">ADmira</span><span class="yk-wm-n">N</span><span class="yk-wm-e">e</span><span class="yk-wm-x">X</span><span class="yk-wm-t">T</span></a> · <b>'+brandTag+'</b></span>'+
      (title?'<span class="admpgsub">'+title+'</span>':'')+
      '<span class="admsp"></span>'+
      emiSwitchHTML()+
      (cfg.topRight||'')+
      // «Acceso» vive en el menú superior, a la izquierda de los iconos-ventana (detalle/experto
      // o, en la home, AVANZADO/EXPERTO de admira-frame). Antes era un ítem de la lanzadera.
      '<a class="admtR admtR-acceso" href="/users/" title="Usuarios y proyectos · zona protegida" aria-label="Usuarios y proyectos"><span class="admtR-ic" aria-hidden="true">'+IC('accesscontrol')+'</span><span class="admtR-lbl">Acceso</span></a>'+
      '<button class="admtog" id="admDetTog" title="Panel de detalle (d)" aria-label="Panel de detalle" aria-expanded="false"><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true" focusable="false"><rect x="3" y="4" width="18" height="16" rx="2"/><line x1="15" y1="4" x2="15" y2="20"/></svg></button>'+
      '<button class="admtog" id="admExpTog" title="Modo experto (e)" aria-label="Modo experto" aria-expanded="false"><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><rect x="3" y="4.5" width="18" height="15" rx="2"/><path d="M7 9l3 3-3 3M13 15h4"/></svg></button>'+
    '</header>';
  }

  function init(){
    var st=document.createElement('style'); st.id='admnav-css'; st.textContent=CSS; document.head.appendChild(st);
    document.documentElement.classList.add('admnav');
    var holder=document.createElement('div');
    holder.innerHTML = '<a class="admskip" href="#admskip-target">Saltar al contenido</a>'+topHTML()+navHTML()+detHTML()+expHTML()+
      '<div class="admrz admrz-side" id="admRzSide" aria-label="Redimensionar menú lateral"></div>'+
      '<div class="admrz admrz-det" id="admRzDet" aria-label="Redimensionar panel de detalle"></div>'+
      '<div class="admscrim" id="admScrim"></div>';
    document.body.prepend.apply(document.body, Array.prototype.slice.call(holder.childNodes));
    var _skip=document.querySelector('.admskip');
    if(_skip) _skip.addEventListener('click',function(e){ e.preventDefault(); var m=document.querySelector('main,[role=main],.wrap,#view,#mupi,#stage')||document.querySelector('h1'); if(m){ m.setAttribute('tabindex','-1'); try{m.focus();}catch(_){} m.scrollIntoView(); } });

    var html=document.documentElement;
    var navTog=document.getElementById('admNavTog');
    var detTog=document.getElementById('admDetTog');
    function setNav(open){ html.classList.toggle('admnav-open',open); try{localStorage.setItem('cms_nav_open',open?'1':'0')}catch(_){} if(navTog){navTog.textContent=open?'«':'☰'; navTog.title=open?'Contraer menú (m)':'Desplegar menú (m)'; navTog.setAttribute('aria-expanded',open?'true':'false');} }
    function pingApi(){ var e=document.getElementById('adm-d-api'); if(!e)return; e.textContent='…'; var t0=(new Date()).getTime();
      fetch('https://api.admira.store/pay/list?_h='+t0,{cache:'no-store'}).then(function(r){ e.textContent=(r.ok?'ok':('HTTP '+r.status))+' · '+((new Date()).getTime()-t0)+'ms'; }).catch(function(){ e.textContent='sin conexión'; }); }
    function loadNet(){ var scrEl=document.getElementById('adm-d-scr'); if(!scrEl) return;
      var airEl=document.getElementById('adm-d-air'), cirEl=document.getElementById('adm-d-cir');
      fetch('https://api.admira.store/grid/screens',{cache:'no-store'}).then(function(r){return r.json();}).then(function(d){
        var scr=(d.screens||[]).filter(function(x){return x&&x.screen;});
        scrEl.textContent=scr.length;
        var cirs={}; scr.forEach(function(s){ if(s.circuit) cirs[s.circuit]=1; }); if(cirEl) cirEl.textContent=Object.keys(cirs).length||'—';
        if(airEl){ airEl.textContent='…';
          Promise.all(scr.map(function(s){ return fetch('https://api.admira.store/signage/now?screen='+encodeURIComponent(s.screen),{cache:'no-store'}).then(function(r){return r.ok?r.json():null;}).catch(function(){return null;}); })).then(function(arr){
            var now=(new Date()).getTime(), live=0; arr.forEach(function(o){ var it=o&&(o.item||o); if(it&&it.ts&&(now-it.ts)<180000) live++; }); airEl.textContent=live;
          });
        }
      }).catch(function(){ scrEl.textContent='sin conexión'; if(airEl)airEl.textContent='—'; if(cirEl)cirEl.textContent='—'; });
    }
    function setDet(open){ html.classList.toggle('admnav-det',open); if(detTog){detTog.classList.toggle('on',open); detTog.setAttribute('aria-expanded',open?'true':'false');} try{localStorage.setItem('cms_det_open',open?'1':'0')}catch(_){} if(open){tick();pingApi();loadNet();} }
    function tick(){ var e=document.getElementById('adm-d-time'); if(e)e.textContent=new Date().toLocaleTimeString('es-ES'); if(typeof cfg.onDetail==='function'){try{cfg.onDetail();}catch(_){}} }
    window.admToggleNav=function(){setNav(!html.classList.contains('admnav-open'));};
    window.admToggleDet=function(){setDet(!html.classList.contains('admnav-det'));};
    if(navTog)navTog.onclick=window.admToggleNav;
    if(detTog)detTog.onclick=window.admToggleDet;
    var scrim=document.getElementById('admScrim'); if(scrim)scrim.onclick=function(){setNav(false);};

    // Modo experto: toggle NUEVO a la derecha del detalle. El estado abierto NO se persiste (arranca cerrado).
    var expTog=document.getElementById('admExpTog'), expEl=document.getElementById('admExp');
    function setExp(open){ html.classList.toggle('admnav-exp',open); if(expTog){expTog.classList.toggle('on',open); expTog.setAttribute('aria-expanded',open?'true':'false');} if(expEl)expEl.setAttribute('aria-hidden',open?'false':'true'); }
    window.admToggleExp=function(){setExp(!html.classList.contains('admnav-exp'));};
    if(expTog)expTog.onclick=window.admToggleExp;

    // Raíles REDIMENSIONABLES (Pointer Events): sidebar (ancho), detalle (ancho), experto (alto).
    (function(){
      function clamp(v,lo,hi){ return Math.max(lo, Math.min(hi, v)); }
      function num(k,def){ var v; try{v=parseFloat(localStorage.getItem(k));}catch(_){} return (v&&isFinite(v))?v:def; }
      var sideW=num('admnav_w_side',238), detW=num('admnav_w_det',320), expH=num('admnav_h_exp',200);
      function hiSide(){ return Math.min(420, window.innerWidth-120); }
      function hiDet(){ return Math.min(560, window.innerWidth-120); }
      function hiExp(){ return Math.round(window.innerHeight*0.6); }
      function applySide(v){ sideW=v; html.style.setProperty('--admow', v+'px'); }
      function applyDet(v){ detW=v; html.style.setProperty('--admdw', v+'px'); }
      function applyExp(v){ expH=v; html.style.setProperty('--admexph', v+'px'); }

      function mk(el, cfg){
        if(!el) return null;
        el.setAttribute('role','separator');
        el.setAttribute('aria-orientation', cfg.orient);
        el.setAttribute('tabindex','0');
        el.setAttribute('aria-valuemin', cfg.min);
        var dragging=false;
        function set(v, save){ v=Math.round(clamp(v, cfg.min, cfg.hi())); cfg.apply(v); el.setAttribute('aria-valuenow', v); el.setAttribute('aria-valuemax', Math.round(cfg.hi())); if(save!==false){ try{localStorage.setItem(cfg.key, v);}catch(_){} } }
        cfg.set=set;
        el.addEventListener('pointerdown',function(e){ e.preventDefault(); dragging=true; el.classList.add('drag'); document.body.style.userSelect='none'; try{el.setPointerCapture(e.pointerId);}catch(_){} });
        el.addEventListener('pointermove',function(e){ if(!dragging)return; set(cfg.from(e), false); });
        function end(e){ if(!dragging)return; dragging=false; el.classList.remove('drag'); document.body.style.userSelect=''; try{el.releasePointerCapture(e.pointerId);}catch(_){} set(cfg.get(), true); }
        el.addEventListener('pointerup',end);
        el.addEventListener('pointercancel',end);
        el.addEventListener('keydown',function(e){ var d=cfg.dir(e.key); if(!d)return; e.preventDefault(); set(cfg.get()+d*16, true); });
        el.addEventListener('dblclick',function(){ set(cfg.def, true); });
        set(cfg.get(), false); // aplica y clampa al viewport en el arranque (sin re-guardar)
        return cfg;
      }

      var rzSide=mk(document.getElementById('admRzSide'),{ orient:'vertical', min:180, def:238, key:'admnav_w_side',
        hi:hiSide, get:function(){return sideW;}, apply:applySide, from:function(e){return e.clientX;},
        dir:function(k){return k==='ArrowRight'?1:k==='ArrowLeft'?-1:0;} });
      var rzDet=mk(document.getElementById('admRzDet'),{ orient:'vertical', min:240, def:320, key:'admnav_w_det',
        hi:hiDet, get:function(){return detW;}, apply:applyDet, from:function(e){return window.innerWidth-e.clientX;},
        dir:function(k){return k==='ArrowLeft'?1:k==='ArrowRight'?-1:0;} });
      var rzExp=mk(document.getElementById('admRzExp'),{ orient:'horizontal', min:120, def:200, key:'admnav_h_exp',
        hi:hiExp, get:function(){return expH;}, apply:applyExp, from:function(e){return window.innerHeight-e.clientY;},
        dir:function(k){return k==='ArrowUp'?1:k==='ArrowDown'?-1:0;} });

      // Responsive: si el viewport encoge por debajo del tamaño guardado, re-clampa al vuelo (sin re-guardar).
      window.addEventListener('resize',function(){ if(rzSide)rzSide.set(sideW,false); if(rzDet)rzDet.set(detW,false); if(rzExp)rzExp.set(expH,false); });
    })();

    // Submenú de Apps: acceso directo a las 20 apps (flyout en desktop · acordeón en móvil)
    (function(){
      var grp=document.getElementById('admAppsGrp'), caret=document.getElementById('admAppsCaret'),
          sub=document.getElementById('admAppsSub'), link=document.getElementById('admAppsLink');
      if(!grp||!caret||!sub) return;
      var ct=0;
      function isMobile(){ return window.innerWidth<=680; }
      function collapsedDesktop(){ return !isMobile() && !html.classList.contains('admnav-open'); }
      function positionSub(){
        if(isMobile()){ sub.style.top=''; sub.style.left=''; sub.style.maxHeight=''; return; }
        var a=document.getElementById('admSide'); if(!a) return;
        var ar=a.getBoundingClientRect(), r=grp.getBoundingClientRect();
        sub.style.left=(ar.right+4)+'px';
        var h=sub.offsetHeight, maxTop=window.innerHeight-h-10, top=r.top;
        if(top>maxTop) top=Math.max(8,maxTop);
        sub.style.top=top+'px';
      }
      function setSub(open){
        grp.classList.toggle('admsub-open',open);
        caret.setAttribute('aria-expanded',open?'true':'false');
        if(open){ sub.hidden=false; positionSub(); } else { sub.hidden=true; sub.style.top=''; sub.style.left=''; }
      }
      caret.addEventListener('click',function(e){ e.preventDefault(); e.stopPropagation(); setSub(sub.hidden); });
      caret.addEventListener('keydown',function(e){ if(e.key==='ArrowDown'){ e.preventDefault(); setSub(true); var f=sub.querySelector('.admsi'); if(f)f.focus(); } });
      // hover / foco abre el flyout SOLO cuando el sidebar está colapsado en desktop (el icono no lleva caret)
      grp.addEventListener('mouseenter',function(){ if(collapsedDesktop()){ clearTimeout(ct); setSub(true); } });
      grp.addEventListener('mouseleave',function(){ if(collapsedDesktop()){ ct=setTimeout(function(){ setSub(false); },180); } });
      if(link) link.addEventListener('focus',function(){ if(collapsedDesktop()) setSub(true); });
      grp.addEventListener('focusout',function(e){ if(!grp.contains(e.relatedTarget)) setSub(false); });
      // navegación por teclado dentro del submenú
      sub.addEventListener('keydown',function(e){
        var items=Array.prototype.slice.call(sub.querySelectorAll('.admsi')), i=items.indexOf(document.activeElement);
        if(e.key==='ArrowDown'){ e.preventDefault(); (items[i+1]||items[0]).focus(); }
        else if(e.key==='ArrowUp'){ e.preventDefault(); (items[i-1]||items[items.length-1]).focus(); }
        else if(e.key==='Home'){ e.preventDefault(); items[0].focus(); }
        else if(e.key==='End'){ e.preventDefault(); items[items.length-1].focus(); }
      });
      document.addEventListener('keydown',function(e){ if(e.key==='Escape' && !sub.hidden){ setSub(false); try{caret.focus();}catch(_){} } });
      document.addEventListener('click',function(e){ if(!sub.hidden && !grp.contains(e.target)) setSub(false); });
      window.addEventListener('resize',function(){ if(!sub.hidden) positionSub(); });
      window.addEventListener('scroll',function(){ if(!sub.hidden && !isMobile()) positionSub(); },true);
    })();

    // PWA: manifest + service worker. Solo en páginas navegadas (aquí carga el chrome);
    // NO en la emisión empotrada (canal/signage con embed=mupi no cargan admira-nav.js).
    try{
      if(!document.querySelector('link[rel="manifest"]')){ var _ml=document.createElement('link'); _ml.rel='manifest'; _ml.href='/manifest.webmanifest'; document.head.appendChild(_ml); }
      if(!document.querySelector('link[rel="apple-touch-icon"]')){ var _at=document.createElement('link'); _at.rel='apple-touch-icon'; _at.href='/icon-192.png'; document.head.appendChild(_at); }
      if('serviceWorker' in navigator){ window.addEventListener('load',function(){ navigator.serviceWorker.register('/sw.js').catch(function(){}); }); }
    }catch(_){}

    var sn=null,sd=null; try{sn=localStorage.getItem('cms_nav_open');sd=localStorage.getItem('cms_det_open');}catch(_){}
    setNav(sn==null ? window.innerWidth>980 : sn==='1');
    setDet(sd==='1');
    var _netTk=0;
    setInterval(function(){ if(html.classList.contains('admnav-det')){ tick(); if(_netTk++ % 15 === 0) loadNet(); } },1000);

    // ── Overlay de ayuda de atajos (se construye al primer "?") ──
    var admHelpEl=null,_helpPrevFocus=null;
    function buildHelp(){
      var rows=SHORTCUTS.map(function(s){
        return '<div class="admhelp-row"><kbd>g</kbd><kbd>'+_esc(s.k)+'</kbd><span class="lb">'+_esc(s.t)+'</span></div>';
      }).join("");
      var el=document.createElement('div');
      el.className='admhelp'; el.id='admHelp';
      el.setAttribute('role','dialog'); el.setAttribute('aria-modal','true');
      el.setAttribute('aria-label','Atajos de teclado de admira.tv');
      el.innerHTML='<div class="admhelp-card" role="document">'
        +'<div class="admhelp-hd"><h2>Atajos de teclado</h2>'
        +'<button type="button" class="admhelp-x" id="admHelpX" aria-label="Cerrar ayuda">✕</button></div>'
        +'<div class="admhelp-grid">'+rows+'</div>'
        +'<p class="admhelp-ft">Pulsa <kbd>g</kbd> y luego la tecla para saltar de sección · <kbd>?</kbd> abre esta ayuda · <kbd>Esc</kbd> cierra</p>'
        +'</div>';
      document.body.appendChild(el);
      el.addEventListener('click',function(e){ if(e.target===el) closeHelp(); });
      el.querySelector('#admHelpX').addEventListener('click',closeHelp);
      el.addEventListener('keydown',function(e){ // focus trap ligero
        if(e.key!=='Tab')return;
        var f=el.querySelectorAll('button,[href],[tabindex]:not([tabindex="-1"])'); if(!f.length)return;
        var first=f[0],last=f[f.length-1];
        if(e.shiftKey){ if(document.activeElement===first){ e.preventDefault(); last.focus(); } }
        else { if(document.activeElement===last){ e.preventDefault(); first.focus(); } }
      });
      return el;
    }
    function openHelp(){
      if(!admHelpEl) admHelpEl=buildHelp();
      _helpPrevFocus=document.activeElement;
      admHelpEl.classList.add('open');
      var x=admHelpEl.querySelector('#admHelpX'); if(x)try{x.focus();}catch(_){}
    }
    function closeHelp(){
      if(!admHelpEl)return; admHelpEl.classList.remove('open');
      if(_helpPrevFocus&&_helpPrevFocus.focus)try{_helpPrevFocus.focus();}catch(_){}
    }

    // ── Teclas: g+tecla salta de sección · ? abre ayuda · m/d/e toggles del chrome ──
    var _gTimer=null,_gPending=false;
    function _clearG(){ _gPending=false; if(_gTimer){clearTimeout(_gTimer);_gTimer=null;} }
    document.addEventListener('keydown',function(e){
      var t=e.target, tag=(t&&t.tagName||'').toLowerCase();
      var typing=(tag==='input'||tag==='textarea'||tag==='select'||(t&&t.isContentEditable));
      if(admHelpEl && admHelpEl.classList.contains('open')){ // overlay abierto: Esc cierra
        if(e.key==='Escape'){ e.preventDefault(); closeHelp(); }
        return;
      }
      if(typing) return;
      if(e.metaKey||e.ctrlKey||e.altKey) return;
      if(e.key==='?'){ e.preventDefault(); _clearG(); openHelp(); return; }
      if(_gPending){
        var k=(e.key||'').toLowerCase(); _clearG();
        var sc=null; for(var i=0;i<SHORTCUTS.length;i++){ if(SHORTCUTS[i].k===k){ sc=SHORTCUTS[i]; break; } }
        if(sc){ e.preventDefault(); if(sc.blank){ window.open(sc.h,'_blank','noopener'); } else { location.href=sc.h; } }
        return;
      }
      if(e.key==='g'||e.key==='G'){ _gPending=true; if(_gTimer)clearTimeout(_gTimer); _gTimer=setTimeout(_clearG,1500); return; }
      if(e.key==='m'||e.key==='M')window.admToggleNav();
      else if(e.key==='d'||e.key==='D')window.admToggleDet();
      else if(e.key==='e'||e.key==='E')window.admToggleExp();
    });
    wireAvatarCli();
  }
  function wireAvatarCli(){
    var form=document.getElementById('admExpForm'), input=document.getElementById('admExpIn'), log=document.getElementById('admExpLog');
    if(!form||!input||!log) return;
    // The existing TV console delegates shared commands to the suite engine.
    // Its native actions remain available; the engine captures only its own commands.
    if(!window.__admiraCommandsLoader && !document.getElementById('admira-command-loader')){
      var suite=document.createElement('script');
      suite.id='admira-command-loader';suite.src='https://www.admiranext.com/suite/loader.js?v=20261013-alsea-1';suite.defer=true;
      document.head.appendChild(suite);
    }
    var HELP='Comandos en este navegador:\n/help — esta ayuda\n/marca [id|off] — cambia el aspecto con una marca (p. ej. /marca starbucks)\n/proyecto [id|off] — filtra pantallas, playlists y contenidos por cliente (solo superusuario)\n/avatar — estado y las tres opciones\n/avatar good — el calvo, cara 3D (facecap, 52 blendshapes)\n/avatar better — la chica web (Ready Player Me, gafas)\n/avatar best — Neo, MetaHuman; si el host de render está apagado, entra la chica\n/avatarON lo muestra · /avatarOFF lo oculta · /avatar reset vuelve al interruptor del proyecto';
    function write(text){ log.textContent += (log.textContent?'\n':'') + text; log.scrollTop=log.scrollHeight; }
    write('Admira.tv · CLI lista. Escribe /help.');
    form.addEventListener('submit', function(ev){
      ev.preventDefault();
      var raw=(input.value||'').trim(); if(!raw) return;
      input.value=''; write('› '+raw);
      var verb=raw.replace(/^\//,'').split(/\s+/)[0].toLowerCase();
      if(verb==='help'||verb==='ayuda'||verb==='?'){ write(HELP); return; }
      if(verb==='limpiar'||verb==='clear'){ log.textContent=''; return; }
      if(/^(marca|brand|marcablanca|proyecto|project)$/.test(verb)){
        // Filtro por marca y por cliente común a las cinco plataformas (encargo #5979): admira-contexto.js.
        if(window.AdmiraContextoTv) window.AdmiraContextoTv.ejecutar(raw, write);
        else write('El filtro de marca y proyecto aún está cargando. Inténtalo de nuevo.');
        return;
      }
      if(/^(avatar|avataron|avataroff|avatardigital|digitalavatar)$/.test(verb) || /^cli$/.test(verb) && /^(ayudante|helper)\b/i.test(raw.replace(/^\S+\s*/,''))){
        var run=function(){ var A=window.AdmiraAvatar||window.AvatarDigital; if(!A){ write('Avatar digital no disponible'); return; } Promise.resolve(A.handle(raw)).then(function(t){ if(t) write(String(t)); }); };
        if(window.AdmiraAvatar) run();
        else {
          var tag=document.querySelector('script[data-admira-avatar]');
          if(tag) tag.addEventListener('load', run, {once:true});
          else run();
        }
        return;
      }
      write('Comando desconocido. Escribe /help.');
    });
  }
  if(document.body) init(); else document.addEventListener('DOMContentLoaded',init);
})();


/* FILTRO POR MARCA Y POR CLIENTE (encargo #5979 · paraguas global, fase 2) — sustituye a la marca blanca propia.
 * admira-contexto.js carga el módulo común (shared/contexto.js + shared/marca-blanca.js) y registra /marca y
 * /proyecto. Las páginas que leen datos ya lo traen en el <head>; aquí se carga en las demás. */
(function(){
  if(window.AdmiraContextoTv||document.querySelector('script[src^="/admira-contexto.js"]')) return;
  var s=document.createElement('script');
  s.src='/admira-contexto.js?v='+encodeURIComponent(window.ADMIRA_VERSION||'contexto-1');
  s.async=true;
  (document.head||document.documentElement).appendChild(s);
})();

/* AVATAR DIGITAL (encargo avatar · 4-oct-2026) — SOLO BANDERA, sin comandos.
 * Se carga el cargador común de admiranext.com. Él decide si se ve: elección del
 * visitante guardada en este navegador > interruptor del proyecto «admira-tv» del panel
 * central (APAGADO) > apagado. Apagado no descarga el avatar: solo consulta la bandera.
 * Fuera a propósito: /cms (lleva su copiloto, admira-avatar.js), las pantallas de
 * emisión (canal, player, virtual-players, wall, signage), /tester (CSP estricta) y
 * cualquier página embebida en un iframe (el canal va dentro de MUPIs y players).
 * Sin data-brain: admira.tv no tiene /avatar-ask; pregunta al relevo central. */
(function(){
  try{ if(window.self!==window.top) return; }catch(e){ return; }
  var p=location.pathname||'/';
  if(/^\/(?:cms|canal|player|virtual-players|wall|signage|tester)(?:[\/.]|$)/i.test(p)) return;
  if(document.querySelector('script[src*="admira-avatar"],script[data-admira-avatar]')) return;
  var s=document.createElement('script');
  s.src='https://www.admiranext.com/assets/avatar.js?v=20261014-personajes-2';
  s.async=true;
  s.setAttribute('data-admira-avatar','');
  (document.head||document.documentElement).appendChild(s);
})();

/* Sello de versión con novedades (Merovingio, 06-10-2026). El cargador común de admiranext.com
 * (el mismo mecanismo que el avatar) lee el /version.json de este sitio y enseña sus novedades
 * al pasar el ratón por el sello. Fuera de iframes; él mismo se apaga en emisión/kiosco. */
(function(){
  try{ if(window.self!==window.top) return; }catch(e){ return; }
  if(/^\/(?:cms|canal|player|virtual-players|wall|signage|tester)(?:[\/.]|$)/i.test(location.pathname||'/')) return;
  if(document.querySelector('script[data-admira-sello-loader]')) return;
  var s=document.createElement('script');
  s.src='https://www.admiranext.com/assets/sello-novedades.js?v=20261006-sello-1';
  s.defer=true;
  s.setAttribute('data-admira-sello-loader','');
  (document.head||document.documentElement).appendChild(s);
})();
