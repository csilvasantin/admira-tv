// POST /auth/dispositivo — canje de la clave del «dispositivo analizador» Xtore por su cookie propia.
// Lo usa solo el Chrome fijo de AdmiraNeXT04: abre un HTML local protegido que envía la clave por POST (nunca en
// la URL, ni en el historial, ni en el repo). Respuesta: 303 al analizador con la cookie HttpOnly del dispositivo.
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
  if (!(await verifyDeviceKey(env, form.get("clave") || ""))) {
    console.warn(JSON.stringify({ event: "xtore_dispositivo_clave_rechazada" }));
    return Response.json({ ok: false, error: "clave" }, { status: 403, headers: authHeaders() });
  }
  try {
    const token = await createDeviceSession(env);
    return new Response(null, { status: 303, headers: authHeaders({ Location: DESTINO, "Set-Cookie": deviceCookie(token) }) });
  } catch (_) {
    return Response.json({ ok: false, error: "no_disponible" }, { status: 503, headers: authHeaders() });
  }
}

export function onRequest() {
  return new Response(null, { status: 405, headers: authHeaders({ Allow: "POST" }) });
}
