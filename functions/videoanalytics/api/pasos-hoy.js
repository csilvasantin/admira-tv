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
    return Response.json({
      ok: true, desde: new Date(desde).toISOString(), ts: new Date(now).toISOString(),
      persona, coche, moto, bici,
    }, { headers: { 'Cache-Control': 'public, max-age=5' } });
  } catch {
    return unavailable();
  }
}

function unavailable() {
  return Response.json({ ok: false }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
}
