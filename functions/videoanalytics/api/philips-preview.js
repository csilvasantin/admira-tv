// Read-only availability check for the single display used in the Xtore demo.
export async function onRequestGet() {
  const headers = { 'Cache-Control': 'no-store' };
  try {
    const response = await fetch('https://api.admira.store/signage/now?screen=p7-mupi', {
      signal: AbortSignal.timeout(3000),
    });
    if (!response.ok) return Response.json({ playing: false }, { status: 502, headers });
    const state = await response.json();
    const playing = Boolean(state.item && !state.standby && Number.isFinite(state.lastSeen)
      && Date.now() - state.lastSeen <= 20000);
    return Response.json({ playing }, { headers });
  } catch {
    return Response.json({ playing: false }, { status: 502, headers });
  }
}
