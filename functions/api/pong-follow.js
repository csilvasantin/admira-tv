// Philips 07 · lectura pública de solo lectura de las colas de órdenes de Pong (30-dic-2026).
// El navegador interno de la Philips puede quedar en «previo» (sin UA de player nativo ni sesión) y entonces
// canal.html bloquea en local las lecturas de /locations/cmd: nunca veía fondos-completo / fondos-off.
// Esta ruta del mismo origen devuelve únicamente las órdenes de Pong de las cuatro colas implicadas,
// sin datos de pantalla, IP ni credenciales. No escribe nada.
const IDS = new Set(['p7-mupi', 'terminator-philips', 'admiranext01-b', 'admiranext05-b']);
const PONG = /^(?:fondos?[-_]?|pong[-_]?|sincro-fondos|partida-completa)/i;
const HOSTS = ['https://api.admira.store/locations/cmd', 'https://brain.digitalavatar.ai/locations/cmd'];

async function readQueue(id) {
  for (const h of HOSTS) {
    try {
      const r = await fetch(h + '?id=' + encodeURIComponent(id) + '&since=0', { headers: { accept: 'application/json' }, cf: { cacheTtl: 0 } });
      if (!r.ok) continue;
      const d = await r.json();
      const list = Array.isArray(d && d.commands) ? d.commands : (Array.isArray(d && d.cmds) ? d.cmds : []);
      return {
        id,
        seq: Number(d && d.seq) || 0,
        commands: list
          .filter(c => c && PONG.test(String(c.cmd || '').trim().replace(/^\//, '')))
          .map(c => ({ cid: Number(c.cid) || 0, ts: Number(c.ts) || 0, cmd: String(c.cmd || '').slice(0, 40), screen: String(c.screen || '') })),
      };
    } catch (_) {}
  }
  return null;
}

export async function onRequestGet({ request }) {
  const u = new URL(request.url);
  const ids = String(u.searchParams.get('ids') || u.searchParams.get('id') || '')
    .split(',').map(s => s.trim().toLowerCase()).filter(Boolean);
  if (!ids.length || ids.some(id => !IDS.has(id))) {
    return Response.json({ ok: false, error: 'ids' }, { status: 400, headers: { 'Cache-Control': 'no-store' } });
  }
  const queues = await Promise.all(ids.map(readQueue));
  const ok = queues.every(Boolean);
  return Response.json({ ok, queues, now: Date.now() }, { status: ok ? 200 : 502, headers: { 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': '*' } });
}
