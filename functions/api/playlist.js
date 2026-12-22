import { accessFor, authHeaders, sessionEmail } from "../_auth-session.js";
import { lecturaBlocksWrite } from "../_lectura-guard.js";
import { assetTypeOf } from "./_asset-type.js";
import { LIVE_KEY, TAGS_PREFIX, STOCK_INDEX, MAX_LIVE, MAX_CIRCUITS, addressedContent, addressKeys, destinationSelectors, serviceBindings, applyCircuits, cleanCircuit, cleanIdIot, buildXpaceIndex, cleanIdentity, xpaceEntry, cleanLive, completeFacts, deduceScreenTags, liveRev, orientationOf, resolveContent, resolveForScreen, targetMatches, BUILTIN_LIVE } from "./_playlist-live.js";
import { sombraTrasRespuesta } from "./_programacion/gancho-sombra.js";
// Doble escritura (E7 del modelo único): tras guardar en el KV, lo mismo va a la D1 en waitUntil, detrás de la bandera
// meta.banderas.espejo. No cambia la respuesta ni su latencia; ver _programacion/espejo.js.
import { espejar } from "./_programacion/espejo.js";
import {bindingForScreen,boundDraft,scopedScreenCandidate} from './_programacion/xpace-binding.js';
import { cleanOverlay } from './_overlay.js';
import {leerPlaylist} from './_programacion/almacen.js';
import {replaceBoundDraft,verifyPlaylistGrant} from './_programacion/xpace-playlist.js';
import {deviceRoutingIndex} from './_device-routing.js';
import { canonicalScreen } from '../_screen-aliases.js';
import { stockVariants } from './_playlist-live.js';

// Exportado para el importador del legado (E5, _programacion/importar.js): lee las mismas claves, sin escribirlas.
export const DRAFT_PREFIX = "admira-tv:playlist:default:v1:";
const PREFIX = DRAFT_PREFIX;

// Escritura server-to-server desde el Stock de Pixeria (Yokup #3183, NeoMBA16, 12-sep-2026):
// pixeria.com/stock.html «Asignar al circuito…» escribe la playlist por defecto de cada
// pantalla de un circuito con las piezas de un catálogo. La sesión del portal (cookie
// __Host-atv_session, SameSite=Lax) no viaja entre orígenes, así que desde pixeria.com se
// autentica con la MISMA clave que ya usa el Stock para borrar (NOTIFY_KEY de
// api.admira.store), instalada aquí como secreto STOCK_NOTIFY_KEY. Va en el body {secret}
// o en X-Notify-Key; nunca en la URL. Solo estos orígenes reciben CORS (sin credenciales).
const STOCK_ORIGINS = new Set(["https://www.pixeria.com", "https://pixeria.com", "https://pixeria.pages.dev"]);
const isStockOrigin = origin => STOCK_ORIGINS.has(origin) || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin || "");
// Lectura desde admira.store (13-nov-2026): el gemelo del Hotel Creel pinta en su propia textura 3D la playlist de
// la pantalla LED (hotel-creel), así la pared ocluye bien al hotel (un iframe quedaría por encima de todo). Solo GET,
// sin credenciales: escribir sigue exigiendo sesión del portal o la clave del Stock.
const READ_ORIGINS = /^(https:\/\/(www\.)?admira\.store|http:\/\/(localhost|127\.0\.0\.1)(:\d+)?)$/; // + copia local del gemelo
function corsFor(request) {
  const origin = request.headers.get("Origin") || "";
  if (READ_ORIGINS.test(origin)) return { "Access-Control-Allow-Origin": origin, "Vary": "Origin", "Access-Control-Allow-Methods": "GET, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type", "Access-Control-Max-Age": "600" };
  if (!isStockOrigin(origin)) return {};
  return { "Access-Control-Allow-Origin": origin, "Vary": "Origin", "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, X-Notify-Key", "Access-Control-Max-Age": "600" };
}
function sameSecret(left, right) {
  const a = String(left || ""), b = String(right || "");
  if (!a || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
export function stockActor(request, env, body) {
  if (!env.STOCK_NOTIFY_KEY) return null;
  const secret = request.headers.get("X-Notify-Key") || (body && body.secret) || "";
  if (!sameSecret(secret, env.STOCK_NOTIFY_KEY)) return null;
  const source = String((body && body.source) || "").replace(/[^a-z0-9._:#\- ]/gi, "").trim().slice(0, 80);
  return "pixeria-stock" + (source ? " · " + source : "");
}

function json(value, status = 200, cors = {}) {
  return Response.json(value, { status, headers: authHeaders(cors) });
}

export async function onRequestOptions({ request }) {
  const cors = corsFor(request);
  if (!cors["Access-Control-Allow-Origin"]) return new Response(null, { status: 204, headers: authHeaders() });
  return new Response(null, { status: 204, headers: authHeaders(cors) });
}

const cleanScreen = value => {
  const screen = String(value || "").trim().toLowerCase();
  return /^[a-z0-9][a-z0-9-]{1,79}$/.test(screen) ? screen : "";
};
// p7-mupi y terminator-philips comparten playlist (misma Philips07).
const playlistScreen = value => {
  const screen = cleanScreen(value);
  return screen ? canonicalScreen(screen) : "";
};

async function actorWithAccess(request, env) {
  const actor = await sessionEmail(request, env);
  if (!actor) return null;
  const access = await accessFor(env, actor, "digitalsignage-player", false);
  return access.allowed ? actor : null;
}

function cleanItem(raw, index) {
  if (!raw || typeof raw !== "object") return null;
  const asset = String(raw.asset || raw.url || raw.src || "").trim().slice(0, 1000);
  if (!/^https:\/\//i.test(asset)) return null;
  const assetType = assetTypeOf(raw.assetType || raw.type);
  const id = String(raw.id || raw.stockId || `item-${index + 1}`).trim().slice(0, 160);
  const tags = Array.isArray(raw.tags) ? raw.tags.map(tag => String(tag || "").trim().slice(0, 80)).filter(Boolean).slice(0, 32) : [];
  return { id, stockId: String(raw.stockId || "").trim().slice(0, 160), title: String(raw.title || `Contenido ${index + 1}`).trim().slice(0, 240),
    sub: String(raw.sub || "").trim().slice(0, 300), lane: raw.lane === "municipal" ? "municipal" : "publicidad",
    seconds: Math.max(2, Math.min(600, Number(raw.seconds) || Number(raw.duration) || 10)), asset, assetType, tags,
    // Elemento URL (20-nov-2026): `auth` dice cómo entra el player si la web tiene bloqueo. "admiranext" = pase de
    // kiosco (/api/kiosko/pase); "none" = nunca. Sin campo: automático para las rutas de kiosco de admiranext.com.
    ...(["admiranext", "none"].includes(String(raw.auth || "").toLowerCase()) ? { auth: String(raw.auth).toLowerCase() } : {}),
    ...(["url", "web", "webpage"].includes(String(raw.type || raw.assetType || "").toLowerCase()) ? { kind: "url" } : {}),
    ...(cleanOverlay(raw.overlay) ? { overlay: cleanOverlay(raw.overlay) } : {}) };
}

async function readDraft(env, screen,legacyOnly=false) {
  const binding=legacyOnly||!scopedScreenCandidate(screen)?null:await bindingForScreen(env.PROGRAMACION_DB,screen);
  if(binding){if(binding.state!=='active')throw Error('playlist_initializing');const playlist=await leerPlaylist(env.PROGRAMACION_DB,binding.playlist_id);if(!playlist)throw Error('bound_playlist_missing');return {...boundDraft(binding,playlist),autoMode:binding.auto_mode};}
  try {
    const raw = env.ACCESS && await env.ACCESS.get(PREFIX + screen);
    const draft = raw && JSON.parse(raw);
    if (draft && Array.isArray(draft.items)) return draft;
  } catch (_) {}
  return { screen, playlist: "default", name: "Por defecto", items: [], rev: 0, updatedAt: 0 };
}

// ── Playlists vivas por metatags (ver _playlist-live.js) ─────────────────────────────────────────
async function readLive(env) {
  try {
    const doc = JSON.parse((env.ACCESS && await env.ACCESS.get(LIVE_KEY)) || "null");
    if (doc && Array.isArray(doc.playlists)) { if (!Array.isArray(doc.circuits)) doc.circuits = []; return doc; }
  } catch (_) {}
  return { rev: 0, updatedAt: 0, playlists: [], circuits: [] };
}
// Memoria corta por instancia: cada player pregunta cada 30 s y todos necesitan lo mismo (el índice del Stock, el
// índice de pantallas, el registro de identidad). Sin ella, 180 pantallas son un millón de lecturas de KV al día.
const memo = new Map();
async function remember(key, ms, load) {
  const hit = memo.get(key), now = Date.now();
  if (hit && now - hit.at < ms) return hit.value;
  const value = await load();
  memo.set(key, { at: now, value });
  return value;
}
export function forgetMemo(key) { if (key) memo.delete(key); else memo.clear(); }
const fetchJson = (url, ttl) => fetch(url, { cf: { cacheTtl: ttl, cacheEverything: true }, signal: AbortSignal.timeout(3500) }).then(r => r.ok ? r.json() : null).catch(() => null);
// Las consultas de identidad (parrilla, fichas del catálogo) se recuerdan hasta 5 min; un fallo no se recuerda.
const quick = async (url, ttl) => { const hit = memo.get("q:" + url); if (hit && Date.now() - hit.at < Math.min(ttl, 300) * 1000) return hit.value; const value = await fetchJson(url, ttl); if (value != null) memo.set("q:" + url, { at: Date.now(), value }); return value; };
// Un idIoT declarado por el player se comprueba contra el catálogo: sólo cuenta si existe.
const iotFicha = id => id ? quick("https://api.admira.store/locations/iot/" + encodeURIComponent(id), 600).then(d => (d && d.idIoT && d.location ? d : null)) : Promise.resolve(null);
const xpaceFicha = id => id ? quick("https://api.admira.store/locations/" + encodeURIComponent(id), 600).then(d => (d && d.id ? d : d && d.location && d.location.id ? d.location : null)) : Promise.resolve(null);
// loadStock, hintFacts y enrichFacts se exportan (E3 del modelo único, docs/playlists-modelo-unico.md) para que
// /api/programacion los reutilice tal cual: mismo comportamiento y la misma memoria por instancia.
export async function loadStock() {
  return remember("stock", 45_000, async () => {
    const d = await fetchJson(STOCK_INDEX, 60);
    return Array.isArray(d) ? d : (d && (d.items || d.assets)) || [];
  });
}
// Lo que la pantalla dice de sí misma al pedir su playlist (circuito, tamaño, idioma) y, sólo si hay
// playlists vivas que resolver, lo que la parrilla sabe de ella (circuito y proyecto).
export function hintFacts(screen, q) {
  const circuit = cleanScreen(q.get("circuit")), w = Number(q.get("w")) || 0, h = Number(q.get("h")) || 0;
  // Identificadores únicos que el propio player puede declarar en su URL: ?project= y ?xpace= (o ?loc=).
  return { screen, circuit: circuit && circuit !== screen ? circuit : "", project: cleanScreen(q.get("project")), xpace: cleanScreen(q.get("xpace") || q.get("xpacio") || q.get("loc")), iotDeclared: cleanIdIot(q.get("iot") || q.get("idiot")),
    w, h, orientation: orientationOf(w, h, q.get("o") || q.get("orient")), lang: String(q.get("lang") || "").slice(0, 2) };
}
// ¿Pregunta el player? canal.html manda siempre &w=…&h=… (y &lang= si lo sabe); otro player puede decir player=1.
// La parrilla, Pixeria y el Adaptador piden sólo ?screen=: leen, pero no hablan por la pantalla.
export const fromPlayer = q => ["w", "h", "lang"].some(k => q.has(k)) || q.get("player") === "1";
// Índice pantalla → Xpacio, compacto y guardado 30 min. El catálogo de Xpacios pesa 9 MB: NUNCA se espera a él
// en la consulta de un player ni del editor; se sirve lo guardado y se rehace por detrás, como mucho un intento
// cada 10 min por instancia. Mientras no exista, la identidad la pone el registro que sube la parrilla.
const XPACE_INDEX_KEY = "admira-tv:screen:xpacio:v1";
let xpaceTryAt = 0;
async function xpaceIndex(env, waitUntil) {
  let cached = await remember("xpace-index", 60_000, async () => { try { return JSON.parse((env.ACCESS && await env.ACCESS.get(XPACE_INDEX_KEY)) || "null"); } catch (_) { return null; } });
  const fresh = cached && Date.now() - (Number(cached.builtAt) || 0) < 30 * 60_000;
  if (!fresh && env.ACCESS && Date.now() - xpaceTryAt > 10 * 60_000) {
    xpaceTryAt = Date.now();
    const rebuild = (async () => {
      const d = await fetch("https://api.admira.store/locations", { cf: { cacheTtl: 600, cacheEverything: true }, signal: AbortSignal.timeout(12000) }).then(r => r.ok ? r.json() : null).catch(() => null);
      const list = d && (d.locations || d);
      if (!Array.isArray(list)) return null;
      const doc = { builtAt: Date.now(), map: buildXpaceIndex(list) };
      try { await env.ACCESS.put(XPACE_INDEX_KEY, JSON.stringify(doc)); } catch (_) {}
      memo.set("xpace-index", { at: Date.now(), value: doc });
      return doc;
    })();
    if (typeof waitUntil === "function") { try { waitUntil(rebuild); } catch (_) {} }
    else cached = (await rebuild) || cached; // sin waitUntil (pruebas) sí se espera
  }
  return (cached && cached.map) || {};
}
// Registro de identidad: la jerarquía Proyecto → Xpacio → Dispositivo que ve el operador en la parrilla, subida
// por el propio editor. Es lo que da a cada pantalla sus identificadores únicos sin que nadie los escriba.
const IDENTITY_KEY = "admira-tv:screen:identity:v1";
async function readIdentity(env) {
  return remember("identity", 60_000, async () => {
    try { const d = JSON.parse((env.ACCESS && await env.ACCESS.get(IDENTITY_KEY)) || "null"); if (d && d.map && typeof d.map === "object") return d; } catch (_) {}
    return { updatedAt: 0, map: {} };
  });
}
export async function enrichFacts(facts, env, waitUntil) {
  let gridCircuit = "";
  if (!facts.circuit) {
    const cfg = await quick("https://api.admira.store/grid/config?screen=" + encodeURIComponent(facts.screen), 300);
    gridCircuit = cleanScreen(cfg && cfg.config && cfg.config.circuit);
  }
  // Una pantalla que sólo declara su Xpacio (?loc=alsea-sbux-021) recibe de la ficha de ese Xpacio su circuito
  // y su proyecto (la marca): no hace falta escribirle los tres identificadores.
  const iotRecord = await iotFicha(facts.iotDeclared);
  const [pr, index, identity] = await Promise.all([quick("https://api.admira.store/grid/projects", 600), xpaceIndex(env, waitUntil), readIdentity(env)]);
  const xpaceId = facts.xpace || (iotRecord && String(iotRecord.location.id)) || (identity.map[facts.screen] && identity.map[facts.screen].x) || (index[facts.screen] && index[facts.screen].x) || "";
  const xpaceRecord = await xpaceFicha(xpaceId);
  const full = completeFacts(facts, { xpaceIndex: index, projects: (pr && pr.projects) || [], gridCircuit, registry: identity.map, xpaceRecord, iotRecord });
  const directory = await remember("device-routing", 60_000, async () => deviceRoutingIndex(await fetchJson("https://api.admira.store/locations/devices?routing=1", 60)));
  const device = directory.profiles.get(facts.screen);
  full.knownRoutingTags = directory.known;
  // Un perfil que contradice el Xpacio declarado no puede dar pertenencias a esa pantalla.
  if (device && (!full.xpace || !device.location.id || full.xpace === String(device.location.id))) {
    for (const field of ["manufacturer", "family", "model", "routingTags"]) full[field] = device[field];
  }
  if (xpaceRecord && full.xpace === String(xpaceRecord.id)) full.xpaceName = xpaceEntry(xpaceRecord).n;
  full.destinationIds = [...new Set([...Object.keys(identity.map), ...Object.keys(index)])];
  return Object.assign(facts, full);
}
// Censo para el editor: TODAS las pantallas de la parrilla con su identidad, aunque su player aún no haya pedido
// nada, fundidas con las que sí se han visto (que además traen orientación e idioma).
async function fleetIdentities(env, seen, waitUntil, circuits = [], withFacts = false) {
  const lento = url => fetch(url, { cf: { cacheTtl: 300, cacheEverything: true }, signal: AbortSignal.timeout(9000) }).then(r => r.ok ? r.json() : null).catch(() => null);
  const [gs, pr, index, identity] = await Promise.all([lento("https://api.admira.store/grid/screens"), lento("https://api.admira.store/grid/projects"), xpaceIndex(env, waitUntil), readIdentity(env)]);
  const projects = (pr && pr.projects) || [], out = new Map(), registry = identity.map;
  const alta = (screen, circuit, name) => {
    if (!screen || out.has(screen)) return;
    const facts = completeFacts({ screen, circuit }, { xpaceIndex: index, projects, registry });
    out.set(screen, { screen, name: String((registry[screen] && registry[screen].n) || name || screen).slice(0, 80), tags: deduceScreenTags(facts), seenAt: 0, ...(withFacts ? {facts} : {}) });
  };
  for (const s of (gs && (gs.screens || gs)) || []) alta(cleanScreen(s && s.screen), cleanScreen(s && s.circuit), s && s.name);
  for (const [screen, e] of Object.entries(index)) alta(screen, cleanScreen(e.c), "");       // equipos dados de alta en un Xpacio
  for (const screen of Object.keys(registry)) alta(screen, "", "");                           // pantallas que sólo conoce la parrilla
  const xpaces = {}, val = (tags, k) => { const t = (tags || []).find(x => String(x).startsWith(k + ":")); return t ? t.slice(k.length + 1) : ""; };
  for (const s of seen) {
    const prev = out.get(s.screen);
    // Lo que el player declaró (circuito, Xpacio) se completa igual que lo de la parrilla: proyecto incluido.
    const extra = prev ? [] : deduceScreenTags(completeFacts({ screen: s.screen, circuit: val(s.tags, "circuito"), xpace: val(s.tags, "xpacio"), project: val(s.tags, "proyecto") }, { xpaceIndex: index, projects, registry })).filter(t => !/^(orientacion|idioma):/.test(t));
    const facts = withFacts ? ((prev && prev.facts) || completeFacts({screen:s.screen,circuit:val(s.tags,"circuito"),xpace:val(s.tags,"xpacio"),project:val(s.tags,"proyecto")},{xpaceIndex:index,projects,registry})) : null;
    out.set(s.screen, { screen: s.screen, name: (prev && prev.name) || s.screen, tags: [...new Set([...(prev ? prev.tags : []), ...extra, ...s.tags])].sort(), seenAt: s.seenAt, ...(facts ? {facts} : {}) });
    const x = val(s.tags, "xpacio"); if (x && s.xn) xpaces[x] = s.xn;
  }
  for (const e of Object.values(index)) xpaces[e.x] = e.n;
  for (const e of Object.values(registry)) if (e.x && e.xn) xpaces[e.x] = e.xn;
  // Los circuitos definidos se aplican AQUÍ, sobre las etiquetas propias: al borrar o cambiar uno, el censo lo refleja al momento.
  for (const e of out.values()) e.tags = applyCircuits(e.tags, circuits);
  return { screens: [...out.values()].sort((a, b) => a.screen.localeCompare(b.screen)), projects: projects.map(p => ({ id: String(p.id), name: String(p.name || p.id) })), xpaces };
}
// La portada pública solo admite vídeos etiquetados expresamente en Stock.
// La parrilla conserva las duraciones de las piezas ya programadas, nunca
// autoriza por sí sola el contenido ni aporta URLs a la emisión pública.
// El protector de la tapa tiene latido propio. Lee únicamente lo dirigido al Duo en Stock.
const DUO_SAVER = "virtual-win95-iphone-duo";
const HOME_SCREEN = "virtual-portada-admira-tv";
const HOME_TAG = "admira.tv";
const FOLD8_SCREEN = "samsung-galaxy-fold-8-mupi";
function taggedPlaylist(stock, saved, screen, tag, type) {
  const name = "#" + tag;
  const tagged = stock.filter(p => /^https:\/\/stock\.admira\.store\/stock\//i.test(p?.url) && Array.isArray(p?.tags) &&
    p.tags.some(t => String(t).trim().replace(/^#/, "").toLowerCase() === tag));
  const items = resolveContent({ type, all: [tag], any: [], none: [],
    limit: 200, matchOrientation: false, seconds: 10 }, tagged, {}, Date.now(), name);
  const durations = new Map(saved.items.map(i => [i.stockId, i.seconds]));
  for (const item of items) item.seconds = durations.get(item.stockId) || item.seconds;
  return { screen, playlist: "default", name, items, rev: saved.rev,
    synthetic: true, tagOnly: true, managedEmpty: !items.length, liveRev: liveRev(items),
    origin: { live: [{ id: screen, name }] } };
}

function homePlaylist(stock, saved) {
  return taggedPlaylist(stock, saved, HOME_SCREEN, HOME_TAG, "video");
}

// El Fold8 gira y se pliega. Una etiqueta explícita conserva la pieza en ambas orientaciones.
// La programación manual manda. Sin piezas etiquetadas se mantiene el reparto anterior.
function fold8Playlist(screen, stock, saved) {
  if (screen !== FOLD8_SCREEN || saved.managed || saved.items.length) return null;
  const list = taggedPlaylist(stock, saved, screen, "fold8", "visual");
  return list.items.length ? list : null;
}

// Lectura de integración del Stock: identidad compacta, listas guardadas y piezas
// efectivas. Reutiliza el mismo resolver que emite el player, sin registrar lecturas.
export async function stockPlaylistSnapshot(env, waitUntil) {
  const live = await readLive(env), seen = await knownScreens(env);
  const fleet = await fleetIdentities(env, seen, waitUntil, live.circuits, true), stock = await loadStock();
  if (!fleet.screens.some(s => s.screen === HOME_SCREEN)) {
    const facts = {screen: HOME_SCREEN, circuit: "portada-admira-tv", project: "admiranext"};
    fleet.screens.push({screen: HOME_SCREEN, name: "Portada de Admira.tv", facts, tags: deduceScreenTags(facts)});
  }
  const sites = [...new Set(fleet.screens.map(s=>s.facts.xpace).filter(Boolean))];
  const records = new Map(await Promise.all(sites.slice(0,40).map(async id=>[id,await xpaceFicha(id)])));
  const playlists = [];
  for (let i=0;i<fleet.screens.length;i+=20) await Promise.all(fleet.screens.slice(i,i+20).map(async s=>{
    if (s.screen === HOME_SCREEN) {
      playlists.push(homePlaylist(stock, await readDraft(env, HOME_SCREEN)));
      return;
    }
    const f = s.facts, record = records.get(f.xpace);
    if (record) { const full=completeFacts(f,{xpaceRecord:record,xpaceIndex:{[s.screen]:{x:f.xpace,i:f.iot}},projects:[]});Object.assign(f,full);f.devices=Array.isArray(record.iot)?record.iot:[];f.xpaceAddress=String(record.addr||"");f.xpaceName=String(record.name||""); }
    f.destinationIds=fleet.screens.map(x=>x.screen);
    f.orientation=(s.tags.find(t=>t.startsWith("orientacion:"))||"").slice(12);
    f.lang=(s.tags.find(t=>t.startsWith("idioma:"))||"").slice(7);
    const propias=deduceScreenTags(f), draft=await readDraft(env,s.screen);
    const tagged = fold8Playlist(s.screen, stock, draft);
    if (tagged) {
      playlists.push({...tagged, manual:[]});
      return;
    }
    const excluded=new Set(draft.excludedStockIds||[]);
    const auto=draft.managed&&(draft.managedEmpty||draft.autoMode!=='screen')?[]:addressedContent(stock,f,Date.now(),60,serviceBindings(live.circuits,propias)).filter(item=>!excluded.has(String(item.stockId)));
    const viva=resolveForScreen(live.playlists.filter(p=>p.enabled!==false),applyCircuits(propias,live.circuits),stock,f);
    const base=draft.managed?draft.items:draft.items.length?draft.items:viva.items, ids=new Set(base.map(x=>String(x.stockId)));
    const effective=[...base,...auto.filter(x=>!ids.has(String(x.stockId)))];
    playlists.push({screen:s.screen,name:draft.managed||draft.items.length?draft.name:(viva.hits.map(x=>x.name).join(" + ")||(auto.length?"Dirigido por hashtag":"Por defecto")),rev:draft.rev||0,
      manual:draft.items,items:effective.slice(0,200),managedEmpty:!!draft.managedEmpty,synthetic:!draft.managed&&!draft.items.length&&(viva.items.length>0||auto.length>0)});
  }));
  return {...fleet,circuits:live.circuits,playlists,partial:sites.length>40};
}
// Registro de etiquetas deducidas, para que el editor enseñe a qué pantallas llega una regla. Las etiquetas
// van en los metadatos de la clave: se listan sin leer pantalla a pantalla. Sólo se escribe si cambian o caducan.
async function rememberTags(env, screen, tags, facts) {
  if (!env.ACCESS || typeof env.ACCESS.getWithMetadata !== "function") return;
  try {
    const prev = await env.ACCESS.getWithMetadata(TAGS_PREFIX + screen);
    const meta = prev && prev.metadata, same = meta && Array.isArray(meta.tags) && meta.tags.join("|") === tags.join("|");
    if (same && Date.now() - (Number(meta.seenAt) || 0) < 6 * 3600_000) return;
    await env.ACCESS.put(TAGS_PREFIX + screen, "1", { metadata: { tags, seenAt: Date.now(), w: facts.w || 0, h: facts.h || 0, xn: String(facts.xpaceName || "").slice(0, 80) }, expirationTtl: 45 * 86400 });
  } catch (_) {}
}
async function knownScreens(env) {
  if (!env.ACCESS || typeof env.ACCESS.list !== "function") return [];
  const out = [];
  let cursor;
  for (let i = 0; i < 5; i += 1) {
    const page = await env.ACCESS.list({ prefix: TAGS_PREFIX, cursor, limit: 1000 });
    for (const k of page.keys || []) out.push({ screen: k.name.slice(TAGS_PREFIX.length), tags: (k.metadata && k.metadata.tags) || [], seenAt: (k.metadata && k.metadata.seenAt) || 0, xn: (k.metadata && k.metadata.xn) || "" });
    if (page.list_complete || !page.cursor) break;
    cursor = page.cursor;
  }
  return out.sort((a, b) => a.screen.localeCompare(b.screen));
}
// Vista de administración: reglas guardadas, pantallas conocidas con sus etiquetas y, con ?preview=, a qué
// llegaría una regla sin guardarla. Sólo con sesión del portal.
async function adminGet(request, env, q, cors, waitUntil) {
  const actor = await actorWithAccess(request, env);
  if (!actor) return json({ ok: false, error: "unauthorized" }, 401, cors);
  const [live, seen] = await Promise.all([readLive(env), knownScreens(env)]);
  const fleet = await fleetIdentities(env, seen, waitUntil, live.circuits), screens = fleet.screens;
  if (q.get("preview") !== "1") return json({ ok: true, live, circuits: live.circuits, screens, projects: fleet.projects, xpaces: fleet.xpaces }, 200, cors);
  let rule;
  try { rule = cleanLive(JSON.parse(q.get("rule") || "{}"), actor); } catch (e) { return json({ ok: false, error: String(e.message || e) }, 400, cors); }
  const stock = await loadStock(), matched = screens.filter(s => targetMatches(rule.target, s.tags));
  const withManual = [];
  for (const s of matched.slice(0, 60)) if ((await readDraft(env, s.screen)).items.length) withManual.push(s.screen);
  const pieces = resolveContent(rule.content, stock, {}, Date.now(), rule.name);
  return json({ ok: true, rule, pieces: pieces.slice(0, 12), total: pieces.length, screens: matched.map(s => s.screen), manual: withManual }, 200, cors);
}

// Editors receive the editable draft. Clients asking for playout receive the effective order.
// La app iOS recuerda seis horas los descartes por URL. Un archivo compatible
// publicado después debe entrar como otra URL, manteniendo el id de la pieza.
export async function onRequestGet(context) {
  const result = await playlistResponse(context);
  const {request} = context, q = new URL(request.url).searchParams;
  // El WKWebView del Duo se identifica por su pantalla y sus dimensiones.
  // Las dos fuentes necesitan la misma variante compatible para la misma pieza.
  const duo = fromPlayer(q) && [DUO_SAVER, "iphone-duo"].includes(q.get("screen"));
  const native = q.get("player") === "1" && /^AdmiraNeXTiPadPlayer\//.test(request.headers.get("User-Agent") || "");
  const target = globalThis.AdmiraStockVariants.display(q.get("w"),q.get("h"),q.get("o") || q.get("orient"));
  if (!result.ok || (!duo && !native && !target) || q.get("live") === "1" || q.get("preview") === "1") return result;

  const doc = await result.json();
  // Resolve only the outgoing representation, before selecting iOS codecs. Never
  // rewrite a saved playlist, its revision, an emergency or the editor's draft.
  if (target && doc.draft && !doc.priority?.emergency && [...doc.draft.items,...(doc.auto || [])].some(it =>
    globalThis.AdmiraStockVariants.assetId(it?.asset) && ["video","image"].includes(it.assetType))) {
    const variants = stockVariants(await loadStock());
    const excluded = new Set((doc.draft.excludedStockIds || []).map(id => variants.family(id)));
    const resolve = it => excluded.has(variants.family(it.stockId)) ? it : variants.slot(it,target);
    doc.draft.items = doc.draft.items.map(resolve);
    const present = new Set(doc.draft.items.map(it => variants.family(it.stockId || it.id)));
    if (doc.auto) doc.auto = variants.unique(doc.auto.map(resolve)).filter(it => {
      const key = variants.family(it.stockId || it.id);
      return !present.has(key) && !excluded.has(key);
    });
    if (doc.draft.synthetic) doc.draft.liveRev = liveRev(doc.draft.items);
  }
  const videos = [...(doc.draft?.items || []), ...(doc.auto || [])].filter(it =>
    it?.assetType === "video" && /^[a-zA-Z0-9_-]{1,100}$/.test(it.stockId || ""));
  if ((duo || native) && videos.length) {
    const index = await remember("ios-h264-v1", 30000, async () => {
      try {
        const r = await fetch("https://stock.admira.store/stock/ios-h264-v1.json", {
          cf: {cacheTtl: 30, cacheEverything: true}, signal: AbortSignal.timeout(1500)
        });
        const data = r.ok && await r.json();
        return data?.version === 1 ? data.items : null;
      } catch { return null; }
    });
    for (const it of videos) {
      const copy = index?.[it.stockId];
      if (!Number.isSafeInteger(copy?.bytes) || copy.bytes <= 0 ||
          !Number.isSafeInteger(copy.sourceBytes) || copy.sourceBytes <= 0 ||
          !["mp4","webm","mov"].includes(copy.ext)) continue;
      const base = "https://stock.admira.store/stock/" + it.stockId + "/";
      if (it.asset === base + "asset." + copy.ext + "?v=" + copy.sourceBytes ||
          it.asset === "https://api.admira.store/stock/asset/" + it.stockId + "?v=" + copy.sourceBytes) {
        it.asset = base + "asset-h264.mp4?v=" + copy.bytes;
      }
    }
  }
  const headers = new Headers(result.headers);
  headers.delete("Content-Length");
  if (duo || native) headers.append("Vary", "User-Agent");
  return Response.json(doc, {headers});
}

async function playlistResponse(context){
  const result=await getDraft(context), query=new URL(context.request.url).searchParams;
  if(query.get('effective')!=='1'||!result.ok||!query.get('screen'))return result;
  if (playlistScreen(query.get('screen')) === HOME_SCREEN) return result;
  const doc=await result.json();
  if(!doc.draft)return Response.json(doc,{headers:result.headers});
  const {priorityState}=await import('./_import-priority.js');
  let state;
  try{state=await priorityState(context.env.PROGRAMACION_DB,playlistScreen(query.get('screen')));}
  catch{return json({ok:false,error:'priority_unavailable'},503);}
  const base=[...doc.draft.items,...(doc.auto||[])], key=i=>i.stockId||i.id;
  const orderedIds=new Set([...state.front,...state.tail].map(key));
  const items=state.emergency?[state.emergency]:[...state.front,...base.filter(i=>!orderedIds.has(key(i))),...state.tail];
  return Response.json({...doc,draft:{...doc.draft,items},auto:[],priority:state},{headers:result.headers});
}
async function getDraft({ request, env, waitUntil,legacyOnly=false }) {
  const cors = corsFor(request), q = new URL(request.url).searchParams;
  if (q.get("live") === "1" || q.get("preview") === "1") return adminGet(request, env, q, cors, waitUntil);
  const screen = playlistScreen(q.get("screen"));
  if (!screen) return json({ ok: false, error: "bad_screen" }, 400, cors);
  // legacyOnly is an internal migration helper, never a URL/query parameter.
  let binding=null;
  if(!legacyOnly&&scopedScreenCandidate(screen)){
    if(!env.PROGRAMACION_DB)return json({ok:false,error:'programacion_unavailable'},503,cors);
    try{binding=await bindingForScreen(env.PROGRAMACION_DB,screen);}catch{return json({ok:false,error:'programacion_unavailable'},503,cors);}
    if(screen.startsWith('virtual-xp-')&&!binding)return json({ok:false,error:'playlist_binding_missing'},404,cors);
  }
  if(binding&&binding.state!=='active')return json({ok:false,error:'playlist_initializing'},409,cors);
  // Public virtual playlists are also read by Xtore on www/localhost through
  // its bounded parent bridge. Never enable cross-origin credentialed writes.
  if (/^(?:xtore-)?virtual-[a-z0-9-]+$/.test(screen)) {
    if (screen === DUO_SAVER) {
      const headers = authHeaders({ 'Access-Control-Allow-Origin': '*' });
      const [stock, saved] = await Promise.all([loadStock(), readDraft(env, screen, legacyOnly)]);
      if (!stock.length) return Response.json({ ok: false, error: "stock_unavailable" }, { status: 503, headers });
      const items = addressedContent(stock, { screen: "iphone-duo" });
      const draft = { screen, playlist: "default", name: "#iphoneDuo", items, rev: saved.rev,
        synthetic: true, tagOnly: true, managedEmpty: !items.length, liveRev: liveRev(items),
        origin: { live: [], hashtag: items.length } };
      return Response.json({ ok: true, draft, auto: [] }, { headers });
    }
    if (screen === HOME_SCREEN) {
      const headers = authHeaders({ 'Access-Control-Allow-Origin': '*' });
      const [stock, saved] = await Promise.all([loadStock(), readDraft(env, screen, legacyOnly)]);
      // Si falla el índice, el canal conserva la última emisión válida y reintenta.
      if (!stock.length) return Response.json({ ok: false, error: "stock_unavailable" }, { status: 503, headers });
      return Response.json({ ok: true, draft: homePlaylist(stock, saved), auto: [] }, { headers });
    }
    const draft = await readDraft(env, screen,legacyOnly);
    return Response.json({ ok: true, draft: { ...draft,screen, playlist: 'default', items: draft.items, rev: draft.rev },auto:[] }, {
      headers: authHeaders({ 'Access-Control-Allow-Origin': '*' }),
    });
  }
  let draft = await readDraft(env, screen,legacyOnly);
  // Revisión de lo GUARDADO (0 si nada): es la que vale para escribir, también cuando la lista que se ve la
  // componen las playlists vivas o el hashtag (8-oct-2026: el hash de esa lista provocaba un 409 falso).
  const savedRev = Number(draft.rev) || 0;
  draft.synthetic = false;
  // La pantalla se deduce sus etiquetas en cada consulta. Si no tiene piezas puestas a mano, recibe las de
  // las playlists vivas que le toquen, resueltas ahora mismo contra el Stock.
  const facts = hintFacts(screen, q), live = await readLive(env);
  const activas = [...live.playlists.filter(p => p && p.enabled !== false), ...BUILTIN_LIVE.filter(b => b.target.all.includes("pantalla:" + screen) && !live.playlists.some(p => p && p.id === b.id))];
  // Con playlists vivas se completa siempre; sin ellas, sólo si la pantalla declara su Xpacio: así el editor ya la
  // ve con su proyecto y su circuito ANTES de que exista la primera regla, y lo que enseña es lo que casará.
  // La identidad se completa SIEMPRE: una pieza del Stock puede ir dirigida a esta pantalla por su nombre único
  // aunque no exista ninguna playlist viva.
  await enrichFacts(facts, env, waitUntil);
  // Se recuerdan las etiquetas PROPIAS; los circuitos definidos se añaden al vuelo, aquí y en el censo del editor.
  const propias = deduceScreenTags(facts), screenTags = applyCircuits(propias, live.circuits);
  // El censo de etiquetas lo escribe SÓLO el player, que declara sus pistas (w/h/lang, o player=1). Si grabaran
  // también las lecturas de la parrilla, Pixeria o el Adaptador —sin orientación ni idioma—, pisarían el censo con
  // etiquetas pobres (8-oct-2026). Para ellos, leer no tiene efectos.
  if (fromPlayer(q)) {
    const recordar = rememberTags(env, screen, propias, facts);
    try { if (typeof waitUntil === "function") waitUntil(recordar); else await recordar; } catch (_) { await recordar; }
  }
  if (screen === FOLD8_SCREEN && !draft.managed && !draft.items.length) {
    const tagged = fold8Playlist(screen, await loadStock(), draft);
    if (tagged) return json({ ok:true, draft:tagged, screenTags, routingTags:facts.routingTags || [], auto:[] }, 200, cors);
  }
  // Contenido dirigido a esta pantalla o a su centro por hashtag (#starbucks_paseodegracia_103_pantalla1): se
  // AÑADE a lo que ya tenga, puesto a mano o por playlists vivas, sin repetir pieza.
  const keys = addressKeys(facts), dirigidas = (keys.exact.size || keys.centre.size || destinationSelectors(facts).brand.size) ? addressedContent(await loadStock(), facts, Date.now(), 60, serviceBindings(live.circuits, propias)) : [];
  let auto = draft.managed&&(draft.managedEmpty||draft.autoMode!=='screen')?[]:dirigidas;
  if (!draft.items.length&&!draft.managed) {
    const viva = activas.length ? resolveForScreen(activas, screenTags, await loadStock(), facts) : { hits: [], items: [] };
    const ya = new Set(viva.items.map(i => i.stockId)), items = [...viva.items, ...dirigidas.filter(i => !ya.has(i.stockId))].slice(0, 200);
    if (items.length) {
      // Borrador SINTÉTICO: nadie lo ha guardado, lo componen las reglas en esta consulta. Se dice explícitamente
      // (synthetic + origin) para que ningún editor lo tome por una lista manual; `rev` es la de lo guardado (0 si
      // nada) y `liveRev` es la huella de lo que sale, que cambia cuando entra o sale una pieza.
      const vivas = viva.hits.map(p => ({ id: p.id, name: p.name })), hashtag = items.length - viva.items.length;
      draft = { screen, playlist: "default", name: (viva.hits.map(p => p.name).concat(hashtag ? ["Dirigido por hashtag"] : [])).join(" + ").slice(0, 80), items, rev: savedRev,
        liveRev: liveRev(items), synthetic: true, origin: { live: vivas, hashtag },
        updatedAt: Math.max(0, ...viva.hits.map(p => Number(p.updatedAt) || 0)), live: vivas };
      auto = [];   // ya van dentro de la lista
    }
  } else {
    const ya = new Set(draft.items.map(i => String(i.stockId || "")));
    const excluded=new Set(draft.excludedStockIds||[]);
    auto = auto.filter(i => !ya.has(i.stockId)&&!excluded.has(String(i.stockId)));
  }
  const respuesta = { ok: true, draft, screenTags, routingTags: facts.routingTags || [], auto };
  // Modo sombra (E6, docs/playlists-modelo-unico.md): si pregunta el player, compara por detrás (waitUntil, después de
  // responder) con el motor nuevo. Nunca retrasa, cambia ni rompe esta respuesta; con la bandera apagada, no hace nada.
  if (fromPlayer(q)) sombraTrasRespuesta({ env, waitUntil, screen, q, respuesta });
  return json(respuesta, 200, cors);
}

// Guardar, pausar o borrar una playlist viva. Sólo con sesión del portal (la clave del Stock no vale aquí:
// una regla puede llegar a muchas pantallas a la vez).
async function liveWrite(request, env, body, cors, waitUntil) {
  const actor = await actorWithAccess(request, env);
  if (!actor) return json({ ok: false, error: "unauthorized" }, 401, cors);
  if (!env.ACCESS) return json({ ok: false, error: "storage_unavailable" }, 503, cors);
  const live = await readLive(env), expected = Number(body.rev) || 0;
  if (expected && expected !== Number(live.rev || 0)) return json({ ok: false, error: "revision_conflict", live }, 409, cors);
  let playlists = live.playlists.slice();
  if (body.action === "identity-sync") {
    const list = Array.isArray(body.screens) ? body.screens.slice(0, 500).map(cleanIdentity).filter(Boolean) : [];
    if (!list.length) return json({ ok: false, error: "identity_empty" }, 400, cors);
    const doc = await readIdentity(env); let changed = 0;
    for (const e of list) {
      const prev = doc.map[e.screen], next = { p: e.p, x: e.x, n: e.n, xn: e.xn };
      if (!prev || prev.p !== next.p || prev.x !== next.x || prev.n !== next.n || prev.xn !== next.xn) { doc.map[e.screen] = next; changed += 1; }
    }
    if (changed) { doc.updatedAt = Date.now(); doc.updatedBy = actor; await env.ACCESS.put(IDENTITY_KEY, JSON.stringify(doc)); forgetMemo("identity"); }
    return json({ ok: true, changed, total: Object.keys(doc.map).length }, 200, cors);
  }
  let circuits = live.circuits.slice();
  if (body.action === "circuit-delete") {
    const id = String(body.id || "");
    if (!circuits.some(c => c.id === id)) return json({ ok: false, error: "circuit_not_found" }, 404, cors);
    circuits = circuits.filter(c => c.id !== id);
  } else if (body.action === "circuit-save") {
    let item;
    try { item = cleanCircuit(body.circuit, actor); } catch (e) { return json({ ok: false, error: String(e.message || e) }, 400, cors); }
    const at = circuits.findIndex(c => c.id === item.id);
    // Los editores antiguos no conocen la pertenencia de Stock: un cambio de nombre
    // o destino debe conservarla. catalogProject:"" permite retirarla explícitamente.
    if (at >= 0 && !Object.hasOwn(body.circuit, "catalogProject") && circuits[at].catalogProject) item.catalogProject = circuits[at].catalogProject;
    if (at >= 0) circuits[at] = { ...item, createdAt: circuits[at].createdAt || item.updatedAt };
    else { if (circuits.length >= MAX_CIRCUITS) return json({ ok: false, error: "circuit_limit" }, 400, cors); circuits.push({ ...item, createdAt: item.updatedAt }); }
  } else
  if (body.action === "live-delete") {
    const id = String(body.id || "");
    if (!playlists.some(p => p.id === id)) return json({ ok: false, error: "live_not_found" }, 404, cors);
    playlists = playlists.filter(p => p.id !== id);
  } else {
    let item;
    try { item = cleanLive(body.playlist, actor); } catch (e) { return json({ ok: false, error: String(e.message || e) }, 400, cors); }
    const at = playlists.findIndex(p => p.id === item.id);
    if (at >= 0) playlists[at] = { ...item, createdAt: playlists[at].createdAt || item.updatedAt };
    else { if (playlists.length >= MAX_LIVE) return json({ ok: false, error: "live_limit" }, 400, cors); playlists.push({ ...item, createdAt: item.updatedAt }); }
  }
  const updatedAt = Date.now(), next = { rev: Math.max(Number(live.rev) || 0, updatedAt - 1) + 1, updatedAt, updatedBy: actor, playlists, circuits };
  await env.ACCESS.put(LIVE_KEY, JSON.stringify(next));
  espejar({ env, waitUntil }, { vivas: { antes: live, despues: next, accion: body.action }, actor });
  return json({ ok: true, live: next }, 200, cors);
}

export async function onRequestPost({ request, env, waitUntil }) {
  const cors = corsFor(request);
  if (await lecturaBlocksWrite(request, env)) return json({ ok: false, error: "solo_lectura" }, 403, cors);
  let body;
  try { body = await request.json(); } catch (_) { return json({ ok: false, error: "invalid_json" }, 400, cors); }
  if (body && ["live-save", "live-delete", "identity-sync", "circuit-save", "circuit-delete"].includes(body.action)) return liveWrite(request, env, body, cors, waitUntil);
  // Sesión del portal (admira.tv) o clave del Stock (pixeria.com, server-to-server).
  const actor = await actorWithAccess(request, env) || stockActor(request, env, body);
  if (!actor) return json({ ok: false, error: "unauthorized" }, 401, cors);
  if (!env.ACCESS) return json({ ok: false, error: "storage_unavailable" }, 503, cors);
  const screen = playlistScreen(body && body.screen);
  if (!screen || !Array.isArray(body && body.items) || body.items.length > 200) return json({ ok: false, error: "invalid_playlist" }, 400, cors);
  if (screen === HOME_SCREEN) return json({ ok: false, error: "playlist_managed_by_tag", tag: HOME_TAG }, 422, cors);
  const items = body.items.map(cleanItem).filter(Boolean);
  if (items.length !== body.items.length) return json({ ok: false, error: "invalid_item" }, 400, cors);
  if(scopedScreenCandidate(screen)&&!env.PROGRAMACION_DB)return json({ok:false,error:'programacion_unavailable'},503,cors);
  const binding=scopedScreenCandidate(screen)?await bindingForScreen(env.PROGRAMACION_DB,screen):null;
  if(screen.startsWith('virtual-xp-')&&!binding)return json({ok:false,error:'playlist_binding_missing'},404,cors);
  if(binding){
    const grant=await verifyPlaylistGrant((request.headers.get('Authorization')||'').replace(/^Bearer /,''),env.XPACE_PLAYLIST_GRANT_SECRET);
    if(!grant||grant.scope.projectId!==binding.project_id||grant.scope.venueId!==binding.venue_id||grant.scope.channelId!==binding.channel_id||!['add','remove'].every(op=>grant.operations.includes(op)))return json({ok:false,error:'playlist_scope_required'},403,cors);
    const result=await replaceBoundDraft(env.PROGRAMACION_DB,binding,{...body,items},grant.sub);
    return json(result,result.status||200,cors);
  }
  const previous = await readDraft(env, screen), expected = Number(body.rev) || 0, stored = Number(previous.rev) || 0;
  // Sólo hay conflicto si había algo guardado (rev > 0) y quien escribe trae otra revisión. Con nada guardado no
  // hay a quién pisar: un rev que no sea número, o el de un borrador sintético de un cliente antiguo, no es un 409.
  if ((body.guardRevision ? expected !== stored : stored && expected && expected !== stored)) return json({ ok: false, error: "revision_conflict", draft: previous }, 409, cors);
  const updatedAt = Date.now(), rev = Math.max(Number(previous.rev) || 0, updatedAt - 1) + 1;
  const name = String((body && body.name) || "").trim().slice(0, 80) || "Por defecto";
  const draft = { screen, playlist: "default", name, items, rev, updatedAt, updatedBy: actor };
  await env.ACCESS.put(PREFIX + screen, JSON.stringify(draft));
  espejar({ env, waitUntil }, { borrador: { pantalla: screen, valor: draft }, actor });
  return json({ ok: true, draft, rev, updatedAt }, 200, cors);
}
