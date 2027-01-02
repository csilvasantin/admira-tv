/**
 * xpaceos-wall-client.mjs — Receptor ligero de Sincro y Extendido desde XpaceOS (admira.live)
 * para los players de teléfonos en admira.tv (iPhone 14 Pro Max, iPhone Duo, Samsung Galaxy Z Fold 8).
 *
 * - Consulta GET /api/wall?group=xpaceos&screen=<id> cada ~1,8 s.
 * - En «sync» o «extended», superpone una capa fija limpia (data-adm-ok="1") sincronizada por reloj común.
 * - En «own» (Individual) o cuando caduca el TTL, retira la capa y deja seguir el player normal sin recargar.
 */

const ALIAS = {
  'samsung-fold': ['samsung-fold', 'samsung-galaxy-fold-8-mupi'],
  'samsung-galaxy-fold-8-mupi': ['samsung-galaxy-fold-8-mupi', 'samsung-fold'],
  'iphone-duo-fisico': ['iphone-duo', 'iphone-duo-fisico'],
  'iphone-duo': ['iphone-duo', 'iphone-duo-fisico'],
  'iphone-14-pro-max-macstudio': ['iphone14', 'iphone-14-pro-max-macstudio'],
  iphone14: ['iphone14', 'iphone-14-pro-max-macstudio'],
};

/** Detecta el identificador de pantalla del player actual (?screen= o [data-screen]). */
export function detectarPantalla(doc = globalThis.document, loc = globalThis.location) {
  try {
    const q = new URLSearchParams(loc?.search || '').get('screen');
    if (q && /^[a-z0-9][a-z0-9._-]{0,63}$/i.test(q.trim())) return q.trim().toLowerCase();
  } catch {}
  try {
    const attr = doc?.querySelector?.('[data-screen]')?.getAttribute?.('data-screen');
    if (attr && /^[a-z0-9][a-z0-9._-]{0,63}$/i.test(attr.trim())) return attr.trim().toLowerCase();
  } catch {}
  // El canal guarda su pantalla en adtv_screen cuando la dirección no la trae (?screen=).
  // Así el canal que muestra la app del iPhone Duo sigue el muro aunque se abra sin ?screen=.
  try {
    const guardada = globalThis.localStorage?.getItem?.('adtv_screen');
    if (guardada && /^[a-z0-9][a-z0-9._-]{0,63}$/i.test(String(guardada).trim())) return String(guardada).trim().toLowerCase();
  } catch {}
  return '';
}

/** Espera hasta la siguiente consulta: ~1,8 s si va bien; se duplica por cada fallo seguido, hasta 30 s. */
export function esperaConsulta(fallosSeguidos, intervaloMs = 1800) {
  if (!(fallosSeguidos > 0)) return intervaloMs;
  return Math.min(intervaloMs * 2 ** Math.min(fallosSeguidos, 10), 30000);
}

/** Busca la zona de una pantalla dentro del mapa de zonas de XpaceOS (con alias). */
export function buscarZona(zonas, screen) {
  if (!zonas || typeof zonas !== 'object' || !screen) return null;
  const s = String(screen).toLowerCase();
  const candidates = ALIAS[s] || [s];
  for (const k of candidates) {
    if (Object.hasOwn(zonas, k) && zonas[k]) return zonas[k];
  }
  return null;
}

/** Calcula qué pieza y qué segundo reproducir según el reloj común del servidor. */
export function piezaActualEnReloj(media, ahoraMs) {
  if (!media || typeof media !== 'object') return null;
  if (media.kind === 'iot' && Array.isArray(media.lista) && Array.isArray(media.tiempos) && media.lista.length) {
    const total = media.tiempos.reduce((a, b) => a + b, 0);
    if (!(total > 0)) return null;
    let ms = (((ahoraMs + (media.avance || 0)) % total) + total) % total;
    let i = 0;
    while (i < media.tiempos.length - 1 && ms >= media.tiempos[i]) {
      ms -= media.tiempos[i++];
    }
    const id = media.lista[i];
    return {
      key: 'iot:' + id,
      tipo: 'video',
      url: 'https://stock.admira.store/stock/' + id + '/asset.mp4',
      offsetSec: ms / 1000,
    };
  }
  if (media.kind === 'single' && typeof media.url === 'string' && media.url) {
    let offsetSec = 0;
    if (media.tipo !== 'image' && Number.isFinite(media.startedAt)) {
      const elapsed = Math.max(0, ahoraMs - media.startedAt);
      offsetSec = media.durationMs > 0 ? (elapsed % media.durationMs) / 1000 : elapsed / 1000;
    }
    return {
      key: 'single:' + media.url,
      tipo: media.tipo === 'image' ? 'image' : 'video',
      url: media.url,
      offsetSec,
    };
  }
  return null;
}

/**
 * Calcula la geometría CSS del contenedor de zona y del elemento de vídeo/imagen dentro de la vista.
 * - sync: contain a pantalla completa.
 * - extended: recorte exacto de (zona.x, zona.y, zona.w, zona.h) sobre (plano.w, plano.h) con cover.
 */
export function calcularGeometriaCapa(mode, plano, zona, viewW, viewH, mediaW, mediaH) {
  if (!(viewW > 0) || !(viewH > 0) || !(mediaW > 0) || !(mediaH > 0) || !plano || !zona) return null;
  const extendido = mode === 'extended';
  const a = zona.w, b = zona.h, w = plano.w, h = plano.h;
  if (!(a > 0) || !(b > 0) || !(w > 0) || !(h > 0)) return null;

  const escala = Math.min(viewW / a, viewH / b);
  const cw = extendido ? a * escala : viewW;
  const ch = extendido ? b * escala : viewH;
  const stage = {
    left: (viewW - cw) / 2,
    top: (viewH - ch) / 2,
    width: cw,
    height: ch,
  };
  const W = extendido ? w : cw;
  const H = extendido ? h : ch;
  const A = extendido ? a : cw;
  const B = extendido ? b : ch;
  const k = (extendido ? Math.max : Math.min)(W / mediaW, H / mediaH);
  const ancho = mediaW * k;
  const alto = mediaH * k;
  const media = {
    widthPct: (100 * ancho) / A,
    heightPct: (100 * alto) / B,
    leftPct: (100 * ((W - ancho) / 2 - (extendido ? zona.x : 0))) / A,
    topPct: (100 * ((H - alto) / 2 - (extendido ? zona.y : 0))) / B,
  };
  return { stage, media };
}

export function iniciarReceptorXpaceOS(opciones = {}) {
  const doc = opciones.document || globalThis.document;
  const win = opciones.window || globalThis.window;
  const fetchImpl = opciones.fetch || globalThis.fetch;
  if (!doc || !win || typeof fetchImpl !== 'function') return null;

  const screen = opciones.screen || detectarPantalla(doc, win.location);
  if (!screen) return null;

  let estado = null;
  let desfase = 0;
  let fallos = 0;
  let overlay = null;
  let stageEl = null;
  let mediaEl = null;
  let claveActual = '';
  let pollTimer = 0;
  let tickTimer = 0;

  function limpiarCapa() {
    claveActual = '';
    if (mediaEl && mediaEl.tagName === 'VIDEO') {
      try { mediaEl.pause(); mediaEl.removeAttribute('src'); mediaEl.load(); } catch {}
    }
    mediaEl = null;
    stageEl = null;
    if (overlay) { overlay.remove(); overlay = null; }
  }

  function asegurarCapa(tipo) {
    if (!overlay) {
      overlay = doc.createElement('div');
      overlay.id = 'xpaceos-wall-overlay';
      overlay.setAttribute('data-adm-ok', '1');
      overlay.setAttribute('aria-label', 'XpaceOS Wall');
      Object.assign(overlay.style, {
        position: 'fixed', inset: '0', zIndex: '2147483640',
        background: '#000', overflow: 'hidden', pointerEvents: 'none',
      });
      stageEl = doc.createElement('div');
      Object.assign(stageEl.style, { position: 'fixed', overflow: 'hidden', inset: '0' });
      overlay.append(stageEl);
      (doc.getElementById('wrap') || doc.body || doc.documentElement).append(overlay);
    }
    const wantTag = tipo === 'image' ? 'IMG' : 'VIDEO';
    if (!mediaEl || mediaEl.tagName !== wantTag) {
      if (mediaEl && mediaEl.tagName === 'VIDEO') {
        try { mediaEl.pause(); mediaEl.removeAttribute('src'); mediaEl.load(); } catch {}
      }
      mediaEl?.remove();
      mediaEl = doc.createElement(wantTag.toLowerCase());
      Object.assign(mediaEl.style, { position: 'absolute', objectFit: 'fill' });
      if (wantTag === 'VIDEO') {
        mediaEl.muted = true;
        mediaEl.playsInline = true;
        mediaEl.autoplay = true;
        mediaEl.loop = true;
        mediaEl.setAttribute('muted', '');
        mediaEl.setAttribute('playsinline', '');
      }
      stageEl.append(mediaEl);
    }
  }

  function pintarCuadro() {
    if (!estado || !estado.active || doc.hidden) return;
    const zona = estado.zona || buscarZona(estado.zonas, screen);
    if (!zona) { limpiarCapa(); return; }
    const ahora = Date.now() + desfase;
    if (estado.expiresAt && ahora > estado.expiresAt) { estado = null; limpiarCapa(); return; }
    const pieza = piezaActualEnReloj(estado.media, ahora);
    if (!pieza) { limpiarCapa(); return; }

    asegurarCapa(pieza.tipo);
    if (claveActual !== pieza.key) {
      claveActual = pieza.key;
      mediaEl.src = pieza.url;
      if (mediaEl.tagName === 'VIDEO') {
        mediaEl.muted = true;
        try { mediaEl.play()?.catch?.(() => {}); } catch {}
      }
    }
    const mw = mediaEl.tagName === 'VIDEO' ? mediaEl.videoWidth : mediaEl.naturalWidth;
    const mh = mediaEl.tagName === 'VIDEO' ? mediaEl.videoHeight : mediaEl.naturalHeight;
    if (!(mw > 0) || !(mh > 0)) return;
    const geom = calcularGeometriaCapa(estado.mode, estado.plano, zona, win.innerWidth || zona.w, win.innerHeight || zona.h, mw, mh);
    if (!geom) return;
    Object.assign(stageEl.style, {
      left: geom.stage.left + 'px',
      top: geom.stage.top + 'px',
      width: geom.stage.width + 'px',
      height: geom.stage.height + 'px',
    });
    Object.assign(mediaEl.style, {
      width: geom.media.widthPct + '%',
      height: geom.media.heightPct + '%',
      left: geom.media.leftPct + '%',
      top: geom.media.topPct + '%',
    });
    if (mediaEl.tagName === 'VIDEO' && mediaEl.readyState >= 1) {
      const target = Number.isFinite(mediaEl.duration) && mediaEl.duration > 0
        ? pieza.offsetSec % mediaEl.duration
        : pieza.offsetSec;
      if (!mediaEl.seeking && Math.abs(mediaEl.currentTime - target) > 0.45) {
        try { mediaEl.currentTime = target; } catch {}
      }
      if (mediaEl.paused) {
        try { mediaEl.play()?.catch?.(() => {}); } catch {}
      }
    }
  }

  async function consultar() {
    if (doc.hidden) {
      pollTimer = win.setTimeout(consultar, 2500);
      return;
    }
    const t0 = Date.now();
    try {
      const r = await fetchImpl('/api/wall?group=xpaceos&screen=' + encodeURIComponent(screen), {
        cache: 'no-store',
        credentials: 'omit',
        signal: AbortSignal.timeout(6000),
      });
      if (!r.ok) throw new Error('http_' + r.status);
      const dato = await r.json();
      fallos = 0;
      if (Number.isFinite(dato?.now)) desfase = dato.now - (Date.now() + t0) / 2;
      if (dato?.active && (dato.mode === 'sync' || dato.mode === 'extended') && (dato.zona || buscarZona(dato.zonas, screen))) {
        estado = dato;
        pintarCuadro();
      } else {
        estado = null;
        limpiarCapa();
      }
    } catch {
      if (++fallos >= 5) { estado = null; limpiarCapa(); }
    }
    pollTimer = win.setTimeout(consultar, esperaConsulta(fallos, opciones.intervalMs || 1800));
  }

  tickTimer = win.setInterval(pintarCuadro, 250);
  const onVis = () => { if (!doc.hidden) { consultar(); pintarCuadro(); } };
  doc.addEventListener('visibilitychange', onVis);
  win.addEventListener('resize', pintarCuadro);
  consultar();

  return {
    detener() {
      win.clearTimeout(pollTimer);
      win.clearInterval(tickTimer);
      doc.removeEventListener('visibilitychange', onVis);
      win.removeEventListener('resize', pintarCuadro);
      estado = null;
      limpiarCapa();
    }
  };
}

if (typeof window !== 'undefined' && typeof document !== 'undefined') {
  const boot = () => iniciarReceptorXpaceOS();
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot, { once: true });
  else boot();
}
