// Read-only availability check for the Philips07 used in the Xtore demo.
// p7-mupi y terminator-philips son la misma pantalla: basta con que una emita.
import { authHeaders } from "../../_auth-session.js";
import { sesionViva } from "../../_panel-gate.js";
import { PHILIPS07_ALIASES } from "../../_screen-aliases.js";

function isPlaying(state, now = Date.now()) {
  return Boolean(state && state.item && !state.standby && Number.isFinite(state.lastSeen)
    && now - state.lastSeen <= 20000);
}

export async function onRequestGet({ request, env, fetchImpl = fetch, now = Date.now() }) {
  const headers = authHeaders({ "Cache-Control": "no-store" });
  if (!(await sesionViva(request, env))) {
    return Response.json({ ok: false, error: "unauthorized", playing: false }, { status: 401, headers });
  }
  try {
    const checks = await Promise.all(PHILIPS07_ALIASES.map(async (screen) => {
      const response = await fetchImpl("https://api.admira.store/signage/now?screen=" + encodeURIComponent(screen), {
        signal: AbortSignal.timeout(3000),
      });
      if (!response.ok) return false;
      return isPlaying(await response.json(), now);
    }));
    return Response.json({ playing: checks.some(Boolean) }, { headers });
  } catch {
    return Response.json({ playing: false }, { status: 502, headers });
  }
}
