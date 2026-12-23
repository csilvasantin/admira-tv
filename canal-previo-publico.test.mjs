// Encargo #8073 (Carlos, 2-dic-2026): /canal en una pestaña cualquiera es un PREVIO (sin sonido, sin mando y sin
// hablar por la pantalla); el canal operativo es del player nativo, de quien tiene sesión y de los equipos dados de alta.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('./canal.html', import.meta.url), 'utf8');
const ini = html.indexOf('/* PREVIO PÚBLICO');
const src = html.slice(html.lastIndexOf('<script>', ini) + 8, html.indexOf('</script>', ini));

function arranca({ search = '?screen=tienda-1', ua = 'Mozilla/5.0 (Macintosh) Chrome/131', alta = null, sesion = 401, permisos = null, allowed = true, lectura = false } = {}) {
  const llamadas = [], guardado = new Map(alta ? [['adtv_operativo', alta]] : []), oyentes = [];
  let recargas = 0;
  const fetch0 = async (url, init = {}) => { llamadas.push([(init.method || 'GET').toUpperCase(), String(url)]);
    if (String(url).startsWith('/auth/session')) {
      const project = new URL(String(url), 'https://admira.tv').searchParams.get('project') || 'admira-tv';
      const status = permisos?.[project] ?? sesion;
      return new Response(JSON.stringify({ ok: status === 200 || status === 403, allowed: status === 200 && allowed, lectura }), { status });
    }
    return new Response('{}'); };
  const doc = { documentElement: { setAttribute() {} }, body: { appendChild() {} }, getElementById: () => null,
    createElement: () => ({ style: {}, setAttribute() {} }), addEventListener: (t, f) => oyentes.push(t) };
  const ctx = vm.createContext({ URLSearchParams, URL, Response, Promise, JSON, Date,
    location: { search, origin: 'https://admira.tv', href: 'https://admira.tv/canal' + search, reload: () => { recargas++; } },
    navigator: { userAgent: ua, sendBeacon: () => 'real' }, document: doc,
    localStorage: { getItem: (k) => guardado.get(k) || null, setItem: (k, v) => guardado.set(k, v) }, fetch: fetch0 });
  ctx.window = ctx; vm.runInContext(src, ctx);
  return { ctx, llamadas, guardado, oyentes, recargas: () => recargas };
}

test('una pestaña cualquiera con ?screen= real queda en previo: ni escribe ni escucha al mando', async () => {
  const p = arranca();
  assert.equal(p.ctx.__ADTV_PREVIO, true);
  for (const [url, init] of [['https://api.admira.store/signage/now', { method: 'POST' }], ['https://api.admira.store/emit', { method: 'POST' }],
    ['https://api.admira.store/locations/cmd?circuit=x'], ['https://brain.digitalavatar.ai/control/cmds?screen=x'], ['https://api.admira.store/locations/mode?c=x']]) {
    const r = await p.ctx.fetch(url, init);
    assert.equal(r.status, 403, url);
  }
  assert.ok(!p.llamadas.some(([m, u]) => /signage\/now|emit|locations|control/.test(u)), 'nada sale a la red');
  assert.equal(p.ctx.navigator.sendBeacon('x', 'y'), true);
  assert.ok(p.oyentes.includes('play') && p.oyentes.includes('volumechange'), 'los medios se silencian');
});

test('el previo lee su playlist sin presentarse como la pantalla (sin w/h/lang/player)', async () => {
  const p = arranca();
  await p.ctx.fetch('/api/playlist?screen=tienda-1&w=1080&h=1920&lang=es&player=1&_=1');
  const [, url] = p.llamadas.find(([, u]) => u.startsWith('/api/playlist'));
  assert.equal(url, '/api/playlist?screen=tienda-1&_=1');
});

test('el player nativo, el equipo dado de alta, el previo de parrilla y el virtual de Xtore siguen operativos', () => {
  for (const caso of [{ ua: 'AdmiraMacOSPlayer/1.7.1 (x) Safari' }, { ua: 'Mozilla/5.0 (Linux; Android 14; wv) AdmiraAndroidPlayer/3' },
    { ua: 'Mozilla/5.0 AdmiraWindowsPlayer/2.0' }, { alta: '{"at":1}' }, { search: '?rundown=tienda-1' },
    { search: '?screen=xtore-virtual-zapatillas' }]) {
    const p = arranca(caso);
    assert.equal(p.ctx.__ADTV_PREVIO, undefined, JSON.stringify(caso));
  }
});

test('con sesión de admira.tv el equipo queda dado de alta y recarga operativo', async () => {
  const p = arranca({ sesion: 200 });
  await new Promise((r) => setTimeout(r, 20));
  assert.ok(p.guardado.get('adtv_operativo'));
  assert.equal(p.recargas(), 1);
});

test('el permiso del player activa emisión aunque la portada raíz esté denegada', async () => {
  const p = arranca({ permisos: { 'admira-tv': 403, 'digitalsignage-player': 200 } });
  await new Promise(resolve => setTimeout(resolve, 20));
  assert.ok(p.llamadas.some(([method, url]) => method === 'GET' && url === '/auth/session?project=digitalsignage-player'));
  assert.ok(p.guardado.get('adtv_operativo'));
  assert.equal(p.recargas(), 1);
  // The next load uses the registration written by the authorized bootstrap.
  const registered = arranca({ alta: p.guardado.get('adtv_operativo') });
  assert.equal(registered.ctx.__ADTV_PREVIO, undefined);
  const response = await registered.ctx.fetch('https://api.admira.store/signage/now', { method: 'POST' });
  assert.equal(response.status, 200);
  assert.ok(registered.llamadas.some(([method, url]) => method === 'POST' && url.endsWith('/signage/now')));
});

test('sin permiso explícito del player o con sesión de lectura el previo sigue sin emitir', async () => {
  for (const options of [
    { permisos: { 'admira-tv': 200, 'digitalsignage-player': 403 } },
    { sesion: 200, allowed: false },
    { sesion: 200, lectura: true },
  ]) {
    const p = arranca(options);
    await new Promise(resolve => setTimeout(resolve, 20));
    assert.equal(p.guardado.get('adtv_operativo'), undefined);
    assert.equal(p.recargas(), 0);
    assert.equal(p.ctx.__ADTV_PREVIO, true);
    const response = await p.ctx.fetch('https://api.admira.store/signage/now', { method: 'POST' });
    assert.equal(response.status, 403);
    assert.ok(!p.llamadas.some(([method, url]) => method === 'POST' && url.endsWith('/signage/now')));
  }
});

test('?previo=1 fuerza el previo incluso en un player nativo', () => {
  assert.equal(arranca({ search: '?screen=tienda-1&previo=1', ua: 'AdmiraMacOSPlayer/1.7.1' }).ctx.__ADTV_PREVIO, true);
});

test('el previo va antes que cualquier otro script del canal y applyAudio lo respeta', () => {
  assert.ok(ini > 0 && ini < html.indexOf('<script', html.indexOf('</script>', ini)));
  // Sólo lo precede la marca blanca (que no toca la red): va antes que todo lo que habla con la red.
  const antes = html.slice(0, html.lastIndexOf('<script>', ini)).match(/<script/g) || [];
  assert.equal(antes.length, 1, 'segundo <script> de la página, tras la marca blanca');
  assert.match(html.slice(0, ini), /\/\* Marca blanca en la emisión/);
  assert.match(html, /function applyAudio\(\)\{\n  if\(window\.__ADTV_PREVIO\) muted=!homeAudioAllowed\(mediaEl\);/);
});

test('los verticales kiosco admiranextNN-b con embed=mupi son operativos; sin embed siguen en previo (15-dic-2026)', () => {
  for (const s of ['admiranext01-b', 'admiranext05-b']) {
    assert.equal(arranca({ search: '?embed=mupi&screen=' + s }).ctx.__ADTV_PREVIO, undefined, s);
    assert.equal(arranca({ search: '?screen=' + s }).ctx.__ADTV_PREVIO, true, s + ' sin embed');
  }
  assert.equal(arranca({ search: '?embed=mupi&screen=admiranext01-b&previo=1' }).ctx.__ADTV_PREVIO, true);
  assert.equal(arranca({ search: '?embed=mupi&screen=tienda-1' }).ctx.__ADTV_PREVIO, true);
});
