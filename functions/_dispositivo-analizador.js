// «Dispositivo analizador» de Xtore (Carlos, 15-12-2026: «no se puede parar el análisis… tiene que estar 24/7»).
//
// Credencial NO humana, dedicada y revocable para el Chrome fijo del analizador (AdmiraNeXT04):
//   · Secreto de Pages XTORE_ANALIZADOR_KEY (≥32 caracteres). El equipo lo guarda en un fichero local protegido
//     y lo canjea por POST en /auth/dispositivo por una cookie HttpOnly propia (__Host-atv_analizador).
//   · La cookie NO es una sesión de persona: readSession() no la ve, así que ninguna API ni panel la acepta salvo
//     los que llaman explícitamente a readDeviceSession(): el árbol /videoanalytics/xtore (página), el proxy
//     camara-puerta (GET), el latido del análisis y las escrituras de pasos (history GET/POST, proof, evidencias
//     y twin solo POST). Nada de usuarios, playlists, volcado, mando ni lectura de imágenes.
//   · Revocar: borrar o rotar el secreto. El registro guarda una huella del secreto con el que se emitió; si ya no
//     coincide con el secreto vigente, la sesión deja de valer en la siguiente petición.
//   · Caduca a las 24 h; el latido la renueva (deslizante) cuando le quedan menos de 12 h. Sin latido, muere sola.
import { parseCookies } from "./_auth-session.js";

export const DEVICE_COOKIE = "__Host-atv_analizador";
export const DEVICE_ID = "xtore-analizador";
export const DEVICE_TTL_SECONDS = 24 * 60 * 60;
const RENEW_BELOW_MS = 12 * 60 * 60 * 1000;
const enc = new TextEncoder();
const deviceKey = (token) => "admira-tv:auth:dispositivo:" + token;

function randomToken(bytes = 32) {
  const value = new Uint8Array(bytes);
  crypto.getRandomValues(value);
  let raw = "";
  for (const byte of value) raw += String.fromCharCode(byte);
  return btoa(raw).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
async function sha256(text) {
  return new Uint8Array(await crypto.subtle.digest("SHA-256", enc.encode(text)));
}
const hex = (bytes) => Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");

export function deviceConfigured(env) {
  return typeof env?.XTORE_ANALIZADOR_KEY === "string" && env.XTORE_ANALIZADOR_KEY.length >= 32;
}
async function fingerprint(env) {
  return hex(await sha256("admira-tv/analizador/huella/v1|" + env.XTORE_ANALIZADOR_KEY)).slice(0, 32);
}

/** Comparación en tiempo constante (sobre los resúmenes, así la longitud no se filtra). */
export async function verifyDeviceKey(env, presented) {
  if (!deviceConfigured(env) || typeof presented !== "string" || presented.length < 32 || presented.length > 512) return false;
  const [a, b] = await Promise.all([sha256("k|" + presented), sha256("k|" + env.XTORE_ANALIZADOR_KEY)]);
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

export function deviceCookie(token, maxAge = DEVICE_TTL_SECONDS) {
  return DEVICE_COOKIE + "=" + token + "; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=" + maxAge;
}

export async function createDeviceSession(env, now = Date.now()) {
  if (!env.ACCESS || !deviceConfigured(env)) throw new Error("dispositivo_no_configurado");
  const token = randomToken(32);
  const record = { dispositivo: DEVICE_ID, huella: await fingerprint(env), createdAt: now, expiresAt: now + DEVICE_TTL_SECONDS * 1000 };
  await env.ACCESS.put(deviceKey(token), JSON.stringify(record), { expirationTtl: DEVICE_TTL_SECONDS });
  return token;
}

/** Sesión del dispositivo analizador o null. Con renew:true alarga la vida si le queda menos de 12 h. */
export async function readDeviceSession(request, env, { now = Date.now(), renew = false } = {}) {
  if (!env?.ACCESS || !deviceConfigured(env)) return null;
  const token = parseCookies(request.headers.get("Cookie"))[DEVICE_COOKIE] || "";
  if (!token || !/^[A-Za-z0-9_-]{32,64}$/.test(token)) return null;
  try {
    const record = JSON.parse(await env.ACCESS.get(deviceKey(token)) || "null");
    if (!record || record.dispositivo !== DEVICE_ID || Number(record.expiresAt) <= now) return null;
    if (record.huella !== await fingerprint(env)) return null;
    if (renew && Number(record.expiresAt) - now < RENEW_BELOW_MS) {
      const next = { ...record, expiresAt: now + DEVICE_TTL_SECONDS * 1000 };
      await env.ACCESS.put(deviceKey(token), JSON.stringify(next), { expirationTtl: DEVICE_TTL_SECONDS });
      return { ...next, token, renewed: true };
    }
    return { ...record, token };
  } catch (_) { return null; }
}

export async function destroyDeviceSession(request, env) {
  const token = parseCookies(request.headers.get("Cookie"))[DEVICE_COOKIE] || "";
  if (token && env.ACCESS) await env.ACCESS.delete(deviceKey(token));
}
