/* Private, read-only network view. No player, telemetry writer or local cache. */
(() => {
  'use strict';
  const root = document.getElementById('en-antena-ahora');
  if (!root) return;
  const status = document.getElementById('airNowStatus');
  const cards = document.getElementById('airNowChannels');
  const login = document.getElementById('airNowLogin');
  const refresh = document.getElementById('airNowRefresh');
  const updated = document.getElementById('airNowUpdated');
  const copy = {
    es: {loading:'Consultando la emisión…',login:'Inicia sesión para ver la emisión de tu red.',denied:'Tu cuenta no tiene acceso a esta red.',error:'No se puede confirmar la emisión ahora. Vuelve a actualizar.',empty:'No hay canales activos con señal reciente.',live:'emitiendo',channels:'canales activos',updated:'Última consulta',auto:'Se actualiza cada 20 segundos.',idle:'Sin reproducción confirmada.',playing:'En directo',paused:'En pausa',stalled:'Reproducción detenida',offline:'Sin conexión',standby:'En espera',waiting:'Preparando emisión',unknown:'Sin confirmar',audio:'Audio',video:'Vídeo',image:'Imagen',content:'Contenido'},
    en: {loading:'Checking broadcasts…',login:'Sign in to view your network broadcasts.',denied:'Your account does not have access to this network.',error:'Broadcasts cannot be confirmed right now. Try refreshing.',empty:'No active channels with a recent signal.',live:'on air',channels:'active channels',updated:'Last checked',auto:'Updates every 20 seconds.',idle:'No confirmed playback.',playing:'Live',paused:'Paused',stalled:'Playback stopped',offline:'Offline',standby:'Standby',waiting:'Preparing broadcast',unknown:'Unconfirmed',audio:'Audio',video:'Video',image:'Image',content:'Content'},
  };
  let snapshot = null, phase = 'loading', timer, expirationTimer, controller, sequence = 0;
  const lang = () => document.documentElement.lang === 'es' ? 'es' : 'en';
  const element = (tag, text, className) => {
    const node = document.createElement(tag);
    if (text) node.textContent = text;
    if (className) node.className = className;
    return node;
  };
  function coverURL(value) {
    try {
      const url = new URL(value);
      if (url.protocol === 'https:' && !url.username && !url.password && !url.port &&
          ['stock.admira.store','api.admira.store'].includes(url.hostname) && url.pathname.startsWith('/stock/') &&
          /\.(?:avif|gif|jpe?g|png|webp)$/i.test(url.pathname)) {
        const version = url.searchParams.get('v');
        url.search = ''; url.hash = '';
        if (version && /^\d{1,20}$/.test(version)) url.searchParams.set('v', version);
        return url.href;
      }
    } catch (_) { /* No external fallback. */ }
    return '';
  }
  function render() {
    const t = copy[lang()];
    cards.replaceChildren(); updated.hidden = true;
    login.hidden = phase !== 'login';
    login.href = '/en-antena/?lang=' + lang();
    refresh.hidden = phase === 'login' || phase === 'denied';
    status.textContent = t[phase] || t.error;
    if (phase !== 'ready' || !snapshot) return;
    const channels = snapshot.channels;
    status.textContent = channels.length ? `${snapshot.summary.live} ${t.live} · ${channels.length} ${t.channels}` : t.empty;
    for (const channel of channels) {
      const live = channel.state === 'playing' && channel.current;
      const card = element('article', '', 'air-now-card' + (live ? ' is-live' : ''));
      card.dataset.channel = channel.id;
      card.append(element('span', t[channel.state] || t.unknown, 'air-now-state'));
      if (live) {
        const src = coverURL(channel.current.cover);
        if (src) {
          const image = element('img', '', 'air-now-cover');
          image.src = src; image.alt = ''; image.loading = 'lazy'; image.referrerPolicy = 'no-referrer';
          image.addEventListener('error', () => image.remove(), {once:true});
          card.append(image);
        }
      }
      const label = lang() === 'en' ? channel.label.replace(/^Canal (\d+)$/, 'Channel $1') : channel.label;
      card.append(element('h3', label));
      card.append(element('p', live ? channel.current.title : t.idle, live ? 'air-now-title' : ''));
      if (live) card.append(element('p', t[channel.current.type] || t.content));
      cards.append(card);
    }
    updated.textContent = t.updated + ': ' + new Date(snapshot.refreshedAt).toLocaleTimeString(lang(), {hour:'2-digit',minute:'2-digit',second:'2-digit'}) + ' · ' + t.auto;
    updated.hidden = false;
  }
  function clear(next) { clearTimeout(expirationTimer); snapshot = null; phase = next; render(); }
  async function load() {
    clearTimeout(timer);
    controller?.abort();
    const current = ++sequence;
    controller = new AbortController();
    const requestController = controller;
    const timeout = setTimeout(() => requestController.abort(), 30000);
    refresh.disabled = true;
    try {
      const response = await fetch('/api/en-antena', {credentials:'same-origin',cache:'no-store',signal:controller.signal,headers:{Accept:'application/json'}});
      if (current !== sequence) return;
      if (response.status === 401 || response.status === 403) return clear(response.status === 401 ? 'login' : 'denied');
      if (!response.ok) throw Error('unavailable');
      const body = await response.json();
      if (current !== sequence) return;
      if (!body?.ok || !Array.isArray(body.channels) || !body.summary || !Number.isFinite(body.refreshedAt) ||
          Date.now() - body.refreshedAt > 45000 || body.refreshedAt > Date.now() + 30000) throw Error('invalid snapshot');
      clearTimeout(expirationTimer);
      snapshot = body; phase = 'ready'; render();
      expirationTimer = setTimeout(() => clear('error'), Math.max(0, 45000 - (Date.now() - body.refreshedAt)));
    } catch (_) {
      if (current === sequence) clear('error');
    } finally {
      clearTimeout(timeout);
      if (current === sequence) {
        refresh.disabled = false;
        if (!document.hidden && !['login','denied'].includes(phase)) timer = setTimeout(load, 20000);
      }
    }
  }
  function suspend() { clearTimeout(timer); ++sequence; controller?.abort(); refresh.disabled = false; clear('loading'); }
  refresh.addEventListener('click', load);
  document.addEventListener('admira:languagechange', render);
  document.addEventListener('visibilitychange', () => document.hidden ? suspend() : load());
  window.addEventListener('pagehide', suspend);
  window.addEventListener('pageshow', event => { if (event.persisted) load(); });
  render(); load();
})();
