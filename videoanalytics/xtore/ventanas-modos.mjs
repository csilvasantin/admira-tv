// Ventanas de modos sobre la escena Xtore (Carlos, 16-12-2026):
// «enseñar el modo invisible y el modo depredador en dos ventanas idénticas a las de Mupi Virtual y
// Ojos Remotos pero arriba … la pantalla con 4 subpantallas que tienen que ser resizables, movibles y
// cerrables independientemente».
// Las dos ventanas de arriba pintan el Modo invisible y el Modo Depredador a la vez, leyendo el mismo
// <video> de la escena y las mismas detecciones del análisis: no abren otra cámara ni otro detector y
// no cambian la vista principal. Las cuatro ventanas se mueven por su barra de título, se redimensionan
// por la esquina (manteniendo 16:9) y se cierran con ×. Posición y tamaño se guardan en localStorage.
import {paintPredatorBackground, paintPredatorPeople} from './predator-view.mjs';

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
  const comparison = () => stage.classList.contains('mupi-comparacion');
  // La ventana del Mupi virtual solo se gestiona en «Ver ambas»: fuera de ahí conserva su colocación calibrada.
  const managed = d => d.key !== 'mupi' || comparison();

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
      if (!managed(d) || e.target.closest('.ventana-cerrar') || (e.button !== undefined && e.button !== 0)) return;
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
    st(key).closed = true; save(); applyAll(); updateRestore();
  }
  function openWindow(key) {
    const s = st(key);
    if (!s.closed) return false;
    s.closed = false; save(); applyAll(); updateRestore();
    const d = defs.find(x => x.key === key); if (d) d.el.style.zIndex = String(++zTop);
    return true;
  }
  function restoreAll() {
    state = {}; save();
    for (const d of defs) { clearInline(d.el); d.el.classList.remove('ventana-cerrada'); }
    applyAll(); updateRestore();
  }

  // Control «Restaurar ventanas» junto a los botones de vista.
  const restore = document.createElement('button');
  restore.type = 'button'; restore.id = 'ventanas-restaurar'; restore.textContent = 'Restaurar ventanas';
  restore.title = 'Vuelve a abrir y recolocar las ventanas de Modo invisible, Modo Depredador, Mupi virtual y Ojos Remotos';
  const anchor = $('horas-open') || $('invisible-toggle');
  anchor?.parentElement?.insertBefore(restore, anchor.nextSibling);
  restore.addEventListener('click', restoreAll);
  function updateRestore() {
    const closed = defs.filter(d => st(d.key).closed).length;
    restore.dataset.cerradas = String(closed);
    restore.textContent = closed ? 'Restaurar ventanas (' + closed + ')' : 'Restaurar ventanas';
  }

  for (const d of defs) addChrome(d);

  // Los botones existentes vuelven a abrir su ventana si estaba cerrada (sin cambiar su función habitual).
  $('invisible-toggle')?.addEventListener('click', () => openWindow('invisible'));
  $('predator-toggle')?.addEventListener('click', () => openWindow('depredador'));
  for (const id of ['mupi-virtual', 'mupi-both']) $(id)?.addEventListener('click', () => openWindow('mupi'));
  for (const id of ['mupi-philips', 'mupi-both']) $(id)?.addEventListener('click', () => openWindow('ojos'));

  new MutationObserver(applyAll).observe(stage, {attributes: true, attributeFilter: ['class']});
  if (typeof ResizeObserver === 'function') new ResizeObserver(applyAll).observe(stage);
  globalThis.addEventListener?.('resize', applyAll);
  applyAll(); updateRestore();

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

  function renderPredator() {
    const {fig, canvas, note} = predatorWin;
    if (!visible(fig)) return;
    sizeCanvas(canvas);
    const c = canvas.getContext('2d');
    paintPredatorBackground(c, canvas.width, canvas.height);
    const live = lastPred && Date.now() - lastPred.wall < 1500;
    if (live) paintPredatorPeople(c, canvas, lastPred.predictions, lastPred.width, lastPred.height, lastPred.roi, lastPred.at);
    const noSource = !scene || scene.readyState < 2;
    note.textContent = noSource ? 'Esperando Puerta Cam' : live ? '' : 'Esperando análisis';
    note.hidden = !note.textContent;
  }

  let raf = 0, lastInvisibleAt = 0;
  function tick(t) {
    raf = 0;
    if (t - lastInvisibleAt > 60) { renderInvisible(); lastInvisibleAt = t; }
    raf = globalThis.requestAnimationFrame(tick);
  }
  if (typeof globalThis.requestAnimationFrame === 'function') raf = globalThis.requestAnimationFrame(tick);
  const predatorTimer = globalThis.setInterval(renderPredator, 250);

  return {
    // Llamado por el bucle de análisis con las detecciones del fotograma (sin inferencia extra).
    detections(predictions, width, height, roi, at) {
      lastPred = {predictions: (predictions || []).map(p => ({class: p.class, bbox: p.bbox})), width, height, roi: [...roi], at, wall: Date.now()};
      renderPredator();
    },
    openWindow, closeWindow, restoreAll,
    destroy() { if (raf) globalThis.cancelAnimationFrame(raf); globalThis.clearInterval(predatorTimer); },
  };
}

if (typeof document !== 'undefined' && document.getElementById('stage')) {
  try { globalThis.xtoreVentanasModos = installVentanasModos({document}); } catch (error) { console.warn('Ventanas de modos no disponibles', error); }
}
