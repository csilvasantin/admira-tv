import { inAnalysisHours } from '../../../videoanalytics/xtore/analysis-hours.mjs';

// Pasos por horas · Puerta Cam (Carlos, 14-12-2026): recuentos agregados por hora de Madrid y clase.
// Público como pasos-hoy: solo devuelve recuentos, sin imágenes ni datos de cámara.
const HOUR = 3600000;
const madrid = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Europe/Madrid', year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', hourCycle: 'h23',
});
const parts = at => Object.fromEntries(madrid.formatToParts(at).map(({ type, value }) => [type, value]));
const madridDay = at => { const p = parts(at); return p.year + '-' + p.month + '-' + p.day; };
const madridHour = at => Number(parts(at).hour);

export const BASE_KINDS = ['person', 'car', 'motorcycle', 'bicycle', 'scooter', 'bus', 'truck'];

export function dayRange(day) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
  const utc = Date.parse(day + 'T00:00:00Z');
  if (!Number.isFinite(utc) || new Date(utc).toISOString().slice(0, 10) !== day) return null;
  const from = [utc - 2 * HOUR, utc - HOUR].find(at => madridDay(at) === day && madridHour(at) === 0);
  const next = new Date(utc + 24 * HOUR).toISOString().slice(0, 10);
  const to = [utc + 22 * HOUR, utc + 23 * HOUR].find(at => madridDay(at) === next && madridHour(at) === 0);
  return Number.isFinite(from) && Number.isFinite(to) ? { from, to } : null;
}

export async function onRequestGet({ request, env }) {
  const db = env.VIDEO_ANALYTICS_DB;
  if (!db) return unavailable();
  const now = Date.now();
  const today = madridDay(now);
  const fecha = new URL(request.url).searchParams.get('fecha') || today;
  const range = dayRange(fecha);
  if (!range) return Response.json({ ok: false, error: 'fecha_invalida' }, { status: 400, headers: { 'Cache-Control': 'no-store' } });
  if (fecha > today) return Response.json({ ok: false, error: 'fecha_futura' }, { status: 400, headers: { 'Cache-Control': 'no-store' } });
  const esHoy = fecha === today;
  const hasta = esHoy ? now : range.to - 1;
  try {
    const { results } = await db.prepare(
      'SELECT CAST(at / 3600000 AS INTEGER) * 3600000 AS at, kind, COUNT(*) AS total FROM xtore_passages WHERE at >= ? AND at <= ? GROUP BY CAST(at / 3600000 AS INTEGER), kind'
    ).bind(range.from, hasta).all();
    // Horas de Madrid: se recorre el día hora UTC a hora UTC; en el cambio de hora de octubre la hora 02 aparece dos veces y se suma.
    const horas = [];
    const byKey = new Map();
    const lastHour = esHoy ? madridHour(now) : 23;
    for (let at = range.from; at < range.to; at += HOUR) {
      const h = madridHour(at);
      if (esHoy && at > now) break;
      const slot = { hora: h, etiqueta: String(h).padStart(2, '0') + ':00', desde: new Date(at).toISOString(), actual: esHoy && h === lastHour && at + HOUR > now, clases: {}, total: 0 };
      horas.push(slot);
      byKey.set(at, slot);
    }
    const kinds = new Set(BASE_KINDS);
    const totales = {};
    for (const row of results || []) {
      const bucket = Math.floor(Number(row.at) / HOUR) * HOUR;
      const slot = byKey.get(bucket);
      if (!slot) continue;
      const kind = String(row.kind);
      const n = Number(row.total) || 0;
      kinds.add(kind);
      slot.clases[kind] = (slot.clases[kind] || 0) + n;
      slot.total += n;
      totales[kind] = (totales[kind] || 0) + n;
    }
    const clases = [...BASE_KINDS.filter(k => kinds.has(k)), ...[...kinds].filter(k => !BASE_KINDS.includes(k)).sort()];
    for (const slot of horas) for (const k of clases) slot.clases[k] ??= 0;
    for (const k of clases) totales[k] ??= 0;
    totales.total = Object.values(totales).reduce((a, b) => a + b, 0);
    const analisis = await analysisStatus(db, now);
    return Response.json({
      ok: true, fecha, esHoy, timezone: 'Europe/Madrid',
      desde: new Date(range.from).toISOString(), hasta: new Date(hasta).toISOString(),
      horaActual: esHoy ? lastHour : null,
      clases, horas, totales, analisis,
      aviso: esHoy && analisis.estado === 'parado' && inAnalysisHours(now) ? 'analisis_parado' : null,
    }, { headers: { 'Cache-Control': 'public, max-age=15' } });
  } catch {
    return unavailable();
  }
}

async function analysisStatus(db, now) {
  const { results } = await db.prepare(
    "SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'xtore_analysis_heartbeat'"
  ).all();
  const unknown = { estado: 'desconocido', ultimoLatido: null, minutosSinLatido: null };
  if (!results.length) return unknown;
  const { results: [heartbeat] } = await db.prepare(
    'SELECT heartbeat_at, state FROM xtore_analysis_heartbeat WHERE rowid = 1'
  ).all();
  if (!heartbeat) return unknown;
  const elapsed = Math.max(0, now - heartbeat.heartbeat_at);
  return {
    estado: elapsed < 180_000 && heartbeat.state === 'analizando' ? 'analizando' : 'parado',
    ultimoLatido: new Date(heartbeat.heartbeat_at).toISOString(),
    minutosSinLatido: Math.floor(elapsed / 60_000),
  };
}

function unavailable() {
  return Response.json({ ok: false }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
}
