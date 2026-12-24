import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const html = fs.readFileSync(new URL('./canal.html', import.meta.url), 'utf8');

function extractBlock() {
  const start = html.indexOf('function clampCtxMenuPos(');
  const end = html.indexOf('window.AdmiraPlayerContextMenu=AdmiraPlayerContextMenu;');
  assert.ok(start > 0 && end > start, 'Context menu implementation block must exist in canal.html');
  return html.slice(start, end + 'window.AdmiraPlayerContextMenu=AdmiraPlayerContextMenu;'.length);
}

function makeFakeEnv(opts = {}) {
  const listeners = { doc: {}, win: {} };
  const addL = (bag) => (ev, fn) => { (bag[ev] ||= []).push(fn); };
  const fire = (bag, ev, event) => { for (const fn of (bag[ev] || [])) fn(event); };

  function mkClassList() {
    const set = new Set();
    return {
      add: (...c) => c.forEach(x => set.add(x)),
      remove: (...c) => c.forEach(x => set.delete(x)),
      contains: (c) => set.has(c),
      toggle: (c, f) => (f === undefined ? (set.has(c) ? set.delete(c) : set.add(c)) : (f ? set.add(c) : set.delete(c)))
    };
  }

  function mkEl(tag) {
    const attrs = {};
    const children = [];
    const elListeners = {};
    const el = {
      tagName: String(tag || 'DIV').toUpperCase(),
      id: '',
      className: '',
      type: '',
      dataset: {},
      style: {},
      offsetWidth: 210,
      offsetHeight: 136,
      textContent: '',
      classList: mkClassList(),
      children,
      setAttribute(k, v) { attrs[k] = String(v); },
      getAttribute(k) { return Object.prototype.hasOwnProperty.call(attrs, k) ? attrs[k] : null; },
      append(...nodes) { for (const n of nodes) { children.push(n); n.parentNode = el; } },
      appendChild(n) { children.push(n); n.parentNode = el; return n; },
      addEventListener(ev, fn) { (elListeners[ev] ||= []).push(fn); },
      dispatch(ev, event = {}) {
        event.stopPropagation ||= () => {};
        event.preventDefault ||= () => {};
        for (const fn of (elListeners[ev] || [])) fn(event);
      },
      contains(target) {
        if (target === el) return true;
        return children.some(c => typeof c.contains === 'function' && c.contains(target));
      },
      focus() { doc.activeElement = el; },
      set innerHTML(s) {
        // Parse the two spans created by mkBtn
        const mIco = s.match(/ctx-ico[^>]*>([^<]*)</);
        const mLbl = s.match(/ctx-lbl[^>]*>([^<]*)</);
        el._ico = { textContent: mIco ? mIco[1] : '' };
        el._lbl = { textContent: mLbl ? mLbl[1] : '' };
      },
      querySelector(sel) {
        if (sel === '.ctx-ico') return el._ico;
        if (sel === '.ctx-lbl') return el._lbl;
        return null;
      }
    };
    return el;
  }

  const wrap = mkEl('div');
  wrap.id = 'wrap';
  const docEl = mkEl('html');
  docEl.classList.add('admira-idle');
  const body = mkEl('body');
  let fullscreenExited = false;
  let closed = false;
  let nativeQuit = false;
  let parentMsg = null;

  const doc = {
    documentElement: docEl,
    body,
    activeElement: null,
    fullscreenElement: opts.fullscreen ? wrap : null,
    exitFullscreen() { fullscreenExited = true; doc.fullscreenElement = null; return Promise.resolve(); },
    createElement: (tag) => mkEl(tag),
    addEventListener: addL(listeners.doc)
  };

  const win = {
    innerWidth: opts.innerWidth ?? 1920,
    innerHeight: opts.innerHeight ?? 1080,
    addEventListener: addL(listeners.win),
    close() { closed = true; },
    parent: opts.inIframe ? { postMessage(msg, target) { parentMsg = { msg, target }; } } : null,
    AdmiraNative: opts.nativeQuit ? { quit() { nativeQuit = true; } } : undefined
  };
  if (!opts.inIframe) win.parent = win;

  let applyAudioCalls = 0;
  let setPausedCalls = [];
  let playCalls = 0;

  const sandbox = {
    window: win,
    document: doc,
    $: (id) => (id === 'wrap' ? wrap : null),
    XTORE_PARENT: opts.xtoreParent || '',
    muted: opts.muted ?? false,
    volume: opts.volume ?? 1,
    paused: opts.paused ?? false,
    mediaEl: {
      play() { playCalls++; return Promise.resolve(); }
    },
    applyAudio() { applyAudioCalls++; },
    setPaused(p) { sandbox.paused = !!p; setPausedCalls.push(!!p); }
  };

  vm.runInNewContext(extractBlock(), sandbox);

  return {
    sandbox,
    api: win.AdmiraPlayerContextMenu,
    wrap,
    doc,
    win,
    fireDoc: (ev, e) => fire(listeners.doc, ev, e),
    fireWin: (ev, e) => fire(listeners.win, ev, e),
    getStats: () => ({ applyAudioCalls, setPausedCalls, playCalls, closed, fullscreenExited, nativeQuit, parentMsg })
  };
}

test('CSS and whitelist structure for #playerCtxMenu in canal.html', () => {
  assert.match(html, /#playerCtxMenu{/, 'context menu CSS rule present');
  assert.ok(html.includes('html.admira-ctx-open, html.admira-ctx-open *{ cursor:default !important; }'), 'cursor stays visible while open');
  assert.ok(html.includes("menu.setAttribute('data-adm-ok','1')"), 'ALWAYS ON TOP whitelist attribute set');
  assert.ok(html.includes("($('wrap')||document.body).appendChild(menu)"), 'mounted inside #wrap so capasAjenas ignores it');
});

test('clampCtxMenuPos keeps menu inside horizontal, ultrawide, and vertical viewports', () => {
  const { api } = makeFakeEnv();
  // Horizontal bottom-right corner
  assert.deepEqual({ ...api.clamp(1900, 1060, 210, 136, 1920, 1080, 8) }, { left: 1702, top: 936 });
  // Ultrawide 3840x1080
  assert.deepEqual({ ...api.clamp(3830, 1070, 210, 136, 3840, 1080, 8) }, { left: 3622, top: 936 });
  // Vertical 2160x3840
  assert.deepEqual({ ...api.clamp(2150, 3820, 210, 136, 2160, 3840, 8) }, { left: 1942, top: 3696 });
  // Top-left negative / zero clamped to padding
  assert.deepEqual({ ...api.clamp(-20, 0, 210, 136, 1920, 1080, 8) }, { left: 8, top: 8 });
  // Normal interior position untouched
  assert.deepEqual({ ...api.clamp(400, 300, 210, 136, 1920, 1080, 8) }, { left: 400, top: 300 });
});

test('right-click opens menu, toggles Mutear/Desmutear and Pausar/Despausar with live labels', () => {
  const env = makeFakeEnv({ muted: false, volume: 0.8, paused: false });
  let prevented = false;
  env.fireDoc('contextmenu', {
    target: { tagName: 'VIDEO' },
    clientX: 1850,
    clientY: 1020,
    preventDefault() { prevented = true; },
    stopPropagation() {}
  });

  assert.equal(prevented, true);
  assert.equal(env.api.isOpen(), true);
  assert.equal(env.doc.documentElement.classList.contains('admira-ctx-open'), true);
  assert.equal(env.doc.documentElement.classList.contains('admira-idle'), false);

  const menu = env.wrap.children.find(c => c.id === 'playerCtxMenu');
  assert.ok(menu, 'menu mounted inside #wrap');
  assert.equal(menu.getAttribute('data-adm-ok'), '1');
  assert.equal(menu.style.left, '1702px');
  assert.equal(menu.style.top, '936px');

  const [btnMute, btnPause, sep, btnWorkMode, btnExit] = menu.children;
  assert.equal(btnMute.querySelector('.ctx-lbl').textContent, 'Mutear');
  assert.equal(btnPause.querySelector('.ctx-lbl').textContent, 'Pausar');
  assert.equal(sep.getAttribute('role'), 'separator');
  assert.equal(btnWorkMode.querySelector('.ctx-lbl').textContent, 'Salir · Modo trabajo (no relanzar)');
  assert.equal(btnExit.querySelector('.ctx-lbl').textContent, 'Salir');

  // Click Mutear -> mutes player, calls applyAudio, closes menu
  btnMute.dispatch('click');
  assert.equal(env.sandbox.muted, true);
  assert.equal(env.getStats().applyAudioCalls, 1);
  assert.equal(env.api.isOpen(), false);

  // Reopen -> label now says Desmutear; click -> unmutes
  env.api.open(120, 120);
  assert.equal(btnMute.querySelector('.ctx-lbl').textContent, 'Desmutear');
  btnMute.dispatch('click');
  assert.equal(env.sandbox.muted, false);
  assert.equal(env.getStats().applyAudioCalls, 2);

  // Reopen & click Pausar -> pauses via setPaused(true)
  env.api.open(120, 120);
  assert.equal(btnPause.querySelector('.ctx-lbl').textContent, 'Pausar');
  btnPause.dispatch('click');
  assert.equal(env.sandbox.paused, true);
  assert.deepEqual(env.getStats().setPausedCalls, [true]);

  // Reopen & click Despausar -> resumes via setPaused(false)
  env.api.open(120, 120);
  assert.equal(btnPause.querySelector('.ctx-lbl').textContent, 'Despausar');
  btnPause.dispatch('click');
  assert.equal(env.sandbox.paused, false);
  assert.deepEqual(env.getStats().setPausedCalls, [true, false]);
});

test('Salir exits fullscreen, closes window, notifies iframe parent, and uses AdmiraNative.quit when available', () => {
  // Browser / Chrome kiosk / Electron window.close + fullscreen + iframe
  const webEnv = makeFakeEnv({ fullscreen: true, inIframe: true, xtoreParent: 'https://admira.tv' });
  webEnv.api.open(200, 200);
  const webMenu = webEnv.wrap.children.find(c => c.id === 'playerCtxMenu');
  const btnExit = webMenu.children[4];
  btnExit.dispatch('click');

  const st = webEnv.getStats();
  assert.equal(webEnv.api.isOpen(), false);
  assert.equal(st.fullscreenExited, true);
  assert.equal(st.closed, true);
  assert.deepEqual(JSON.parse(JSON.stringify(st.parentMsg)), {
    msg: { source: 'admira-tv-canal', event: 'ventana-salir' },
    target: 'https://admira.tv'
  });

  // Native Electron/App bridge with AdmiraNative.quit()
  const nativeEnv = makeFakeEnv({ nativeQuit: true });
  nativeEnv.api.open(200, 200);
  const res = nativeEnv.api.exitPlayer();
  assert.equal(res, 'native-quit');
  assert.equal(nativeEnv.getStats().nativeQuit, true);
});

test('closes on Escape, outside click, and blur; ignores contextmenu inside form inputs', () => {
  const env = makeFakeEnv();

  // Contextmenu on INPUT must not be intercepted
  let prevented = false;
  env.fireDoc('contextmenu', {
    target: { tagName: 'INPUT' },
    clientX: 100,
    clientY: 100,
    preventDefault() { prevented = true; },
    stopPropagation() {}
  });
  assert.equal(prevented, false);
  assert.equal(env.api.isOpen(), false);

  // Escape closes
  env.api.open(100, 100);
  assert.equal(env.api.isOpen(), true);
  let escPrevented = false;
  env.fireWin('keydown', { key: 'Escape', preventDefault() { escPrevented = true; }, stopPropagation() {} });
  assert.equal(escPrevented, true);
  assert.equal(env.api.isOpen(), false);

  // Outside click closes
  env.api.open(100, 100);
  env.fireDoc('click', { target: { tagName: 'DIV' } });
  assert.equal(env.api.isOpen(), false);

  // Blur closes
  env.api.open(100, 100);
  env.fireWin('blur', {});
  assert.equal(env.api.isOpen(), false);
});


test('Salir · Modo trabajo (no relanzar) invokes AdmiraNative.exitWorkMode and falls back cleanly on web', () => {
  const nativeEnv = makeFakeEnv({ nativeQuit: true });
  let nativeWorkModeCalled = false;
  nativeEnv.sandbox.window.AdmiraNative.exitWorkMode = () => { nativeWorkModeCalled = true; };
  nativeEnv.api.open(200, 200);
  const menu = nativeEnv.wrap.children.find(c => c.id === 'playerCtxMenu');
  const btnWorkMode = menu.children[3];
  assert.equal(btnWorkMode.dataset.action, 'workmode');
  btnWorkMode.dispatch('click');
  assert.equal(nativeWorkModeCalled, true);
  assert.equal(nativeEnv.api.isOpen(), false);

  const webEnv = makeFakeEnv({ fullscreen: true, inIframe: true, xtoreParent: 'https://admira.tv' });
  webEnv.api.open(200, 200);
  const res = webEnv.api.exitWorkMode();
  assert.equal(res, 'window-close');
  assert.equal(webEnv.getStats().closed, true);
});
