// The Galleon is a single device. A newer selection supersedes an older one.
import { accessFor, authHeaders, sessionEmail } from "../_auth-session.js";

const key = "admira-tv:galleon:selection:v1";
const lifetime = 30000;
const reply = (data, status = 200) => Response.json(data, { status, headers: authHeaders() });

async function read(env) {
  if (!env.PROGRAMACION_DB) return env.ACCESS.get(key, "json");
  const row = await env.PROGRAMACION_DB.prepare("SELECT payload FROM galleon_selection WHERE device = 1").first();
  return row && JSON.parse(row.payload);
}

export async function onRequestGet({env}) {
  try {
    const command = await read(env);
    return reply({command:command?.expires > Date.now() ? command : null});
  } catch (error) {
    if (String(error).includes("no such table")) return reply({command:null});
    return reply({error:"unavailable"}, 503);
  }
}

export async function onRequestPost({request, env}) {
  if (request.headers.get("Origin") !== new URL(request.url).origin) return reply({error:"origin"}, 403);
  const email = await sessionEmail(request, env);
  if (!email) return reply({error:"login"}, 401);
  if (!(await accessFor(env,email,"digitalsignage-player",false)).allowed) return reply({error:"access"}, 403);
  const body = await request.json().catch(() => null);
  const wheel = body?.action === 'mute' || body?.action === 'pause';
  const navigation = ["first","last","prev","next"].includes(body?.direction);
  if (wheel && typeof body.active !== 'boolean') return reply({error:"invalid_state"}, 400);
  if (!wheel && !navigation && (!Number.isInteger(body?.key) || body.key < 0 || body.key >= 12 ||
      typeof body.id !== "string" || !/^[a-zA-Z0-9._-]{1,120}$/.test(body.id))) return reply({error:"invalid_selection"}, 400);
  const preview = Number.isInteger(body?.key) && body.key >= 0 && body.key < 12 && typeof body.id === 'string' && /^[a-zA-Z0-9._-]{1,120}$/.test(body.id) ? {key:body.key, id:body.id} : {};
  const command = {nonce:crypto.randomUUID(), ...(wheel ? {action:body.action, active:body.active} : navigation ? {direction:body.direction, ...preview} : {key:body.key, id:body.id}), expires:Date.now()+lifetime};
  const payload = JSON.stringify(command);
  if (env.PROGRAMACION_DB) {
    await env.PROGRAMACION_DB.batch([
      env.PROGRAMACION_DB.prepare("CREATE TABLE IF NOT EXISTS galleon_selection (device INTEGER PRIMARY KEY, payload TEXT NOT NULL)"),
      env.PROGRAMACION_DB.prepare("INSERT OR REPLACE INTO galleon_selection (device,payload) VALUES (1,?)").bind(payload)
    ]);
  } else {
    await env.ACCESS.put(key,payload,{expirationTtl:60});
  }
  return reply({accepted:true, nonce:command.nonce}, 202);
}
