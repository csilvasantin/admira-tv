// POST /auth/dispositivo — canje de la clave del «dispositivo analizador» Xtore por su cookie propia.
// Lo usa solo el Chrome fijo de AdmiraNeXT04 (perfil protegido): abre GET /auth/dispositivo#k=<clave>. El fragmento
// no viaja al servidor; esta página lo borra de la barra al instante y envía la clave por POST same-origin.
// (Un HTML local con formulario no sirve: Chrome no deja que file:// envíe formularios a https.)
// Respuesta: cookie HttpOnly del dispositivo y salto al analizador.
// Ver functions/_dispositivo-analizador.js para el alcance y cómo revocar.
import { authHeaders } from "../_auth-session.js";
import { createDeviceSession, deviceConfigured, deviceCookie, destroyDeviceSession, verifyDeviceKey } from "../_dispositivo-analizador.js";

export const DESTINO = "/videoanalytics/xtore/?auto=1&dispositivo=1";
const MAX_BODY = 2048;

export async function onRequestPost({ request, env }) {
  if (!deviceConfigured(env)) return Response.json({ ok: false, error: "dispositivo_no_configurado" }, { status: 503, headers: authHeaders() });
  const type = (request.headers.get("content-type") || "").split(";")[0].trim();
  if (type !== "application/x-www-form-urlencoded") return Response.json({ ok: false, error: "tipo" }, { status: 415, headers: authHeaders() });
  const text = await request.text().catch(() => "");
  if (text.length > MAX_BODY) return Response.json({ ok: false, error: "tamano" }, { status: 413, headers: authHeaders() });
  const form = new URLSearchParams(text);
  if (form.get("salir") === "1") {
    await destroyDeviceSession(request, env);
    return new Response(null, { status: 204, headers: authHeaders({ "Set-Cookie": deviceCookie("", 0) }) });
  }
  const viaFetch = request.headers.get("x-dispositivo") === "1";
  if (!(await verifyDeviceKey(env, form.get("clave") || ""))) {
    console.warn(JSON.stringify({ event: "xtore_dispositivo_clave_rechazada" }));
    return Response.json({ ok: false, error: "clave" }, { status: 403, headers: authHeaders() });
  }
  try {
    const token = await createDeviceSession(env);
    if (viaFetch) return Response.json({ ok: true, destino: DESTINO }, { headers: authHeaders({ "Set-Cookie": deviceCookie(token) }) });
    return new Response(null, { status: 303, headers: authHeaders({ Location: DESTINO, "Set-Cookie": deviceCookie(token) }) });
  } catch (_) {
    return Response.json({ ok: false, error: "no_disponible" }, { status: 503, headers: authHeaders() });
  }
}

export const SCRIPT = 'const m=/^#k=([A-Za-z0-9_-]{32,512})$/.exec(location.hash);history.replaceState(null,"","/auth/dispositivo");' +
  'const t=document.getElementById("t");if(!m){t.textContent="Falta la clave del dispositivo analizador.";}else{' +
  'fetch("/auth/dispositivo",{method:"POST",credentials:"same-origin",headers:{"content-type":"application/x-www-form-urlencoded","x-dispositivo":"1"},body:"clave="+m[1]})' +
  '.then(r=>r.json().then(d=>({r,d}))).then(({r,d})=>{if(r.ok&&d.ok&&d.destino)location.replace(d.destino);else t.textContent="Clave del dispositivo rechazada ("+r.status+").";})' +
  '.catch(()=>{t.textContent="Sin conexión. El vigilante del equipo lo reintentará.";});}';

export async function onRequestGet() {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(SCRIPT)));
  let raw = ""; for (const b of digest) raw += String.fromCharCode(b);
  const html = '<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="robots" content="noindex,nofollow">' +
    '<title>Xtore · dispositivo analizador</title></head><body style="margin:0;padding:24px;background:#05080c;color:#7db8ff;font:14px system-ui,sans-serif">' +
    '<p id="t">Entrando como dispositivo analizador Xtore…</p><script>' + SCRIPT + '<\/script></body></html>';
  return new Response(html, { headers: authHeaders({
    "Content-Type": "text/html; charset=utf-8",
    "Content-Security-Policy": "default-src 'none'; script-src 'sha256-" + btoa(raw) + "'; connect-src 'self'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
    "X-Robots-Tag": "noindex, nofollow",
  }) });
}

export function onRequest() {
  return new Response(null, { status: 405, headers: authHeaders({ Allow: "GET, POST" }) });
}
