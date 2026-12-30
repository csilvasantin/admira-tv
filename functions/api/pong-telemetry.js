// Telemetría ligera del Pong por pantalla (30-dic-2026): qué versión de canal.html carga cada pantalla,
// si está en «previo», qué motor tiene y la última orden de Pong que recibió. Sirve para saber qué ejecuta
// realmente el navegador interno de la Philips 07, que no aparece en el censo de flota.
//   POST/GET ?screen=&v=&previo=&pong=&side=&last=&ua=&err=   → guarda (solo pantallas conocidas)
//   GET ?read=1[&screen=]                                    → lee lo guardado
// No se guarda IP, cookies ni cabeceras. Caduca a los 7 días.
const SCREENS = new Set(['p7-mupi', 'terminator-philips', 'admiranext01-b', 'admiranext05-b', 'virtual-admiranext01-vertical', 'virtual-admiranext05-vertical']);
const clean = (v, n) => String(v == null ? '' : v).replace(/[^\w .:\/+;,()\[\]-]/g, '').slice(0, n);
const key = s => new Request('https://pong-telemetry.admira.tv/' + s);

async function save(request) {
  const u = new URL(request.url);
  let b = {};
  if (request.method === 'POST') { try { b = await request.json(); } catch (_) { b = {}; } }
  const g = k => (b && b[k] != null ? b[k] : u.searchParams.get(k));
  const screen = clean(g('screen'), 48).toLowerCase();
  if (!SCREENS.has(screen)) return Response.json({ ok: false, error: 'screen' }, { status: 400, headers: { 'Cache-Control': 'no-store' } });
  const rec = {
    screen,
    version: clean(g('v'), 40),
    previo: String(g('previo')) === '1' || g('previo') === true,
    pong: clean(g('pong'), 12),
    side: clean(g('side'), 12),
    last: clean(g('last'), 40),
    err: clean(g('err'), 160),
    ua: clean(g('ua'), 200),
    href: clean(g('href'), 120),
    at: Date.now(),
  };
  await caches.default.put(key(screen), new Response(JSON.stringify(rec), { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'max-age=604800' } }));
  return Response.json({ ok: true }, { headers: { 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': '*' } });
}

export async function onRequestPost(ctx) { return save(ctx.request); }

export async function onRequestGet({ request }) {
  const u = new URL(request.url);
  // 30-dic: un GET sin datos (p.ej. ?screen=...) NO debe pisar lo guardado con un registro vacio.
  if (u.searchParams.get('read') !== '1' && !u.searchParams.get('v') && !u.searchParams.get('ua')) {
    u.searchParams.set('read', '1');
  }
  if (u.searchParams.get('read') !== '1') return save(request);
  const want = clean(u.searchParams.get('screen'), 48).toLowerCase();
  const ids = want ? [want] : [...SCREENS];
  const out = {};
  for (const s of ids) {
    const hit = await caches.default.match(key(s));
    out[s] = hit ? await hit.json() : null;
  }
  // terminator-philips es la misma Philips 07 que p7-mupi (alias): si no informa por su cuenta, refleja p7-mupi.
  const tp = out['terminator-philips'];
  let pm = out['p7-mupi'];
  if (pm === undefined) { const h = await caches.default.match(key('p7-mupi')); pm = h ? await h.json() : null; }
  if ((!want || want === 'terminator-philips') && pm && (!tp || !tp.version)) {
    out['terminator-philips'] = { ...pm, screen: 'terminator-philips', aliasOf: 'p7-mupi' };
  }
  return Response.json({ ok: true, screens: out, now: Date.now() }, { headers: { 'Cache-Control': 'no-store' } });
}
