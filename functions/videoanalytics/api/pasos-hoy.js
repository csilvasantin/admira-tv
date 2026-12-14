import { inAnalysisHours } from '../../../videoanalytics/xtore/analysis-hours.mjs';

const madridDate = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Europe/Madrid', year: 'numeric', month: 'numeric', day: 'numeric',
  hour: 'numeric', hourCycle: 'h23',
});

function madridMidnight(now) {
  const { year, month, day } = Object.fromEntries(
    madridDate.formatToParts(now).map(({ type, value }) => [type, value])
  );
  const utcMidnight = Date.UTC(year, month - 1, day);
  // En Madrid el cambio de hora ocurre después de las 00:00 UTC.
  const offset = madridDate.formatToParts(utcMidnight).find(({ type }) => type === 'hour').value;
  return utcMidnight - Number(offset) * 3600000;
}

// Público a propósito para el player sin sesión: solo devuelve recuentos agregados.
export async function onRequestGet({ env }) {
  const db = env.VIDEO_ANALYTICS_DB;
  if (!db) return unavailable();
  const now = Date.now();
  const desde = madridMidnight(now);
  try {
    const { results } = await db.prepare(`
      SELECT
        COUNT(CASE WHEN kind = 'person' THEN 1 END) AS persona,
        COUNT(CASE WHEN kind = 'car' THEN 1 END) AS coche,
        COUNT(CASE WHEN kind = 'motorcycle' THEN 1 END) AS moto,
        COUNT(CASE WHEN kind = 'bicycle' THEN 1 END) AS bici
      FROM xtore_passages
      WHERE at >= ? AND at <= ?
    `).bind(desde, now).all();
    const { persona, coche, moto, bici } = results[0];
    const { results: [last] } = await db.prepare('SELECT MAX(at) AS latest FROM xtore_passages').all();
    const { latest } = last;
    const analisis = await analysisStatus(db, now);
    return Response.json({
      ok: true, desde: new Date(desde).toISOString(), ts: new Date(now).toISOString(),
      persona, coche, moto, bici,
      ultimoPaso: latest == null ? null : new Date(latest).toISOString(),
      analisis, aviso: analisis.estado === 'parado' && inAnalysisHours(now) ? 'analisis_parado' : null,
    }, { headers: { 'Cache-Control': 'public, max-age=5' } });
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
