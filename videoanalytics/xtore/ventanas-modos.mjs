// Ventanas de modos sobre la escena Xtore (Carlos, 16-12-2026):
// «enseñar el modo invisible y el modo depredador en dos ventanas idénticas a las de Mupi Virtual y
// Ojos Remotos pero arriba … la pantalla con 4 subpantallas que tienen que ser resizables, movibles y
// cerrables independientemente».
// Las dos ventanas de arriba pintan el Modo invisible y el Modo Depredador a la vez, leyendo el mismo
// <video> de la escena y las mismas detecciones del análisis: no abren otra cámara ni otro detector y
// no cambian la vista principal. Las cuatro ventanas se mueven por su barra de título, se redimensionan
// por la esquina (manteniendo 16:9) y se cierran con ×. Posición y tamaño se guardan en localStorage.
import {paintPredatorBackground, paintPredatorPeople} from './predator-view.mjs';
import {FILTERS, matches, describe, dominantColor, speedOf, attitudeFromSpeed, bikeTypeFromSpeed, ageBand, ageBucket, findPlateRegion} from './depredador-atributos.mjs';
import {estimateFace, estimatePlateYear, modelState} from './depredador-modelos.mjs';
// v2 (16-12-2026): interruptores Player Virtual / Player Real y de las ventanas de modos; Depredador térmico con objetivo, mirilla y sonido.

const KEY = 'xtore-ventanas-modos-v1';
const MARGIN = 0.008;

function installVentanasModos({document = globalThis.document, storage = globalThis.localStorage} = {}) {
  const $ = id => document.getElementById(id);
  const stage = $('stage');
  if (!stage) return null;
  const scene = $('scene'), roiBox = $('roi'), clean = $('clean-preview');

  function makeModeWindow(id, title) {
    const fig = document.createElement('figure');
    fig.id = id; fig.className = 'ventana-modo'; fig.setAttribute('aria-label', title);
    const canvas = document.createElement('canvas');
    canvas.width = 640; canvas.height = 360; canvas.setAttribute('aria-hidden', 'true');
    const note = document.createElement('p');
    note.className = 'ventana-nota';
    fig.append(canvas, note);
    stage.append(fig);
    return {fig, canvas, note};
  }
  const invisibleWin = makeModeWindow('ventana-invisible', 'Modo invisible');
  const predatorWin = makeModeWindow('ventana-depredador', 'Modo Depredador');

  const defs = [
    {key: 'invisible', el: invisibleWin.fig, title: 'Modo invisible', corner: 'tl', mode: true},
    {key: 'depredador', el: predatorWin.fig, title: 'Modo Depredador', corner: 'tr', mode: true},
    {key: 'mupi', el: $('signage'), title: 'Mupi virtual', corner: 'bl'},
    {key: 'ojos', el: $('mupi-directo'), title: 'Philips07 · Ojos Remotos del 04', corner: 'br'},
  ].filter(d => d.el);

  let state = {};
  try { state = JSON.parse(storage?.getItem(KEY) || '{}') || {}; } catch { state = {}; }
  const save = () => { try { storage?.setItem(KEY, JSON.stringify(state)); } catch {} };
  const st = key => (state[key] ||= {});
  // Por defecto las cuatro ventanas arrancan apagadas en cada carga (Carlos, 16-12-2026, t221u: «por defecto los 4 modos
  // están deseleccionados hasta que pulsemos los respectivos botones»). Se conserva dónde y de qué tamaño estaban.
  // Player Virtual y Player Real los apaga philips-preview.mjs; apagarlos solo oculta su ventana: el Mupi, su sincro
  // con la Philips07 y el relé al bus siguen igual.
  for (const k of ['invisible', 'depredador']) st(k).closed = true;
  // Opciones avanzadas (menú oculto con H por ventana; Carlos, 16-12-2026, t218u).
  const ADV_KEY = 'xtore-ventanas-avanzado-v1';
  let adv = {};
  try { adv = JSON.parse(storage?.getItem(ADV_KEY) || '{}') || {}; } catch { adv = {}; }
  adv.filters = adv.filters && typeof adv.filters === 'object' ? adv.filters : {};
  for (const k of ['person', 'car', 'motorcycle', 'bicycle']) adv.filters[k] = adv.filters[k] && typeof adv.filters[k] === 'object' ? adv.filters[k] : {};
  if (!Number.isFinite(adv.intensity)) adv.intensity = 1;
  if (typeof adv.labels !== 'boolean') adv.labels = true;
  const saveAdv = () => { try { storage?.setItem(ADV_KEY, JSON.stringify(adv)); } catch {} };

  let zTop = 6;
  const signage = $('signage');
  // El Mupi virtual es ventana siempre que haya cámara (también con solo un player encendido);
  // sin cámara ocupa toda la escena como player y no se gestiona.
  const managed = d => d.key !== 'mupi' || !signage?.classList.contains('standalone');
  const players = () => globalThis.xtorePlayers;

  function addChrome(d) {
    const el = d.el;
    el.classList.add('ventana-gestionada');
    el.dataset.ventana = d.key;
    let bar = el.querySelector(':scope > .ventana-barra');
    if (!bar) {
      bar = document.createElement('div');
      bar.className = 'ventana-barra';
      const label = document.createElement('span');
      label.className = 'ventana-titulo'; label.textContent = d.title;
      const close = document.createElement('button');
      close.type = 'button'; close.className = 'ventana-cerrar'; close.textContent = '×';
      close.setAttribute('aria-label', 'Cerrar ' + d.title); close.title = 'Cerrar ' + d.title;
      bar.append(label, close);
      el.append(bar);
      close.addEventListener('pointerdown', e => e.stopPropagation());
      close.addEventListener('click', e => { e.stopPropagation(); e.preventDefault(); closeWindow(d.key); });
    }
    if (!el.querySelector(':scope > .ventana-asa')) {
      const asa = document.createElement('span');
      asa.className = 'ventana-asa'; asa.setAttribute('aria-hidden', 'true'); asa.title = 'Redimensionar';
      el.append(asa);
      bindResize(d, asa);
    }
    bindDrag(d, bar);
    el.addEventListener('pointerdown', () => { el.style.zIndex = String(++zTop); }, true);
  }

  function stageBox() { return {w: stage.clientWidth, h: stage.clientHeight}; }

  function defaultRect(d) {
    const {w: W, h: H} = stageBox();
    const m = Math.max(4, Math.min(12, W * 0.01));
    const w = Math.min(0.42 * W, 560);
    const h = w * 9 / 16;
    const left = d.corner[1] === 'l' ? m : W - m - w;
    const top = d.corner[0] === 't' ? m : H - m - h;
    return {x: left / W, y: top / H, w: w / W};
  }

  function clampRect(r) {
    const {w: W, h: H} = stageBox();
    if (!W || !H) return r;
    const minW = Math.min(0.9, Math.max(96, W * 0.12) / W);
    let w = Math.min(Math.max(r.w, minW), 1);
    // Mantener 16:9 y que quepa en alto.
    if (w * W * 9 / 16 > H) w = H * 16 / 9 / W;
    const hFrac = (w * W * 9 / 16) / H;
    const x = Math.min(Math.max(r.x, 0), Math.max(0, 1 - w));
    const y = Math.min(Math.max(r.y, 0), Math.max(0, 1 - hFrac));
    return {x, y, w};
  }

  function apply(d) {
    const el = d.el, s = st(d.key);
    const on = managed(d);
    el.classList.toggle('ventana-activa', on);
    el.classList.toggle('ventana-cerrada', on && !!s.closed);
    if (!on) { clearInline(el); return; }
    if (!s.placed) return; // posición por defecto: la del CSS original (abajo) o la de .ventana-modo (arriba)
    const r = clampRect(s);
    // !important: «Ver ambas» fija left/transform del Mupi virtual con !important en xtore.css.
    for (const [p, v] of [['left', (r.x * 100) + '%'], ['top', (r.y * 100) + '%'], ['right', 'auto'], ['bottom', 'auto'],
      ['width', (r.w * 100) + '%'], ['height', 'auto'], ['transform', 'none']]) el.style.setProperty(p, v, 'important');
    el.classList.add('ventana-colocada');
  }
  function clearInline(el) {
    for (const p of ['left', 'top', 'right', 'bottom', 'width', 'height', 'transform', 'z-index']) el.style.removeProperty(p);
    el.classList.remove('ventana-colocada');
  }
  const applyAll = () => defs.forEach(apply);

  // Rect actual en fracciones del escenario.
  function currentRect(d) {
    const {w: W, h: H} = stageBox();
    const a = d.el.getBoundingClientRect(), b = stage.getBoundingClientRect();
    if (!W || !H || !a.width) return defaultRect(d);
    return {x: (a.left - b.left) / W, y: (a.top - b.top) / H, w: a.width / W};
  }

  function bindDrag(d, bar) {
    let drag = null;
    bar.addEventListener('pointerdown', e => {
      if (!managed(d) || e.target.closest('.ventana-cerrar, .ventana-objetivo') || (e.button !== undefined && e.button !== 0)) return;
      e.preventDefault(); e.stopPropagation();
      const r = currentRect(d);
      drag = {id: e.pointerId, sx: e.clientX, sy: e.clientY, r};
      try { bar.setPointerCapture(e.pointerId); } catch {}
      d.el.classList.add('ventana-moviendo');
    });
    bar.addEventListener('pointermove', e => {
      if (!drag || e.pointerId !== drag.id) return;
      const {w: W, h: H} = stageBox();
      const r = clampRect({x: drag.r.x + (e.clientX - drag.sx) / W, y: drag.r.y + (e.clientY - drag.sy) / H, w: drag.r.w});
      Object.assign(st(d.key), r, {placed: true});
      apply(d);
    });
    const end = e => {
      if (!drag || (e && e.pointerId !== drag.id)) return;
      drag = null; d.el.classList.remove('ventana-moviendo'); save();
    };
    bar.addEventListener('pointerup', end);
    bar.addEventListener('pointercancel', end);
    bar.addEventListener('click', e => e.stopPropagation());
  }

  function bindResize(d, asa) {
    let rs = null;
    asa.addEventListener('pointerdown', e => {
      if (!managed(d) || (e.button !== undefined && e.button !== 0)) return;
      e.preventDefault(); e.stopPropagation();
      rs = {id: e.pointerId, sx: e.clientX, r: currentRect(d)};
      try { asa.setPointerCapture(e.pointerId); } catch {}
    });
    asa.addEventListener('pointermove', e => {
      if (!rs || e.pointerId !== rs.id) return;
      const {w: W} = stageBox();
      const r = clampRect({x: rs.r.x, y: rs.r.y, w: rs.r.w + (e.clientX - rs.sx) / W});
      Object.assign(st(d.key), r, {placed: true});
      apply(d);
    });
    const end = e => { if (!rs || (e && e.pointerId !== rs.id)) return; rs = null; save(); };
    asa.addEventListener('pointerup', end);
    asa.addEventListener('pointercancel', end);
  }

  function closeWindow(key) {
    if (key === 'mupi' || key === 'ojos') {
      // Cerrar la ventana apaga su interruptor Player Virtual / Player Real.
      document.dispatchEvent(new CustomEvent('xtore-ventana-cerrada', {detail: key}));
      updateRestore();
      return;
    }
    st(key).closed = true; save(); applyAll(); updateRestore(); syncModeButtons();
  }
  function openWindow(key) {
    const s = st(key);
    if (!s.closed) return false;
    s.closed = false; save(); applyAll(); updateRestore(); syncModeButtons();
    const d = defs.find(x => x.key === key); if (d) d.el.style.zIndex = String(++zTop);
    return true;
  }
  function restoreAll() {
    state = {}; save();
    document.dispatchEvent(new CustomEvent('xtore-ventanas-restaurar'));
    for (const d of defs) { clearInline(d.el); d.el.classList.remove('ventana-cerrada'); }
    applyAll(); updateRestore(); syncModeButtons();
  }

  // «Restaurar ventanas» ya no está en la barra (Carlos, 16-12-2026, t221u): su sitio lo ocupa «Audiencia»
  // (index.html + horas-boton.mjs). restoreAll() sigue disponible en la API para pruebas.
  function updateRestore() {}

  for (const d of defs) addChrome(d);

  // «Modo Depredador» y «Modo invisible» son interruptores de su ventana (Carlos, 16-12-2026):
  // encendido = ventana visible; apagado = ventana cerrada. Ya no cambian la vista principal.
  function syncModeButtons() {
    for (const [id, key] of [['invisible-toggle', 'invisible'], ['predator-toggle', 'depredador']]) {
      $(id)?.setAttribute('aria-pressed', String(!st(key).closed));
    }
    updateRestore();
  }
  for (const [id, key] of [['invisible-toggle', 'invisible'], ['predator-toggle', 'depredador']]) {
    const b = $(id);
    if (!b) continue;
    b.disabled = false;
    b.addEventListener('click', e => {
      e.stopImmediatePropagation();
      if (st(key).closed) openWindow(key); else closeWindow(key);
    }, true);
    // El estado «deshabilitado» lo decidía el modo principal; la ventana no lo necesita.
    new MutationObserver(() => { if (b.disabled) b.disabled = false; }).observe(b, {attributes: true, attributeFilter: ['disabled']});
  }
  document.addEventListener('xtore-players-change', () => updateRestore());

  new MutationObserver(applyAll).observe(stage, {attributes: true, attributeFilter: ['class']});
  if (typeof ResizeObserver === 'function') new ResizeObserver(applyAll).observe(stage);
  globalThis.addEventListener?.('resize', applyAll);
  // Ventanas cerradas con la versión anterior: pasan a interruptor apagado.
  if (st('mupi').closed) { st('mupi').closed = false; players()?.set({virtual: false}); }
  if (st('ojos').closed) { st('ojos').closed = false; players()?.set({real: false}); }
  save();
  applyAll(); updateRestore(); syncModeButtons();

  // ---- Pintado de los dos modos, desde el mismo vídeo y las mismas detecciones ----
  let lastPred = null; // {predictions, width, height, roi, at, wall}

  function sizeCanvas(canvas) {
    const rect = canvas.getBoundingClientRect();
    const dpr = Math.min(2, globalThis.devicePixelRatio || 1);
    const w = Math.max(1, Math.round(rect.width * dpr)), h = Math.max(1, Math.round(rect.height * dpr));
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; return true; }
    return false;
  }
  const visible = fig => !fig.hidden && !fig.classList.contains('ventana-cerrada') && fig.getClientRects().length > 0;
  const sourceFor = () => {
    const freeze = $('scene-freeze');
    if (freeze && freeze.style.display === 'block' && freeze.width > 1) return freeze;
    return scene;
  };

  function renderInvisible() {
    const {fig, canvas, note} = invisibleWin;
    if (!visible(fig)) return;
    sizeCanvas(canvas);
    const c = canvas.getContext('2d');
    const src = sourceFor();
    const ready = src && (src === scene ? scene.readyState >= 2 && scene.videoWidth : true);
    if (!ready) {
      c.fillStyle = '#081018'; c.fillRect(0, 0, canvas.width, canvas.height);
      note.textContent = 'Esperando Puerta Cam'; note.hidden = false;
      return;
    }
    note.hidden = true;
    const W = canvas.width, H = canvas.height;
    c.drawImage(src, 0, 0, W, H);
    // Igual que invisible-view.mjs: la vista limpia solo si tiene un fotograma reciente (aunque esté oculta).
    const fresh = /fondo temporal|zona tapada|fondo reiniciado/.test($('clean-status')?.textContent || '');
    if (fresh && clean && clean.width > 1 && clean.height > 1 && roiBox) {
      const sw = stage.clientWidth, sh = stage.clientHeight;
      if (sw && sh && roiBox.offsetWidth && roiBox.offsetHeight) {
        c.save(); c.globalAlpha = Math.min(1, Math.max(0, adv.intensity));
        c.drawImage(clean, roiBox.offsetLeft / sw * W, roiBox.offsetTop / sh * H, roiBox.offsetWidth / sw * W, roiBox.offsetHeight / sh * H);
        c.restore();
      }
    }
  }

  // ---- Modo Depredador mejorado (Carlos, 16-12-2026): vista térmica de la cámara en directo,
  // desplegable «Objetivo» (persona, coche, bici, moto), mirilla sobre el objetivo y sonido de «cazado». ----
  const TARGETS = {person: 'Persona', car: 'Coche', bicycle: 'Bici', motorcycle: 'Moto', all: 'Todo'};
  // Todo (Carlos, 16-12-2026, t226u/t227u): última opción; cualquier persona, coche, moto o bici. Al cargar viene Coche (corrección de Carlos).
  const esObjetivo = (cls) => target === 'all' ? cls in TARGETS && cls !== 'all' : cls === target;
  const claseDe = (c) => target === 'all' ? c.class : target;
  const nombreObjetivo = (c) => (TARGETS[target === 'all' && c ? claseDe(c) : target] || '').toLowerCase();
  let target = 'car'; // al cargar siempre Coche; la elección vale mientras la página está abierta
  const objetivo = document.createElement('label');
  objetivo.className = 'ventana-objetivo';
  objetivo.title = 'Objetivo del Depredador: pone la mirilla y suena «cazado» cuando lo detecta';
  const objetivoText = document.createElement('span'); objetivoText.textContent = 'Objetivo:';
  const select = document.createElement('select');
  select.id = 'depredador-objetivo'; select.setAttribute('aria-label', 'Objetivo del Depredador');
  for (const [value, label] of Object.entries(TARGETS)) { const o = document.createElement('option'); o.value = value; o.textContent = label; select.append(o); }
  select.value = target;
  objetivo.append(objetivoText, select);
  const predBar = predatorWin.fig.querySelector(':scope > .ventana-barra');
  predBar?.insertBefore(objetivo, predBar.querySelector('.ventana-cerrar'));
  for (const ev of ['pointerdown', 'click']) objetivo.addEventListener(ev, e => e.stopPropagation());
  select.addEventListener('change', () => { target = TARGETS[select.value] ? select.value : 'car'; unlockAudio(); retarget(); });

  // Sonido «cazado»: sintetizado con WebAudio (sin ficheros). Respeta «Sonido habilitado» del player.
  let audioCtx = null;
  function unlockAudio() {
    try {
      const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
      if (!AC) return;
      audioCtx ||= new AC();
      if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
    } catch {}
  }
  document.addEventListener('pointerdown', unlockAudio, {capture: true, passive: true});
  document.addEventListener('keydown', unlockAudio, {capture: true, passive: true});
  const soundEnabled = () => !!$('demo-check-audio')?.classList.contains('ready');
  let lastSoundAt = -Infinity;
  function playCazado() {
    if (!soundEnabled() || !audioCtx || audioCtx.state !== 'running') return false;
    const t0 = audioCtx.currentTime;
    const out = audioCtx.createGain(); out.gain.value = 0.0001; out.connect(audioCtx.destination);
    // Tres chasquidos secos de fijación de objetivo y un tono grave descendente.
    for (let i = 0; i < 3; i++) {
      const t = t0 + i * 0.09;
      const osc = audioCtx.createOscillator(); const g = audioCtx.createGain();
      osc.type = 'square'; osc.frequency.setValueAtTime(1800 - i * 300, t);
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.25, t + 0.005); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.06);
      osc.connect(g); g.connect(out); osc.start(t); osc.stop(t + 0.07);
    }
    const low = audioCtx.createOscillator(); const lg = audioCtx.createGain();
    low.type = 'sawtooth'; low.frequency.setValueAtTime(420, t0 + 0.28); low.frequency.exponentialRampToValueAtTime(90, t0 + 0.75);
    lg.gain.setValueAtTime(0.0001, t0 + 0.28); lg.gain.exponentialRampToValueAtTime(0.3, t0 + 0.31); lg.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.8);
    low.connect(lg); lg.connect(out); low.start(t0 + 0.28); low.stop(t0 + 0.82);
    out.gain.setValueAtTime(1, t0);
    globalThis.xtoreCazadoCount = (globalThis.xtoreCazadoCount || 0) + 1;
    return true;
  }

  // Seguimiento sencillo por solape para dar un id estable a cada objeto (un sonido por objeto nuevo).
  let nextLockId = 1;
  let locks = new Map(); // id -> {class, bbox, seen}
  const iou = (a, b) => {
    const x0 = Math.max(a[0], b[0]), y0 = Math.max(a[1], b[1]), x1 = Math.min(a[0] + a[2], b[0] + b[2]), y1 = Math.min(a[1] + a[3], b[1] + b[3]);
    const inter = Math.max(0, x1 - x0) * Math.max(0, y1 - y0), uni = a[2] * a[3] + b[2] * b[3] - inter;
    return uni > 0 ? inter / uni : 0;
  };
  let lastCaught = null; // último objetivo cazado (Real 2 Sim)
  let cazaSeq = 0; // Real 2 Sim automático (t224u): un número por presa nueva
  // El seguidor a veces pierde una pista y la vuelve a crear con otro id: la misma presa no se vuelve a anunciar si aparece
  // en el mismo sitio (solape) poco después. Además, una misma pista no se anuncia dos veces en 90 s.
  const cazasRecientes = []; // {id, kind, bbox, at}
  const cazaAnunciada = new Map(); // id -> at
  // Real 2 Sim · foto del vehículo pasando por delante de la Sneaker Store (Carlos, 18-12-2026, t240u).
  // Solo vehículos (nunca caras de personas). Recorte amplio 16:9 centrado en el vehículo para mostrar contexto de calle.
  const fotosReal2Sim = new Map(); // id -> {foto, area, at}
  function capturarFotoReal2Sim(box, kind) {
    if (kind !== 'car' && kind !== 'motorcycle' && kind !== 'bicycle') return null;
    // Varias fuentes por si una no está lista: la que usa el Depredador, el <video> de la escena y el lienzo del último fotograma.
    const fuentes = [];
    try { const f = sourceFor(); if (f) fuentes.push(f); } catch {}
    if (scene && !fuentes.includes(scene)) fuentes.push(scene);
    try { const freeze = $('scene-freeze'); if (freeze && freeze.width > 1 && !fuentes.includes(freeze)) fuentes.push(freeze); } catch {}
    for (const src of fuentes) {
      try {
        const VW = src.videoWidth || src.width, VH = src.videoHeight || src.height;
        if (!VW || !VH || (src === scene && scene.readyState < 2)) continue;
        let sx = 0, sy = 0, sw = VW, sh = VH;
        if (Array.isArray(box) && box.length === 4 && box.every(Number.isFinite) && box[2] > 0 && box[3] > 0) {
          if (box[2] < 0.38 && box[3] < 0.5) {
            const frac = Math.min(1, Math.max(box[2] * 3.0, box[3] * 3.0, 0.62));
            const cx = box[0] + box[2] / 2, cy = box[1] + box[3] / 2;
            sx = Math.min(1 - frac, Math.max(0, cx - frac / 2)) * VW;
            sy = Math.min(1 - frac, Math.max(0, cy - frac / 2)) * VH;
            sw = frac * VW; sh = frac * VH;
          }
        }
        // Baja ancho y calidad hasta caber holgadamente (< 75 000 caracteres, por debajo del tope de 120 KB del API).
        for (const maxW of [480, 400, 320]) {
          const tw = Math.max(1, Math.min(maxW, Math.round(sw)));
          const th = Math.max(1, Math.round(tw * (sh / sw)));
          const cv = document.createElement('canvas');
          cv.width = tw; cv.height = th;
          const cx2d = cv.getContext('2d');
          cx2d.imageSmoothingQuality = 'high';
          cx2d.drawImage(src, sx, sy, sw, sh, 0, 0, tw, th);
          // Matrícula a cuadraditos solo en esta copia enviada al parque.
          let veh = null;
          if (Array.isArray(box) && box.length === 4 && box.every(Number.isFinite) && box[2] > 0 && box[3] > 0) {
            veh = {x: (box[0] * VW - sx) / sw * tw, y: (box[1] * VH - sy) / sh * th, w: box[2] * VW / sw * tw, h: box[3] * VH / sh * th};
          }
          try { pixelarMatriculasReal2Sim(cv, veh, kind); } catch {}
          for (const q of [0.72, 0.6, 0.48, 0.38]) {
            const url = cv.toDataURL('image/jpeg', q);
            if (url && url.startsWith('data:image/jpeg;base64,') && url.length > 1000 && url.length <= 75000) return url;
          }
        }
      } catch (error) {
        try { console.warn('Real 2 Sim: no se pudo capturar la foto del vehículo', error?.name || error); } catch {}
      }
    }
    return null;
  }

  // Real 2 Sim · matrícula a cuadraditos SOLO en la foto que se envía al parque (Carlos, 18-12-2026, t246u:
  // «pon cuadraditos en las matriculas en la foto enviada al parque el original guardamos todo»).
  // Las evidencias originales de Xtore (evidenceJpeg/vehicleJpeg en xtore.mjs) no se tocan.
  const BLOQUE_PX = 9; // lado del cuadradito sobre la imagen final
  function pixelarRegion(cv, x, y, w, h) {
    x = Math.max(0, Math.floor(x)); y = Math.max(0, Math.floor(y));
    w = Math.min(cv.width - x, Math.ceil(w)); h = Math.min(cv.height - y, Math.ceil(h));
    if (!(w >= 2 && h >= 2)) return;
    const bw = Math.max(1, Math.round(w / BLOQUE_PX)), bh = Math.max(1, Math.round(h / BLOQUE_PX));
    const tmp = document.createElement('canvas'); tmp.width = bw; tmp.height = bh;
    const tc = tmp.getContext('2d');
    tc.imageSmoothingEnabled = true;
    tc.drawImage(cv, x, y, w, h, 0, 0, bw, bh);
    // Refuerza el mosaico: cada bloque toma su color medio y se separa un poco para que se vean los cuadraditos.
    const img = tc.getImageData(0, 0, bw, bh);
    tc.putImageData(img, 0, 0);
    const g = cv.getContext('2d');
    g.save();
    g.imageSmoothingEnabled = false;
    g.drawImage(tmp, 0, 0, bw, bh, x, y, w, h);
    g.restore();
  }
  function buscarMatricula(cv, zona) {
    // Busca franjas claras alargadas (matrícula europea) dentro de la zona; findPlateRegion trabaja sobre ImageData.
    try {
      const x = Math.max(0, Math.floor(zona.x)), y = Math.max(0, Math.floor(zona.y));
      const w = Math.min(cv.width - x, Math.ceil(zona.w)), h = Math.min(cv.height - y, Math.ceil(zona.h));
      if (!(w > 12 && h > 8)) return null;
      const r = findPlateRegion(cv.getContext('2d', {willReadFrequently: true}).getImageData(x, y, w, h));
      return r ? {x: x + r.x, y: y + r.y, w: r.w, h: r.h} : null;
    } catch { return null; }
  }
  // veh: caja del vehículo en píxeles del lienzo final {x, y, w, h}; si no hay caja, se usa el lienzo entero.
  function pixelarMatriculasReal2Sim(cv, veh, kind) {
    if (kind === 'bicycle') return [];
    const W = cv.width, H = cv.height;
    const v = veh && veh.w > 8 && veh.h > 8 ? veh : {x: 0, y: 0, w: W, h: H};
    const hechas = [];
    // 1) Localización: 2/3 inferiores del vehículo (donde va la matrícula), con algo de margen lateral.
    const zona = {x: v.x - v.w * 0.05, y: v.y + v.h * 0.33, w: v.w * 1.1, h: v.h * 0.67};
    const hallada = buscarMatricula(cv, zona);
    if (hallada) {
      const padX = Math.max(3, hallada.w * 0.12), padY = Math.max(3, hallada.h * 0.35);
      pixelarRegion(cv, hallada.x - padX, hallada.y - padY, hallada.w + padX * 2, hallada.h + padY * 2);
      hechas.push('detectada');
    }
    // 2) Respaldo: bandas bajas delantera y trasera del vehículo (matrícula frontal/trasera vista de lado o en ángulo),
    //    y la franja central baja (vista frontal/trasera). Nunca tapa el coche entero.
    const bandas = [
      {x: v.x - v.w * 0.02, y: v.y + v.h * 0.55, w: v.w * 0.34, h: v.h * 0.33},
      {x: v.x + v.w * 0.68, y: v.y + v.h * 0.55, w: v.w * 0.34, h: v.h * 0.33},
      {x: v.x + v.w * 0.28, y: v.y + v.h * 0.62, w: v.w * 0.44, h: v.h * 0.30},
    ];
    for (const b of bandas) {
      // Si la matrícula detectada ya cae dentro de esta banda, no hace falta repetir; se pixela igualmente
      // por seguridad solo si no hubo detección.
      if (hallada) break;
      pixelarRegion(cv, b.x, b.y, b.w, b.h);
    }
    if (!hallada) hechas.push('bandas');
    return hechas;
  }
  function guardarFotoReal2Sim(id, box, kind, now, forzar = false) {
    const area = Array.isArray(box) ? (box[2] || 0) * (box[3] || 0) : 0;
    const prev = fotosReal2Sim.get(id);
    if (!forzar && prev?.foto && area <= prev.area * 1.35) return prev.foto;
    const foto = capturarFotoReal2Sim(box, kind);
    if (foto) {
      fotosReal2Sim.set(id, {foto, area, at: now, box: Array.isArray(box) ? [...box] : null, kind});
      for (const [k, v] of fotosReal2Sim) if (now - v.at > 90000) fotosReal2Sim.delete(k);
      return foto;
    }
    if (!prev) fotosReal2Sim.set(id, {foto: null, area, at: now, box: Array.isArray(box) ? [...box] : null, kind});
    return prev?.foto || null;
  }
  // En el momento del envío (≈2 s después de la caza) se reintenta la captura si aún no hay foto.
  function fotoReal2SimDe(id, kind) {
    const prev = fotosReal2Sim.get(id);
    if (prev?.foto) return prev.foto;
    const k = prev?.kind || kind;
    if (k !== 'car' && k !== 'motorcycle' && k !== 'bicycle') return null;
    const c = candidates.find(x => x.id === id) || acquired.find(x => x.id === id);
    return guardarFotoReal2Sim(id, c?.box || prev?.box || null, k, Date.now(), true);
  }

  let acquired = []; // objetivos actuales normalizados a la escena [x, y, w, h]
  let acquiredAt = 0;

  function updateTargets(predictions, tracks, width, height, roi, live = true) {
    const now = Date.now();
    // Las pistas confirmadas mandan (id estable); si el detector ve el objetivo elegido y la pista
    // todavía no lo confirma o lo clasifica como otra cosa (moto ↔ bici), se usa la detección directa.
    const valid = p => p && Array.isArray(p.bbox) && p.bbox.every(Number.isFinite) && p.bbox[2] > 0 && p.bbox[3] > 0;
    // Las pistas del seguidor vienen en coordenadas normalizadas (0–1); las detecciones, en píxeles.
    const tracked = (tracks || []).filter(valid).map(t => t.bbox.every(v => v >= -0.5 && v <= 1.5)
      ? {...t, bbox: [t.bbox[0] * width, t.bbox[1] * height, t.bbox[2] * width, t.bbox[3] * height]} : t);
    const raw = (predictions || []).filter(valid);
    const source = tracked.length ? tracked.slice() : raw.slice();
    if (tracked.length) for (const p of raw) {
      if (!esObjetivo(p.class)) continue;
      if (!tracked.some(t => t.class === p.class && iou(t.bbox, p.bbox) > 0.2)) source.push(p);
    }
    const used = new Set();
    const current = [];
    for (const p of source) {
      let bestId = null, best = 0.2;
      for (const [id, l] of locks) { if (used.has(id) || l.class !== p.class) continue; const v = iou(l.bbox, p.bbox); if (v > best) { best = v; bestId = id; } }
      const id = p.trackId != null ? 't' + p.trackId : (bestId ?? 'n' + nextLockId++);
      used.add(id);
      const prev = locks.get(id);
      locks.set(id, {class: p.class, bbox: [...p.bbox], seen: now, born: prev?.born ?? now, sounded: prev?.sounded ?? false});
      current.push({id, ...locks.get(id)});
    }
    for (const [id, l] of locks) if (now - l.seen > 2500) locks.delete(id);
    const [left, top, rw, rh] = roi;
    const norm = b => [left + b[0] / width * rw, top + b[1] / height * rh, b[2] / width * rw, b[3] / height * rh];
    candidates = current.filter(c => esObjetivo(c.class)).map(c => {
      const filters = adv.filters[claseDe(c)] || {};
      const box = norm(c.bbox);
      const a = trackAttributes(c.id, box, now, live, claseDe(c));
      return {id: c.id, class: c.class, box, attrs: a, match: matches(claseDe(c), a, filters)};
    });
    acquired = candidates.filter(c => c.match);
    acquiredAt = now;
    if (acquired.length && live) {
      const best = acquired.reduce((x, y) => (y.box[2] * y.box[3] > x.box[2] * x.box[3] ? y : x));
      const a = best.attrs || {};
      // Real 2 Sim: solo categoría y atributos aproximados; el año de la matrícula se reduce a su franja.
      const bestKind = claseDe(best);
      const bestFoto = guardarFotoReal2Sim(best.id, best.box, bestKind, now, false);
      lastCaught = {kind: bestKind, at: now, id: best.id, foto: bestFoto, attrs: {color: a.color || null, antiguedad: ageBucket(a.year), tipo: a.tipo || null, actitud: a.actitud || null}};
    }
    // Real 2 Sim automático (Carlos, 16-12-2026, t224u): cada presa NUEVA del Depredador (primera vez que esta pista queda
    // cazada, igual que su sonido) avisa una sola vez. Quien la envía es real2sim-boton.mjs si el interruptor está encendido.
    if (live) for (const c of acquired) {
      const l = locks.get(c.id);
      if (!l || l.real2sim) continue;
      l.real2sim = true;
      if (!live || st('depredador').closed) continue; // solo con el Modo Depredador encendido
      while (cazasRecientes.length && now - cazasRecientes[0].at > 15000) cazasRecientes.shift();
      const repetida = (cazaAnunciada.has(c.id) && now - cazaAnunciada.get(c.id) < 90000)
        || cazasRecientes.some(r => r.kind === claseDe(c) && iou(r.bbox, l.bbox) > 0.25);
      cazasRecientes.push({id: c.id, kind: claseDe(c), bbox: [...l.bbox], at: now});
      cazaAnunciada.set(c.id, now);
      for (const [id, at] of cazaAnunciada) if (now - at > 90000) cazaAnunciada.delete(id);
      if (!repetida) { const kC = claseDe(c); const fotoC = guardarFotoReal2Sim(c.id, c.box, kC, now, true); document.dispatchEvent(new CustomEvent('xtore-depredador-cazado', {detail: {n: ++cazaSeq, kind: kC, id: c.id, foto: fotoC}})); }
    }
    if (live) scheduleEstimates(now);
    // Otros objetos: siluetas atenuadas.
    others = current.filter(c => !esObjetivo(c.class) && c.class === 'person').map(c => ({class: c.class, bbox: c.bbox}));
    othersPred = {width, height, roi};
    // Sonido una vez por objeto nuevo del objetivo, con espera mínima entre sonidos.
    for (const c of acquired) {
      const l = locks.get(c.id);
      if (l && !l.sounded) {
        l.sounded = true;
        if (now - lastSoundAt > 2500) { if (playCazado()) lastSoundAt = now; else lastSoundAt = now; }
      }
    }
  }
  let others = [], othersPred = null, candidates = [];

  // ---- Atributos estimados por presa (≈), solo sobre recortes de la escena ya visible ----
  const attrs = new Map(); // id de pista -> {hist, colorVotes, ...}
  function trackAttributes(id, box, now, live, kind = target) {
    let a = attrs.get(id);
    if (!a) { a = {hist: [], colorVotes: {}, faceTries: 0, faces: [], plateTries: 0}; attrs.set(id, a); }
    a.box = box; a.seen = now;
    if (live) {
      const last = a.hist[a.hist.length - 1];
      if (!last || now - last.t >= 60) a.hist.push({t: now, cx: box[0] + box[2] / 2, cy: box[1] + box[3] / 2, w: box[2], h: box[3]});
      while (a.hist.length && now - a.hist[0].t > 2500) a.hist.shift();
    }
    if (kind === 'person') a.actitud = attitudeFromSpeed(speedOf(a.hist, 'h'));
    if (kind === 'bicycle') a.tipo = bikeTypeFromSpeed(speedOf(a.hist, 'w'));
    if ((kind === 'car' || kind === 'motorcycle') && (!a.colorAt || now - a.colorAt > 700)) {
      a.colorAt = now;
      const col = sampleColor(box, kind);
      if (col) { a.colorVotes[col] = (a.colorVotes[col] || 0) + 1; a.color = Object.entries(a.colorVotes).sort((x, y) => y[1] - x[1])[0][0]; }
    }
    if (kind === 'person') {
      if (a.faces.length) {
        const ages = a.faces.map(f => f.age).filter(Number.isFinite);
        a.age = ages.length ? ages.reduce((x, y) => x + y, 0) / ages.length : null;
        a.edad = ageBand(a.age);
        const v = {hombre: 0, mujer: 0}; for (const f of a.faces) if (f.sexo) v[f.sexo]++;
        a.sexo = v.hombre > v.mujer ? 'hombre' : v.mujer > v.hombre ? 'mujer' : null;
        a.face = 'ok';
      } else a.face = wantFace() ? (a.faceTries >= 4 ? 'none' : 'pending') : null;
    }
    if (kind === 'car' || kind === 'motorcycle') a.plate = Number.isFinite(a.year) ? 'ok' : wantPlate() ? (a.plateTries >= 5 ? 'none' : 'pending') : null;
    return a;
  }
  setInterval(() => { const now = Date.now(); for (const [id, a] of attrs) if (now - a.seen > 6000) attrs.delete(id); }, 3000);
  const buscaPersonas = () => target === 'person' || target === 'all';
  const buscaVehiculos = () => target === 'car' || target === 'motorcycle' || target === 'all';
  const wantFace = () => buscaPersonas() && (adv.faceModel === true || ['sexo', 'edad'].some(k => (adv.filters.person[k] || 'any') !== 'any'));
  const wantPlate = () => buscaVehiculos() && (adv.plateOcr === true || (target === 'all' ? ['car', 'motorcycle'] : [target]).some(k => (adv.filters[k].antiguedad || 'any') !== 'any'));

  function cropCanvas(box, rx, ry, rw, rh, minH, maxW) {
    const src = sourceFor();
    if (!src) return null;
    const VW = src.videoWidth || src.width, VH = src.videoHeight || src.height;
    if (!VW || !VH || (src === scene && scene.readyState < 2)) return null;
    let x = (box[0] + box[2] * rx) * VW, y = (box[1] + box[3] * ry) * VH, w = box[2] * rw * VW, h = box[3] * rh * VH;
    const x0 = Math.max(0, x), y0 = Math.max(0, y); w = Math.min(VW, x + w) - x0; h = Math.min(VH, y + h) - y0; x = x0; y = y0;
    if (!(w >= 6 && h >= 6)) return null;
    let scale = Math.max(1, minH / h); if (w * scale > maxW) scale = Math.max(maxW / w, 0.1);
    const cv = document.createElement('canvas');
    cv.width = Math.max(1, Math.round(w * scale)); cv.height = Math.max(1, Math.round(h * scale));
    const cx = cv.getContext('2d', {willReadFrequently: true});
    cx.imageSmoothingQuality = 'high';
    cx.drawImage(src, x, y, w, h, 0, 0, cv.width, cv.height);
    return cv;
  }
  const colorCanvas = document.createElement('canvas'); colorCanvas.width = 32; colorCanvas.height = 16;
  function sampleColor(box, kind) {
    try {
      const src = sourceFor();
      const VW = src?.videoWidth || src?.width, VH = src?.videoHeight || src?.height;
      if (!VW || !VH) return null;
      // Carrocería: franja media del coche (sin cristales ni ruedas); en la moto, el depósito y el carenado.
      const [rx, ry, rw, rh] = kind === 'car' ? [0.12, 0.42, 0.76, 0.3] : [0.2, 0.25, 0.6, 0.4];
      const cx = colorCanvas.getContext('2d', {willReadFrequently: true});
      cx.drawImage(src, (box[0] + box[2] * rx) * VW, (box[1] + box[3] * ry) * VH, Math.max(1, box[2] * rw * VW), Math.max(1, box[3] * rh * VH), 0, 0, 32, 16);
      return dominantColor(cx.getImageData(0, 0, 32, 16).data);
    } catch { return null; }
  }
  // Una sola estimación a la vez, con pausa entre recortes: la página sigue fluida.
  let estimating = false, lastEstimateAt = 0;
  function scheduleEstimates(now) {
    if (estimating || now - lastEstimateAt < 450 || !visible(predatorWin.fig)) return;
    let job = null;
    if (wantFace()) {
      const c = candidates.find(c => claseDe(c) === 'person' && c.attrs.faces.length < 3 && c.attrs.faceTries < 8 && (!c.attrs.faceAt || now - c.attrs.faceAt > 700));
      if (c) job = async () => {
        const a = c.attrs; a.faceAt = Date.now(); a.faceTries++;
        const cv = cropCanvas(a.box, -0.1, 0, 1.2, 0.42, 224, 448);
        const r = cv ? await estimateFace(cv) : null;
        if (r) a.faces.push(r);
      };
    } else if (wantPlate()) {
      const c = candidates.find(c => (claseDe(c) === 'car' || claseDe(c) === 'motorcycle') && !Number.isFinite(c.attrs.year) && c.attrs.plateTries < 5 && (!c.attrs.plateAt || now - c.attrs.plateAt > 1500));
      if (c) job = async () => {
        const a = c.attrs; a.plateAt = Date.now(); a.plateTries++;
        const cv = claseDe(c) === 'car' ? cropCanvas(a.box, 0.12, 0.5, 0.76, 0.5, 140, 900) : cropCanvas(a.box, 0.15, 0.4, 0.7, 0.6, 140, 700);
        const year = cv ? await estimatePlateYear(cv) : null;
        if (Number.isFinite(year)) a.year = year;
      };
    }
    if (!job) return;
    estimating = true; lastEstimateAt = now;
    job().catch(() => {}).finally(() => { estimating = false; lastEstimateAt = Date.now(); refreshTargets(); });
  }

  // Objetivo o filtros cambiados: se reevalúan al momento las últimas detecciones (sin esperar al análisis).
  let lastRaw = null;
  function refreshTargets() {
    if (!lastRaw || Date.now() - lastRaw.wall > 1500) return false;
    try { updateTargets(lastRaw.predictions, lastRaw.tracks, lastRaw.width, lastRaw.height, lastRaw.roi, false); } catch { return false; }
    renderPredator();
    return true;
  }
  function retarget() {
    locks.clear(); acquired = []; candidates = [];
    buildPredatorPanel?.();
    refreshTargets();
  }
  let buildPredatorPanel = null;

  function drawTag(c, box, W, H, text, strong) {
    const [bx, by, bw, bh] = box;
    const fs = Math.max(11, Math.round(W / 62));
    c.save();
    c.font = '600 ' + fs + 'px system-ui, sans-serif';
    const tw = c.measureText(text).width + fs, th = fs * 1.6;
    let x = bx * W, y = by * H - th - Math.max(4, W / 200);
    if (y < 2) y = (by + bh) * H + Math.max(4, W / 200);
    x = Math.min(Math.max(2, x), W - tw - 2);
    c.fillStyle = strong ? 'rgba(40,6,2,.82)' : 'rgba(8,16,24,.7)';
    c.strokeStyle = strong ? 'rgba(255,170,40,.95)' : 'rgba(160,190,210,.6)';
    c.lineWidth = Math.max(1, W / 600);
    c.beginPath(); c.rect(x, y, tw, th); c.fill(); c.stroke();
    c.fillStyle = strong ? '#ffe2a8' : '#c8d6df';
    c.textBaseline = 'middle';
    c.fillText(text, x + fs / 2, y + th / 2);
    c.restore();
  }

  // Vista térmica: la cámara en falso color (frío azul → rojo → amarillo → blanco).
  const thermal = document.createElement('canvas');
  const palette = new Uint8ClampedArray(256 * 3);
  for (let i = 0; i < 256; i++) {
    const t = i / 255; let r, g, b;
    if (t < 0.25) { const u = t / 0.25; r = 10 + 20 * u; g = 10 + 20 * u; b = 60 + 140 * u; }
    else if (t < 0.5) { const u = (t - 0.25) / 0.25; r = 30 + 170 * u; g = 30; b = 200 - 80 * u; }
    else if (t < 0.75) { const u = (t - 0.5) / 0.25; r = 200 + 55 * u; g = 30 + 150 * u; b = 120 - 110 * u; }
    else { const u = (t - 0.75) / 0.25; r = 255; g = 180 + 75 * u; b = 10 + 200 * u; }
    palette.set([r, g, b], i * 3);
  }
  function drawThermal(c, src, W, H) {
    const tw = Math.min(480, W), th = Math.max(1, Math.round(tw * H / W));
    if (thermal.width !== tw || thermal.height !== th) { thermal.width = tw; thermal.height = th; }
    const tc = thermal.getContext('2d', {willReadFrequently: true});
    tc.drawImage(src, 0, 0, tw, th);
    const img = tc.getImageData(0, 0, tw, th), d = img.data;
    for (let i = 0; i < d.length; i += 4) {
      const y = Math.round(0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]) * 3;
      d[i] = palette[y]; d[i + 1] = palette[y + 1]; d[i + 2] = palette[y + 2];
    }
    tc.putImageData(img, 0, 0);
    c.drawImage(thermal, 0, 0, W, H);
  }

  // Contorno luminoso de la presa (Carlos, 16-12-2026): «cuando detectemos presa tenemos que hacer el outline
  // del coche o la bici o la moto o la persona para que se vea claramente que lo hemos encontrado».
  // El detector da cajas, no máscaras; se dibuja un contorno ajustado y brillante con halo rojo/ámbar,
  // esquinas marcadas y un barrido animado, que sigue al objeto.
  function roundRectPath(c, x, y, w, h, r) {
    r = Math.max(2, Math.min(r, w / 2, h / 2));
    c.beginPath();
    c.moveTo(x + r, y); c.lineTo(x + w - r, y); c.quadraticCurveTo(x + w, y, x + w, y + r);
    c.lineTo(x + w, y + h - r); c.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    c.lineTo(x + r, y + h); c.quadraticCurveTo(x, y + h, x, y + h - r);
    c.lineTo(x, y + r); c.quadraticCurveTo(x, y, x + r, y); c.closePath();
  }
  function drawOutline(c, box, W, H, time, kind) {
    const [bx, by, bw, bh] = box;
    const pad = Math.max(3, W / 220);
    const x = bx * W - pad, y = by * H - pad, w = bw * W + pad * 2, h = bh * H + pad * 2;
    if (!(w > 2 && h > 2)) return;
    const pulse = 0.8 + 0.2 * Math.sin(time / 160);
    const lw = Math.max(2.5, W / 230);
    const radius = kind === 'person' ? Math.min(w, h) * 0.28 : kind === 'car' ? Math.min(w, h) * 0.18 : Math.min(w, h) * 0.12;
    c.save();
    c.shadowColor = 'rgba(255,150,20,.95)'; c.shadowBlur = W / 45;
    c.lineWidth = lw * 1.6; c.strokeStyle = 'rgba(255,170,30,' + (0.55 * pulse).toFixed(3) + ')';
    roundRectPath(c, x, y, w, h, radius); c.stroke();
    c.shadowColor = 'rgba(255,40,20,1)'; c.shadowBlur = W / 70;
    c.lineWidth = lw; c.strokeStyle = 'rgba(255,70,40,' + pulse.toFixed(3) + ')';
    roundRectPath(c, x, y, w, h, radius); c.stroke();
    c.shadowBlur = 0;
    c.lineWidth = Math.max(1, lw * 0.35); c.strokeStyle = 'rgba(255,240,200,.95)';
    roundRectPath(c, x, y, w, h, radius); c.stroke();
    const L = Math.min(w, h) * 0.28;
    c.lineWidth = lw * 1.5; c.strokeStyle = '#ffd23a'; c.shadowColor = 'rgba(255,200,40,.9)'; c.shadowBlur = W / 90;
    c.beginPath();
    c.moveTo(x, y + L); c.lineTo(x, y); c.lineTo(x + L, y);
    c.moveTo(x + w - L, y); c.lineTo(x + w, y); c.lineTo(x + w, y + L);
    c.moveTo(x + w, y + h - L); c.lineTo(x + w, y + h); c.lineTo(x + w - L, y + h);
    c.moveTo(x + L, y + h); c.lineTo(x, y + h); c.lineTo(x, y + h - L);
    c.stroke();
    c.shadowBlur = 0;
    const sy = y + ((time / 900) % 1) * h;
    c.save(); roundRectPath(c, x, y, w, h, radius); c.clip();
    const grad = c.createLinearGradient(0, sy - h * 0.12, 0, sy + h * 0.12);
    grad.addColorStop(0, 'rgba(255,90,40,0)'); grad.addColorStop(0.5, 'rgba(255,120,50,.35)'); grad.addColorStop(1, 'rgba(255,90,40,0)');
    c.fillStyle = grad; c.fillRect(x, sy - h * 0.12, w, h * 0.24);
    c.restore();
    c.restore();
  }

  function drawReticle(c, box, W, H, time, locked) {
    const [x, y, w, h] = box;
    const cx = (x + w / 2) * W, cy = (y + h / 2) * H;
    const size = Math.max(Math.max(w * W, h * H) * 0.75, Math.min(W, H) * 0.09);
    const pulse = 1 + 0.06 * Math.sin(time / 140);
    const R = size * pulse;
    c.save();
    c.lineWidth = Math.max(1.5, W / 320);
    c.strokeStyle = locked ? 'rgba(255,60,40,.95)' : 'rgba(255,120,80,.7)';
    c.shadowColor = 'rgba(255,40,20,.8)'; c.shadowBlur = W / 120;
    // Aro exterior con marcas y aspas
    c.beginPath(); c.arc(cx, cy, R, 0, Math.PI * 2); c.stroke();
    c.beginPath(); c.arc(cx, cy, R * 0.55, 0, Math.PI * 2); c.stroke();
    for (let k = 0; k < 4; k++) {
      const a = k * Math.PI / 2 + time / 1500;
      c.beginPath(); c.moveTo(cx + Math.cos(a) * R * 0.7, cy + Math.sin(a) * R * 0.7); c.lineTo(cx + Math.cos(a) * R * 1.35, cy + Math.sin(a) * R * 1.35); c.stroke();
    }
    // Tres puntos rojos en triángulo, girando despacio (mirilla del Depredador)
    const rot = time / 900;
    c.fillStyle = '#ff2a1a';
    for (let k = 0; k < 3; k++) {
      const a = rot + k * Math.PI * 2 / 3 - Math.PI / 2;
      c.beginPath(); c.arc(cx + Math.cos(a) * R * 0.32, cy + Math.sin(a) * R * 0.32, Math.max(2, W / 160), 0, Math.PI * 2); c.fill();
    }
    c.restore();
  }

  const nombreBusqueda = () => target === 'all' ? 'cualquier objetivo' : TARGETS[target].toLowerCase();
  function nombreCazado() {
    if (target !== 'all') return TARGETS[target].toLowerCase();
    const n = {};
    for (const a of acquired) { const k = TARGETS[claseDe(a)].toLowerCase(); n[k] = (n[k] || 0) + 1; }
    return Object.entries(n).map(([k, v]) => k + (v > 1 ? ' ×' + v : '')).join(', ');
  }
  function activeFilterText() {
    if (target === 'all') return Object.keys(TARGETS).filter(k => k !== 'all').map(k => { const t = textoFiltro(k); return t ? TARGETS[k].toLowerCase() + ': ' + t : ''; }).filter(Boolean).join(' · ');
    return textoFiltro(target);
  }
  function textoFiltro(target) {
    const f = adv.filters[target] || {};
    return (FILTERS[target] || []).map(d => f[d.key] && f[d.key] !== 'any' ? (d.options[f[d.key]] || f[d.key]).toLowerCase() : '').filter(Boolean).join(' · ');
  }
  function renderPredator() {
    const {fig, canvas, note} = predatorWin;
    if (!visible(fig)) return;
    sizeCanvas(canvas);
    const c = canvas.getContext('2d');
    const W = canvas.width, H = canvas.height;
    const src = sourceFor();
    const ready = src && (src === scene ? scene.readyState >= 2 && scene.videoWidth : true);
    paintPredatorBackground(c, W, H);
    if (ready) {
      try { drawThermal(c, src, W, H); } catch { /* fotograma no legible: queda la rejilla */ }
      c.save(); c.globalAlpha = 0.28; c.strokeStyle = '#9fe8ff';
      c.restore();
    }
    const live = lastPred && Date.now() - lastPred.wall < 2000;
    if (live && othersPred) {
      c.save(); c.globalAlpha = 0.45;
      paintPredatorPeople(c, canvas, others, othersPred.width, othersPred.height, othersPred.roi, lastPred.at);
      c.restore();
    }
    const t = performance.now();
    const fresh = Date.now() - acquiredAt < 1500;
    if (fresh) {
      // Del objetivo pero sin cumplir los filtros: caja tenue con lo estimado, sin mirilla.
      for (const k of candidates) {
        if (k.match) continue;
        const [x, y, w, h] = k.box;
        c.save(); c.setLineDash([6, 5]); c.lineWidth = Math.max(1, W / 500); c.strokeStyle = 'rgba(180,200,215,.55)';
        c.strokeRect(x * W, y * H, w * W, h * H); c.restore();
        if (adv.labels) drawTag(c, k.box, W, H, describe(claseDe(k), k.attrs), false);
      }
      for (const a of acquired) {
        drawOutline(c, a.box, W, H, t, claseDe(a)); drawReticle(c, a.box, W, H, t, true);
        if (adv.labels) drawTag(c, a.box, W, H, describe(claseDe(a), a.attrs), true);
      }
    }
    // Rejilla tenue encima
    let text = '';
    if (!ready) text = 'Esperando Puerta Cam';
    else if (!live) text = 'Buscando ' + nombreBusqueda() + ' · esperando análisis';
    else if (!fresh || !acquired.length) text = 'Buscando ' + nombreBusqueda() + (activeFilterText() ? ' (' + activeFilterText() + ')' : '') + '…';
    else text = 'Cazado: ' + nombreCazado() + (target !== 'all' && acquired.length > 1 ? ' ×' + acquired.length : '') + (activeFilterText() ? ' · ' + activeFilterText() : '');
    const ms = buscaPersonas() && wantFace() ? modelState.face : buscaVehiculos() && wantPlate() ? modelState.ocr : 'off';
    if (ms === 'loading') text += ' · cargando modelo…'; else if (ms === 'error') text += ' · modelo no disponible: sin dato';
    note.textContent = text; note.hidden = !text;
  }

  let raf = 0, lastInvisibleAt = 0;
  function tick(t) {
    raf = 0;
    if (t - lastInvisibleAt > 60) { renderInvisible(); lastInvisibleAt = t; }
    raf = globalThis.requestAnimationFrame(tick);
  }
  if (typeof globalThis.requestAnimationFrame === 'function') raf = globalThis.requestAnimationFrame(tick);
  const predatorTimer = globalThis.setInterval(renderPredator, 80); // mirilla animada

  // Pantalla completa por ventana (Carlos, 16-12-2026): «poder poner cualquier modo a pantalla completa
  // haciendo doble click y con el esc salir». API Fullscreen real; si no está disponible, ocupa la ventana del navegador.
  let fallbackFull = null;
  const isFull = el => document.fullscreenElement === el || fallbackFull === el;
  function enterFull(d) {
    const el = d.el;
    if (isFull(el)) return;
    lastFull = d;
    el.classList.add('ventana-pantalla-completa');
    const req = el.requestFullscreen || el.webkitRequestFullscreen;
    if (req) {
      try {
        const p = req.call(el, {navigationUI: 'hide'});
        if (p && p.catch) p.catch(() => { fallbackFull = el; el.classList.add('ventana-pantalla-completa-fija'); });
        return;
      } catch {}
    }
    fallbackFull = el; el.classList.add('ventana-pantalla-completa-fija');
  }
  function exitFull() {
    if (document.fullscreenElement) { (document.exitFullscreen || document.webkitExitFullscreen)?.call(document); }
    if (fallbackFull) { fallbackFull.classList.remove('ventana-pantalla-completa', 'ventana-pantalla-completa-fija'); fallbackFull = null; restoreAfterFull(); }
  }
  // Salida de pantalla completa (Carlos, 16-12-2026, t223u): «al volver de pantalla completa de depredador desaparece
  // la ventana y no se puede volver a seleccionar». Si la ventana se cerraba (× de su barra) mientras estaba a pantalla
  // completa, el navegador la dejaba como elemento a pantalla completa pero oculta (display:none): la página parecía
  // normal, pero esa capa invisible se quedaba con todos los clics y no se podía pulsar su botón para recuperarla.
  // Ahora, al cerrarse u ocultarse la ventana a pantalla completa, se sale de pantalla completa; y al salir, la ventana
  // recupera su posición, tamaño y orden guardados.
  let lastFull = null; // última ventana que estuvo a pantalla completa
  function fullNow() {
    const fs = document.fullscreenElement || document.webkitFullscreenElement;
    if (fs) return defs.find(d => d.el === fs) || null;
    return fallbackFull ? defs.find(d => d.el === fallbackFull) || null : null;
  }
  const isHiddenNow = d => d.el.classList.contains('ventana-cerrada') || d.el.hidden || getComputedStyle(d.el).display === 'none';
  function restoreAfterFull() {
    applyAll();
    const d = lastFull;
    if (d && !isHiddenNow(d)) {
      d.el.style.zIndex = String(++zTop);
      // Si quedó fuera de la vista (desplazamiento de la página), se trae a la vista.
      const r = d.el.getBoundingClientRect(), vh = globalThis.innerHeight || 0;
      if (vh && (r.bottom <= 0 || r.top >= vh)) d.el.scrollIntoView?.({block: 'nearest', inline: 'nearest'});
    }
    sizeAllSoon();
  }
  function leaveIfFullHidden() {
    const d = fullNow();
    if (d && isHiddenNow(d)) exitFull();
  }
  const onFsChange = () => {
    const fs = document.fullscreenElement || document.webkitFullscreenElement;
    const entered = defs.find(d => d.el === fs);
    if (entered) lastFull = entered;
    for (const d of defs) if (fs !== d.el && d.el !== fallbackFull) d.el.classList.remove('ventana-pantalla-completa');
    // Al salir, la ventana recupera su posición y tamaño guardados (Esc, doble clic o salida propia del navegador).
    if (!fs) restoreAfterFull(); else { applyAll(); sizeAllSoon(); }
    leaveIfFullHidden();
  };
  function sizeAllSoon() { globalThis.requestAnimationFrame?.(() => { renderInvisible(); renderPredator(); }); }
  document.addEventListener('fullscreenchange', onFsChange);
  document.addEventListener('webkitfullscreenchange', onFsChange);
  // Esc sale de pantalla completa (el navegador ya lo hace en la API real; aquí se asegura también).
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && (fallbackFull || document.fullscreenElement)) exitFull(); }, true);
  const CONTROL = '.ventana-cerrar, .ventana-objetivo, .ventana-asa, .ventana-avanzado, select, button, input, a, label';
  for (const d of defs) {
    d.el.addEventListener('dblclick', e => {
      if (!managed(d) || e.target.closest?.(CONTROL)) return;
      e.preventDefault(); e.stopPropagation();
      if (isFull(d.el)) exitFull(); else enterFull(d);
    });
    d.el.title = d.el.title || 'Doble clic: pantalla completa · Esc: salir';
  }
  // El Mupi virtual lleva un iframe del mismo origen: su doble clic no llega a la ventana, así que se escucha dentro.
  const mupiDef = defs.find(d => d.key === 'mupi');
  function hookMupiFrame() {
    const frame = signage?.querySelector('iframe');
    if (!frame || frame.dataset.ventanaDblclick) return;
    try {
      const doc = frame.contentDocument;
      if (!doc) return;
      frame.dataset.ventanaDblclick = '1';
      doc.addEventListener('dblclick', e => {
        if (!mupiDef || !managed(mupiDef)) return;
        if (isFull(signage)) exitFull(); else enterFull(mupiDef);
      });
    } catch {}
  }
  // El iframe del Mupi virtual está aislado (sandbox allow-scripts): avisa por postMessage.
  globalThis.addEventListener?.('message', e => {
    const frame = signage?.querySelector('iframe');
    if (!frame || e.source !== frame.contentWindow || e.origin !== 'null') return;
    const d = e.data;
    if (!d || d.source !== 'admira-tv-canal' || !mupiDef) return;
    if (d.event === 'ventana-dblclick' && managed(mupiDef)) { if (isFull(signage)) exitFull(); else enterFull(mupiDef); }
    else if (d.event === 'ventana-escape' && isFull(signage)) exitFull();
    else if (d.event === 'ventana-h' && managed(mupiDef)) { select_(mupiDef.key); togglePanel(mupiDef.key); }
  });
  if (signage) {
    hookMupiFrame();
    new MutationObserver(hookMupiFrame).observe(signage, {childList: true});
    setInterval(hookMupiFrame, 2000);
  }


  // ---- Menú oculto por ventana (Carlos, 16-12-2026, t218u): se selecciona la ventana con un clic
  // y H muestra u oculta sus opciones avanzadas. Sin ventana seleccionada, H sigue siendo «ocultar personas». ----
  let selectedKey = null;
  function select_(key) {
    selectedKey = key;
    for (const d of defs) d.el.classList.toggle('ventana-seleccionada', d.key === key);
  }
  document.addEventListener('pointerdown', e => {
    const d = defs.find(x => x.el.contains(e.target));
    select_(d && managed(d) ? d.key : null);
  }, true);
  // Clic dentro del iframe del Mupi: la página pierde el foco y el iframe pasa a ser el elemento activo.
  globalThis.addEventListener?.('blur', () => {
    setTimeout(() => { const f = signage?.querySelector('iframe'); if (f && document.activeElement === f && mupiDef && managed(mupiDef)) select_(mupiDef.key); }, 0);
  });
  const panels = {};
  function togglePanel(key, force) {
    const p = panels[key];
    if (!p) return;
    p.hidden = force === undefined ? !p.hidden : !force;
    if (key === 'depredador' && !p.hidden) buildPredatorPanel();
  }
  document.addEventListener('keydown', e => {
    if (e.key?.toLowerCase() !== 'h' || e.repeat || e.isComposing || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.target?.closest?.('input,textarea,select,[contenteditable]:not([contenteditable="false"])')) return;
    const fsEl = document.fullscreenElement || fallbackFull;
    const d = defs.find(x => x.el === fsEl) || defs.find(x => x.key === selectedKey);
    if (!d || !managed(d) || !panels[d.key]) return;
    e.preventDefault(); e.stopImmediatePropagation();
    togglePanel(d.key);
  }, true);

  function el(tag, props = {}, ...kids) { const n = document.createElement(tag); Object.assign(n, props); n.append(...kids); return n; }
  function makePanel(d) {
    const p = el('div', {className: 'ventana-avanzado', hidden: true});
    p.dataset.ventana = d.key;
    p.setAttribute('role', 'dialog'); p.setAttribute('aria-label', 'Opciones avanzadas · ' + d.title);
    p.append(el('div', {className: 'ventana-avanzado-titulo', textContent: 'Opciones avanzadas · H para ocultar'}));
    const body = el('div', {className: 'ventana-avanzado-cuerpo'});
    p.append(body);
    for (const ev of ['pointerdown', 'click', 'dblclick', 'wheel', 'keydown']) p.addEventListener(ev, e => e.stopPropagation());
    d.el.append(p);
    panels[d.key] = p;
    return body;
  }
  function checkbox(text, checked, onChange, id) {
    const input = el('input', {type: 'checkbox', checked: !!checked});
    if (id) input.id = id;
    input.addEventListener('change', () => onChange(input.checked));
    return el('label', {className: 'ventana-avanzado-fila'}, input, el('span', {textContent: ' ' + text}));
  }
  const defByKey = k => defs.find(d => d.key === k);

  // Modo invisible: intensidad.
  if (defByKey('invisible')) {
    const body = makePanel(defByKey('invisible'));
    const range = el('input', {type: 'range', min: '0', max: '100', step: '5', value: String(Math.round(adv.intensity * 100)), id: 'invisible-intensidad'});
    const out = el('output', {textContent: Math.round(adv.intensity * 100) + ' %'});
    range.addEventListener('input', () => { adv.intensity = Number(range.value) / 100; out.textContent = range.value + ' %'; saveAdv(); renderInvisible(); });
    body.append(el('label', {className: 'ventana-avanzado-fila'}, el('span', {textContent: 'Intensidad de la invisibilidad '}), out), range,
      el('p', {className: 'ventana-avanzado-ayuda', textContent: '0 % = se ven las personas · 100 % = fondo limpio completo.'}));
  }

  // Modo Depredador: filtros del objetivo.
  if (defByKey('depredador')) {
    const body = makePanel(defByKey('depredador'));
    buildPredatorPanel = () => {
      body.replaceChildren();
      // Todo: los filtros de cada categoría, agrupados; cada uno solo se aplica a su categoría.
      if (target === 'all') {
        body.append(el('p', {className: 'ventana-avanzado-sub', textContent: 'Todo: cualquier persona, coche, moto o bici. Los filtros de cada categoría solo se aplican a esa categoría (≈ estimación local)'}));
        for (const k of ['person', 'car', 'bicycle', 'motorcycle']) filtrosDe(k, TARGETS[k]);
      } else filtrosDe(target);
      if (buscaPersonas()) body.append(checkbox('Estimar sexo y edad aunque no filtre (modelo de caras)', adv.faceModel, v => { adv.faceModel = v; saveAdv(); refreshTargets(); }, 'depredador-caras'));
      if (buscaVehiculos()) body.append(checkbox('Leer antigüedad por matrícula aunque no filtre (OCR)', adv.plateOcr, v => { adv.plateOcr = v; saveAdv(); refreshTargets(); }, 'depredador-ocr'));
      body.append(checkbox('Etiqueta con lo estimado junto al contorno', adv.labels, v => { adv.labels = v; saveAdv(); renderPredator(); }, 'depredador-etiquetas'));
      const help = {
        person: 'Sexo y edad: modelo de caras en este navegador; sin cara visible = sin dato. Actitud: con prisa por velocidad al caminar; distraído = lento o parado.',
        car: 'Color: tono dominante de la carrocería. Antigüedad: año aproximado por las letras de la matrícula (no se guarda ni se muestra). Modelo: sin dato.',
        motorcycle: 'Color: tono dominante. Antigüedad: año aproximado por la matrícula (no se guarda ni se muestra). Modelo: sin dato.',
        bicycle: 'Eléctrica o clásica: heurística por velocidad (las eléctricas van más rápido).',
      }[target] || 'Con Todo se caza la primera persona, coche, moto o bici que pase; Real 2 Sim la envía al parque con su categoría.';
      body.append(el('p', {className: 'ventana-avanzado-ayuda', textContent: help + ' Nada sale de este navegador.'}));
    };
    const filtrosDe = (kind, grupo) => {
      const target = kind;
      body.append(el('p', {className: 'ventana-avanzado-sub', textContent: (grupo ? grupo + ' · ' : '') + 'Filtros para ' + TARGETS[target].toLowerCase() + ' (≈ estimación local)'}));
      const f = adv.filters[target];
      for (const def of FILTERS[target] || []) {
        const sel = el('select', {id: 'depredador-filtro-' + (grupo ? target + '-' : '') + def.key});
        sel.append(el('option', {value: 'any', textContent: 'Cualquiera'}));
        for (const [v, label] of Object.entries(def.options)) sel.append(el('option', {value: v, textContent: label}));
        if (def.key === 'modelo') { sel.append(el('option', {value: 'sin', textContent: 'Sin clasificador: sin dato', disabled: true})); sel.disabled = true; sel.title = 'No hay un clasificador de modelos ligero; se muestra «modelo sin dato»'; }
        sel.value = f[def.key] && (def.options[f[def.key]]) ? f[def.key] : 'any';
        sel.addEventListener('change', () => { f[def.key] = sel.value; saveAdv(); locks.clear(); refreshTargets(); });
        body.append(el('label', {className: 'ventana-avanzado-fila'}, el('span', {textContent: def.label + ' '}), sel));
      }
    };
    buildPredatorPanel();
  }

  // Player Virtual y Player Real: depuración de sincro.
  function debugOverlay(d) {
    const box = el('div', {className: 'ventana-depuracion', hidden: true});
    d.el.append(box);
    return box;
  }
  const debugLink = () => {
    const a = el('a', {className: 'ventana-avanzado-enlace', textContent: 'Recargar con tiempos de sincro (?xtoreSyncDebug=1)'});
    try { const u = new URL(globalThis.location.href); u.searchParams.set('xtoreSyncDebug', '1'); a.href = u.href; } catch {}
    return a;
  };
  let lastSnapAt = 0, snapRes = '';
  const mupiD = defByKey('mupi'), ojosD = defByKey('ojos');
  const overlays = {};
  if (mupiD) {
    const body = makePanel(mupiD);
    overlays.mupi = debugOverlay(mupiD);
    body.append(checkbox('Mostrar depuración de sincro', adv.mupiDebug, v => { adv.mupiDebug = v; saveAdv(); updateDebug(); }, 'mupi-depuracion'), debugLink());
  }
  if (ojosD) {
    const body = makePanel(ojosD);
    overlays.ojos = debugOverlay(ojosD);
    ojosD.el.addEventListener('load', e => { if (e.target?.tagName === 'IMG') { lastSnapAt = Date.now(); snapRes = e.target.naturalWidth + '×' + e.target.naturalHeight; } }, true);
    body.append(checkbox('Mostrar estado de sincro y de Ojos Remotos', adv.ojosDebug, v => { adv.ojosDebug = v; saveAdv(); updateDebug(); }, 'ojos-depuracion'), debugLink());
  }
  const txt = id => ($(id)?.textContent || '').trim();
  function updateDebug() {
    if (overlays.mupi) {
      overlays.mupi.hidden = !adv.mupiDebug;
      if (adv.mupiDebug) overlays.mupi.textContent = [txt('signage-relay') || 'Sincro: sin datos', txt('signage-status'), txt('signage-media'), txt('signage-command'), new Date().toLocaleTimeString('es-ES')].filter(Boolean).join('\n');
    }
    if (overlays.ojos) {
      overlays.ojos.hidden = !adv.ojosDebug;
      if (adv.ojosDebug) overlays.ojos.textContent = [txt('mupi-status') || 'Philips07', 'Sincro Mupi: ' + (txt('signage-relay') || 'sin datos'), lastSnapAt ? 'Última foto de Ojos Remotos hace ' + ((Date.now() - lastSnapAt) / 1000).toFixed(1) + ' s · ' + snapRes : 'Sin foto de Ojos Remotos aún'].join('\n');
    }
  }
  setInterval(() => { if (adv.mupiDebug || adv.ojosDebug) updateDebug(); }, 500);
  updateDebug();

  // ---- Sin solapes al abrir (Carlos, 16-12-2026, t219u): si una ventana se enciende y su esquina ya la
  // ocupa otra ventana visible, pasa a la esquina libre más cercana (o en cascada si no hay ninguna). ----
  const shownNow = d => managed(d) && !d.el.hidden && !d.el.classList.contains('ventana-cerrada') && d.el.getClientRects().length > 0 &&
    getComputedStyle(d.el).display !== 'none' && getComputedStyle(d.el).visibility !== 'hidden';
  const overlapFrac = (a, b, H) => {
    const ah = a.w * 9 / 16 * stageBox().w / H, bh = b.w * 9 / 16 * stageBox().w / H;
    const ix = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)), iy = Math.max(0, Math.min(a.y + ah, b.y + bh) - Math.max(a.y, b.y));
    return ix * iy / Math.min(a.w * ah, b.w * bh);
  };
  function cornerRect(corner, w) {
    const {w: W, h: H} = stageBox();
    const m = Math.max(4, Math.min(12, W * 0.01)) ;
    const pw = w * W, ph = pw * 9 / 16;
    return clampRect({x: (corner[1] === 'l' ? m : W - m - pw) / W, y: (corner[0] === 't' ? m : H - m - ph) / H, w});
  }
  function placeWithoutOverlap(d) {
    const {w: W, h: H} = stageBox();
    if (!W || !H || document.fullscreenElement === d.el || fallbackFull === d.el) return false;
    const mine = currentRect(d);
    const others = defs.filter(o => o !== d && shownNow(o)).map(o => currentRect(o));
    const busy = r => others.some(o => overlapFrac(r, o, H) > 0.12);
    if (!busy(mine)) return false;
    const order = ['tl', 'tr', 'bl', 'br'];
    const cx = mine.x + mine.w / 2, cy = mine.y + mine.w * 9 / 16 * W / H / 2;
    const free = order.map(c => ({c, r: cornerRect(c, mine.w)})).filter(o => !busy(o.r))
      .map(o => ({...o, dist: Math.hypot(o.r.x + o.r.w / 2 - cx, o.r.y + o.r.w * 9 / 16 * W / H / 2 - cy)}));
    let r;
    if (free.length) r = free.sort((a, b) => a.dist - b.dist || order.indexOf(a.c) - order.indexOf(b.c))[0].r;
    else {
      // Sin esquina libre: cascada desde su esquina con desplazamiento.
      const base = cornerRect(d.corner, mine.w);
      for (let k = 1; k <= 8 && !r; k++) {
        const cand = clampRect({x: base.x + (d.corner[1] === 'l' ? 1 : -1) * 0.04 * k, y: base.y + (d.corner[0] === 't' ? 1 : -1) * 0.06 * k, w: base.w});
        if (!others.some(o => Math.abs(o.x - cand.x) < 0.02 && Math.abs(o.y - cand.y) < 0.03)) r = cand;
      }
      r ||= base;
    }
    Object.assign(st(d.key), r, {placed: true, auto: true}); save(); apply(d);
    d.el.style.zIndex = String(++zTop);
    return true;
  }
  const wasShown = {};
  let overlapRaf = 0;
  function checkNewlyShown() {
    overlapRaf = 0;
    for (const d of defs) {
      const now = shownNow(d);
      if (now && !wasShown[d.key]) placeWithoutOverlap(d);
      wasShown[d.key] = now;
    }
  }
  const scheduleOverlap = () => { if (!overlapRaf) overlapRaf = (globalThis.requestAnimationFrame || setTimeout)(checkNewlyShown); };
  for (const d of defs) new MutationObserver(scheduleOverlap).observe(d.el, {attributes: true, attributeFilter: ['hidden', 'class']});
  // Una ventana a pantalla completa que se cierra u oculta no puede seguir siendo el elemento a pantalla completa.
  for (const d of defs) new MutationObserver(leaveIfFullHidden).observe(d.el, {attributes: true, attributeFilter: ['hidden', 'class']});
  new MutationObserver(leaveIfFullHidden).observe(stage, {attributes: true, attributeFilter: ['class']});
  new MutationObserver(scheduleOverlap).observe(stage, {attributes: true, attributeFilter: ['class']});
  document.addEventListener('xtore-players-change', scheduleOverlap);
  scheduleOverlap();

  return {
    // Llamado por el bucle de análisis con las detecciones del fotograma (sin inferencia extra).
    detections(predictions, width, height, roi, at, tracks) {
      lastPred = {predictions: (predictions || []).map(p => ({class: p.class, bbox: p.bbox})), width, height, roi: [...roi], at, wall: Date.now()};
      lastRaw = {predictions: predictions || [], tracks: tracks || [], width, height, roi: [...roi], wall: Date.now()};
      try { updateTargets(predictions, tracks, width, height, roi); } catch {}
      renderPredator();
    },
    openWindow, closeWindow, restoreAll,
    // Real 2 Sim (t220u): el objetivo cazado en los últimos 30 s con el Modo Depredador encendido, o null.
    cazado(maxAge = 30000) {
      if (st('depredador').closed || !lastCaught || Date.now() - lastCaught.at > maxAge) return null;
      return {kind: lastCaught.kind, at: lastCaught.at, id: lastCaught.id, foto: fotoReal2SimDe(lastCaught.id, lastCaught.kind) || lastCaught.foto || null, attrs: {...lastCaught.attrs}};
    },
    depredadorEncendido: () => !st('depredador').closed,
    // Real 2 Sim automático: los atributos actuales de la presa con este id (solo categoría y atributos aproximados).
    cazadoDe(id) {
      const c = candidates.find(x => x.id === id) || acquired.find(x => x.id === id);
      if (c) { const a = c.attrs || {}; return {kind: claseDe(c), foto: fotoReal2SimDe(id, claseDe(c)), attrs: {color: a.color || null, antiguedad: ageBucket(a.year), tipo: a.tipo || null, actitud: a.actitud || null}}; }
      return lastCaught && lastCaught.id === id ? {kind: lastCaught.kind, foto: fotoReal2SimDe(id, lastCaught.kind) || lastCaught.foto || null, attrs: {...lastCaught.attrs}} : null;
    },
    destroy() { if (raf) globalThis.cancelAnimationFrame(raf); globalThis.clearInterval(predatorTimer); },
  };
}

if (typeof document !== 'undefined' && document.getElementById('stage')) {
  try { globalThis.xtoreVentanasModos = installVentanasModos({document}); } catch (error) { console.warn('Ventanas de modos no disponibles', error); }
}
