// Ventanas de modos sobre la escena Xtore (Carlos, 16-12-2026):
// «enseñar el modo invisible y el modo depredador en dos ventanas idénticas a las de Mupi Virtual y
// Ojos Remotos pero arriba … la pantalla con 4 subpantallas que tienen que ser resizables, movibles y
// cerrables independientemente».
// Las dos ventanas de arriba pintan el Modo invisible y el Modo Depredador a la vez, leyendo el mismo
// <video> de la escena y las mismas detecciones del análisis: no abren otra cámara ni otro detector y
// no cambian la vista principal. Las cuatro ventanas se mueven por su barra de título, se redimensionan
// por la esquina (manteniendo 16:9) y se cierran con ×. Posición y tamaño se guardan en localStorage.
import {paintPredatorBackground, paintPredatorPeople} from './predator-view.mjs';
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

  // Control «Restaurar ventanas» junto a los botones de vista.
  const restore = document.createElement('button');
  restore.type = 'button'; restore.id = 'ventanas-restaurar'; restore.textContent = 'Restaurar ventanas';
  restore.title = 'Vuelve a abrir y recolocar las ventanas de Modo invisible, Modo Depredador, Mupi virtual y Ojos Remotos';
  const anchor = $('horas-open') || $('invisible-toggle');
  anchor?.parentElement?.insertBefore(restore, anchor.nextSibling);
  restore.addEventListener('click', restoreAll);
  function updateRestore() {
    const pl = players();
    const closed = defs.filter(d => d.key === 'mupi' ? (pl && !pl.virtual) : d.key === 'ojos' ? (pl && !pl.real) : st(d.key).closed).length;
    restore.dataset.cerradas = String(closed);
    restore.textContent = closed ? 'Restaurar ventanas (' + closed + ')' : 'Restaurar ventanas';
  }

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
        c.drawImage(clean, roiBox.offsetLeft / sw * W, roiBox.offsetTop / sh * H, roiBox.offsetWidth / sw * W, roiBox.offsetHeight / sh * H);
      }
    }
  }

  // ---- Modo Depredador mejorado (Carlos, 16-12-2026): vista térmica de la cámara en directo,
  // desplegable «Objetivo» (persona, coche, bici, moto), mirilla sobre el objetivo y sonido de «cazado». ----
  const TARGETS = {person: 'Persona', car: 'Coche', bicycle: 'Bici', motorcycle: 'Moto'};
  const TARGET_KEY = 'xtore-depredador-objetivo-v1';
  let target = 'person';
  try { const saved = storage?.getItem(TARGET_KEY); if (saved && TARGETS[saved]) target = saved; } catch {}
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
  select.addEventListener('change', () => { target = TARGETS[select.value] ? select.value : 'person'; try { storage?.setItem(TARGET_KEY, target); } catch {} unlockAudio(); locks.clear(); });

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
  let acquired = []; // objetivos actuales normalizados a la escena [x, y, w, h]
  let acquiredAt = 0;

  function updateTargets(predictions, tracks, width, height, roi) {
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
      if (p.class !== target) continue;
      if (!tracked.some(t => t.class === target && iou(t.bbox, p.bbox) > 0.2)) source.push(p);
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
    acquired = current.filter(c => c.class === target).map(c => ({id: c.id, box: norm(c.bbox)}));
    acquiredAt = now;
    // Otros objetos: siluetas atenuadas.
    others = current.filter(c => c.class !== target && c.class === 'person').map(c => ({class: c.class, bbox: c.bbox}));
    othersPred = {width, height, roi};
    // Sonido una vez por objeto nuevo del objetivo, con espera mínima entre sonidos.
    for (const c of current) {
      if (c.class !== target) continue;
      const l = locks.get(c.id);
      if (l && !l.sounded) {
        l.sounded = true;
        if (now - lastSoundAt > 2500) { if (playCazado()) lastSoundAt = now; else lastSoundAt = now; }
      }
    }
  }
  let others = [], othersPred = null;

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
    if (fresh) for (const a of acquired) { drawOutline(c, a.box, W, H, t, target); drawReticle(c, a.box, W, H, t, true); }
    // Rejilla tenue encima
    let text = '';
    if (!ready) text = 'Esperando Puerta Cam';
    else if (!live) text = 'Buscando ' + TARGETS[target].toLowerCase() + ' · esperando análisis';
    else if (!fresh || !acquired.length) text = 'Buscando ' + TARGETS[target].toLowerCase() + '…';
    else text = 'Cazado: ' + TARGETS[target].toLowerCase() + (acquired.length > 1 ? ' ×' + acquired.length : '');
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
    if (fallbackFull) { fallbackFull.classList.remove('ventana-pantalla-completa', 'ventana-pantalla-completa-fija'); fallbackFull = null; applyAll(); }
  }
  const onFsChange = () => {
    for (const d of defs) if (document.fullscreenElement !== d.el && d.el !== fallbackFull) d.el.classList.remove('ventana-pantalla-completa');
    // Al salir, la ventana recupera su posición y tamaño guardados.
    applyAll();
    sizeAllSoon();
  };
  function sizeAllSoon() { globalThis.requestAnimationFrame?.(() => { renderInvisible(); renderPredator(); }); }
  document.addEventListener('fullscreenchange', onFsChange);
  document.addEventListener('webkitfullscreenchange', onFsChange);
  // Esc sale de pantalla completa (el navegador ya lo hace en la API real; aquí se asegura también).
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && (fallbackFull || document.fullscreenElement)) exitFull(); }, true);
  const CONTROL = '.ventana-cerrar, .ventana-objetivo, .ventana-asa, select, button, input, a';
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
  });
  if (signage) {
    hookMupiFrame();
    new MutationObserver(hookMupiFrame).observe(signage, {childList: true});
    setInterval(hookMupiFrame, 2000);
  }

  return {
    // Llamado por el bucle de análisis con las detecciones del fotograma (sin inferencia extra).
    detections(predictions, width, height, roi, at, tracks) {
      lastPred = {predictions: (predictions || []).map(p => ({class: p.class, bbox: p.bbox})), width, height, roi: [...roi], at, wall: Date.now()};
      try { updateTargets(predictions, tracks, width, height, roi); } catch {}
      renderPredator();
    },
    openWindow, closeWindow, restoreAll,
    destroy() { if (raf) globalThis.cancelAnimationFrame(raf); globalThis.clearInterval(predatorTimer); },
  };
}

if (typeof document !== 'undefined' && document.getElementById('stage')) {
  try { globalThis.xtoreVentanasModos = installVentanasModos({document}); } catch (error) { console.warn('Ventanas de modos no disponibles', error); }
}
