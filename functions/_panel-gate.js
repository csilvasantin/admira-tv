import { authHeaders, readSession } from "./_auth-session.js";
import { lecturaStillLive } from "./_lectura-guard.js";
import { readDeviceSession } from "./_dispositivo-analizador.js";

// Encargo #8073 (Carlos, 2-dic-2026): «nada público sin login». Los paneles de gestión
// respondían 200 a cualquiera y sólo los tapaba auth-gate.js en el navegador (verja blanda:
// el HTML, los nombres de pantalla y los enlaces internos viajaban igual). Ahora, sin sesión
// first-party (cookie HttpOnly de /auth/callback, o enlace de lectura vivo), el servidor no
// entrega el panel: responde 401 con la verja de acceso, que al entrar vuelve a la misma URL.
// El permiso por proyecto lo sigue decidiendo /auth/session (verja) y cada API.
// Canal, player y snapshots NO pasan por aquí: emisión DOOH siempre libre.
const PANELES = new Set([
  "cms", "cms/calendar", "remotecontrol", "mando", "users", "usuarios", "accesscontrol",
  "playlists", "playlists/pong-callao", "emision", "programacion/sombra",
]);
// Árbol completo (página + .mjs/.css): el analizador Xtore no puede ir sin login.
const PREFIJOS_PANEL = Object.freeze([
  "videoanalytics/xtore",
  "gemelo-vertical",
  // Todas las demos detrás del login (Carlos, 29-12-2026: «hay que proteger todas las demos» · «si todas las demos
  // detrás del login y fuera de sitemaps»): gemelo y recorridos de ADcelerate, simulador del kiosko, gemelo de
  // Callao, demo de marca y proyecto, gemelo Galleon, XpaceOS en admira.tv y AdmiraXperience, con sus ficheros.
  "adcelerate/demo", "adcelerate/simulador", "adcelerate/callao", "demo", "galleon-twin", "xpaceos", "admiraxperience",
]);

/** «/cms/calendar/index.html» → «cms/calendar»; null si no es la página de un panel. */
export function panelDe(pathname) {
  let p = String(pathname || "").toLowerCase();
  try { p = decodeURIComponent(p); } catch (_) {}
  p = p.replace(/\/index\.html$/, "").replace(/\.html$/, "").replace(/\/+$/, "").replace(/^\/+/, "");
  if (PANELES.has(p)) return p;
  for (const pref of PREFIJOS_PANEL) {
    if (p === pref || p.startsWith(pref + "/")) return pref;
  }
  return null;
}

export async function sesionViva(request, env, live = lecturaStillLive) {
  const session = await readSession(request, env).catch(() => null);
  if (!session) return false;
  if (session.lectura) return await live(session).catch(() => false);
  return true;
}

export function verjaPanel() {
  const html = `<!doctype html>
<html lang="es" class="gate-locked" data-auth-server-session>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="robots" content="noindex, nofollow">
<title>admira.tv · acceso</title>
<script src="/auth-gate.js"></script>
<style>html,body{margin:0;min-height:100%;background:#05080c;color:#7db8ff;font:14px/1.4 system-ui,sans-serif}</style>
</head>
<body>
<noscript><p style="padding:24px">Este panel necesita iniciar sesión. Activa JavaScript para entrar con Google.</p></noscript>
<script>
// Si la verja se abre aquí es que ya hay sesión en el servidor: recargar entrega el panel.
new MutationObserver(function () {
  if (!document.documentElement.classList.contains("gate-locked")) location.reload();
}).observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
</script>
</body>
</html>`;
  return new Response(html, {
    status: 401,
    headers: authHeaders({
      "Content-Type": "text/html; charset=utf-8",
      "Content-Security-Policy": "default-src 'self'; script-src 'self' 'unsafe-inline' https://accounts.google.com; style-src 'self' 'unsafe-inline' https://accounts.google.com; frame-src https://accounts.google.com; connect-src 'self' https://accounts.google.com; img-src 'self' data: https:; font-src 'self' data: https:; frame-ancestors 'self'; base-uri 'none'",
      "X-Robots-Tag": "noindex, nofollow",
      // GIS pinta el botón en un iframe de Google que comprueba el origen: no-referrer lo rompería.
      "Referrer-Policy": "strict-origin-when-cross-origin",
    }),
  });
}

/** Response 401 si la petición es a un panel sin sesión; null si debe seguir. */
export async function guardaPanel(request, env, live) {
  if (!["GET", "HEAD"].includes(request.method)) return null;
  const url = new URL(request.url);
  // #8622: solo los gemelos verticales privados del canal. Las pantallas reales no cambian.
  let canalPath = url.pathname.toLowerCase();
  try { canalPath = decodeURIComponent(canalPath); } catch (_) {}
  const isCanal = /^\/canal(?:\.html|\/index\.html)?\/*$/.test(canalPath);
  const twin = isCanal && url.searchParams.getAll("screen").some(
    (v) => /^virtual-admiranext0[15]-vertical$/i.test(v.trim())
  );
  const panel = twin ? "gemelo-vertical" : panelDe(url.pathname);
  if (!panel) return null;
  if (await sesionViva(request, env, live)) return null;
  // El dispositivo analizador Xtore (24/7, sin persona) solo abre el árbol del analizador.
  if (panel === "videoanalytics/xtore" && await readDeviceSession(request, env).catch(() => null)) return null;
  return verjaPanel();
}
