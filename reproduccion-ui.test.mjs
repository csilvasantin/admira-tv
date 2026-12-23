import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFile } from 'node:fs/promises';

const js = await readFile(new URL('./reproduccion/reproduccion.js', import.meta.url), 'utf8');
const now = Date.UTC(2026, 11, 23, 18);
const snapshot = state => ({ ok: true, refreshedAt: now, devices: [{ id: 'd01', label: { es: 'Pantalla principal', en: 'Main display' }, state, alert: ['paused', 'stalled', 'offline'].includes(state), lastSeen: now - 1000, updatedAt: now - 1000 }], summary: { total: 1, playing: state === 'playing' ? 1 : 0, alerts: ['paused', 'stalled', 'offline'].includes(state) ? 1 : 0 } });
const response = (body, status = 200) => ({ status, ok: status >= 200 && status < 300, json: async () => body });

function view(replies) {
  const elements = new Map(), intervals = new Map(), timeouts = new Map(), listeners = new Map(), windowListeners = new Map(), calls = [];
  let sequence = 0;
  function node() {
    const attributes = new Map(), events = new Map();
    return { textContent: '', hidden: false, children: [], className: '',
      append(...children) { this.children.push(...children); },
      replaceChildren(...children) { this.children = children; },
      setAttribute: (name, value) => attributes.set(name, value),
      getAttribute: name => attributes.get(name),
      addEventListener: (name, fn) => events.set(name, fn),
      dispatch: name => events.get(name)?.(),
    };
  }
  const get = id => { if (!elements.has(id)) elements.set(id, node()); return elements.get(id); };
  const document = { readyState: 'complete', documentElement: { lang: 'es' }, hidden: false, getElementById: get, createElement: node, addEventListener: (name, fn) => listeners.set(name, fn) };
  const window = {
    document, AbortController,
    addEventListener: (name, fn) => windowListeners.set(name, fn),
    setInterval: (fn, ms) => { const id = ++sequence; intervals.set(id, { fn, ms }); return id; }, clearInterval: id => intervals.delete(id),
    setTimeout: (fn, ms) => { const id = ++sequence; timeouts.set(id, { fn, ms }); return id; }, clearTimeout: id => timeouts.delete(id),
    fetch: (url, init) => { calls.push({ url, init }); const value = replies.shift(); return value instanceof Error ? Promise.reject(value) : Promise.resolve(value); },
  };
  vm.runInNewContext(js, { window, URL, Number, Date, Promise, Object, Error });
  const flush = () => new Promise(resolve => setImmediate(resolve));
  return { document, calls, intervals, timeouts, get, flush,
    refresh: async () => { get('playbackRefresh').dispatch('click'); await flush(); },
    language: lang => { document.documentElement.lang = lang; listeners.get('admira:languagechange')?.(); },
    tick: async () => { for (const { fn } of [...intervals.values()]) fn(); await flush(); },
    event: (name, value) => windowListeners.get(name)?.(value),
  };
}
const cardText = page => page.get('playbackDevices').children[0].children.map(node => node.textContent || node.children.map(child => child.textContent).join('')).join(' ');

test('pause and recovery render from the same API with an automatic 15-second read', async () => {
  const page = view([response(snapshot('paused')), response(snapshot('playing'))]);
  await page.flush();
  assert.equal(page.calls[0].url, '/api/reproduccion');
  assert.deepEqual([page.calls[0].init.method, page.calls[0].init.credentials, page.calls[0].init.cache], ['GET', 'same-origin', 'no-store']);
  assert.match(page.get('playbackDevices').children[0].className, /alert/);
  assert.match(cardText(page), /En pausa/);
  assert.deepEqual([...page.intervals.values()].map(item => item.ms), [15000]);
  await page.tick();
  assert.match(cardText(page), /Reproduciendo/);
  assert.doesNotMatch(page.get('playbackDevices').children[0].className, /alert/);
  assert.equal(page.timeouts.size, 0);
});

test('ES/EN translates the device and alert state immediately without another API request', async () => {
  const page = view([response(snapshot('stalled'))]); await page.flush();
  page.language('en');
  assert.match(cardText(page), /Main display.*Playback stalled.*content has stopped progressing/);
  assert.equal(page.calls.length, 1);
  page.language('es');
  assert.match(cardText(page), /Pantalla principal.*Reproducción atascada/);
});

test('an expired or forbidden session removes all device data and stops polling', async () => {
  for (const status of [401, 403]) {
    const page = view([response(snapshot('playing')), response({}, status)]); await page.flush();
    assert.equal(page.get('playbackDevices').children.length, 1);
    await page.refresh();
    assert.equal(page.get('playbackDevices').children.length, 0);
    assert.equal(page.get('playbackSummary').children.length, 0);
    assert.equal(page.get('playbackSession').hidden, false);
    assert.match(page.get('playbackNotice').textContent, /Inicia sesión/);
    assert.equal(page.intervals.size, 0);
    await page.refresh(); assert.equal(page.calls.length, 2);
  }
});

test('read failures erase stale cards and retain automatic recovery', async () => {
  const page = view([response(snapshot('playing')), new Error('network'), response(snapshot('playing'))]); await page.flush();
  await page.refresh();
  assert.equal(page.get('playbackDevices').children.length, 0);
  assert.equal(page.intervals.size, 1);
  assert.match(page.get('playbackNotice').textContent, /No se ha podido actualizar/);
  await page.tick(); assert.match(cardText(page), /Reproduciendo/);
});

test('upstream labels are rendered as text and unknown states stay neutral', async () => {
  const data = snapshot('unrecognized'); data.devices[0].label.es = '<img src=x onerror=alert(1)>';
  const page = view([response(data)]); await page.flush();
  assert.equal(page.get('playbackDevices').children[0].children[0].textContent, '<img src=x onerror=alert(1)>');
  assert.match(cardText(page), /Sin confirmar/);
  assert.doesNotMatch(page.get('playbackDevices').children[0].className, /alert/);
});
