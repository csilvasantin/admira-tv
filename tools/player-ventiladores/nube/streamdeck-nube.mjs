// Recuperado del bundle activo / Recovered from active bundle aa1b49ba-b277-4b02-b9ec-5b9144193809.
// streamdeck-nube.mjs
var PUENTE_VIVO_MS = 15e3;
var CMD_API = "https://api.admira.store/locations/cmd";
var PONG = {
  "pong-start": [["admiranext01-b", "fondonorte"], ["admiranext05-b", "fondosur"], ["p7-mupi", "fondos-completo"]],
  "pong-stop": [["admiranext01-b", "fondos-off"], ["admiranext05-b", "fondos-off"], ["p7-mupi", "fondos-off"]]
};
var ID = /^[0-9a-f-]{8,60}$/;
var texto = (v, n) => String(v ?? "").replace(/[\u0000-\u001f]/g, " ").trim().slice(0, n);
function normalizarCatalogo(c) {
  if (!c || typeof c !== "object") return null;
  const pageId = texto(c.pageId, 60).toLowerCase();
  if (!ID.test(pageId)) return null;
  const b64 = String(c.facePngBase64 || "");
  if (!b64 || b64.length > 16e5) return null;
  let bytes;
  try {
    bytes = Uint8Array.from(atob(b64), (ch) => ch.charCodeAt(0));
  } catch {
    return null;
  }
  if (bytes.length < 8 || bytes[0] !== 137 || bytes[1] !== 80) return null;
  const keys = {};
  for (const [pos, k] of Object.entries(c.keys && typeof c.keys === "object" ? c.keys : {}).slice(0, 32)) {
    if (!/^[0-7],[0-3]$/.test(pos) || !k || typeof k !== "object") continue;
    const e = { n: texto(k.n, 40), u: texto(k.u, 60), t: texto(k.t, 80), s: Number(k.s) || 1, i: Number(k.i) || 0 };
    if (k.a != null) e.a = texto(k.a, 12);
    if (k.l === true) e.l = true;
    if (k.e != null && String(k.e).trim()) e.e = texto(k.e, 24);
    const d = texto(k.d, 60).toLowerCase();
    if (d && ID.test(d)) e.d = d;
    if (k.q === "pong-start" || k.q === "pong-stop") e.q = k.q;
    keys[pos] = e;
  }
  const padre = texto(c.padre, 60).toLowerCase();
  return {
    pageId,
    pageName: texto(c.pageName, 60),
    folder: c.folder === true,
    padre: ID.test(padre) ? padre : "",
    raiz: c.raiz === true,
    keys,
    bytes
  };
}
async function guardarCatalogo(storage, c) {
  const p = normalizarCatalogo(c);
  if (!p) return false;
  const { bytes, ...meta } = p;
  await storage.put("sdcat:" + p.pageId, { ...meta, bytes: Array.from(bytes) });
  const idx = await storage.get("sdcat:idx") || {};
  idx[p.pageId] = { padre: p.padre, raiz: p.raiz };
  await storage.put("sdcat:idx", idx);
  return true;
}
async function leerPagina(storage, pageId) {
  if (!pageId) return null;
  const p = await storage.get("sdcat:" + String(pageId).toLowerCase());
  if (!p) return null;
  return { ...p, bytes: Uint8Array.from(p.bytes || []) };
}
function puenteEnLinea(sd, ahora = Date.now()) {
  return !!sd && ahora - sd.visto < PUENTE_VIVO_MS;
}
async function vistaNube(storage, sd) {
  const v = await storage.get("sdvirt") || null;
  const fisica = sd?.pageId || null;
  if (v && v.pageId) {
    const p2 = await leerPagina(storage, v.pageId);
    if (p2) return { pagina: p2, despierto: v.despierto === true, virtual: true };
  }
  const p = await leerPagina(storage, fisica);
  return { pagina: p, despierto: false, virtual: false };
}
async function sha(bytes) {
  const h = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  return [...h.slice(0, 8)].map((x) => x.toString(16).padStart(2, "0")).join("");
}
async function hashPagina(p) {
  return p ? "nube-" + await sha(p.bytes) : null;
}
async function ejecutarPong(q, fetcher = fetch) {
  const rs = await Promise.all(PONG[q].map(async ([id, cmd]) => {
    try {
      const r = await fetcher(CMD_API, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ id, cmd }),
        signal: AbortSignal.timeout(8e3)
      });
      const j = await r.json().catch(() => ({}));
      return { id, cmd, status: r.status, ok: r.ok && j.ok !== false };
    } catch {
      return { id, cmd, status: 0, ok: false };
    }
  }));
  return { ok: rs.every((r) => r.ok), enviados: rs };
}
async function registrar(storage, orden, usuario, estado, detalle, ahora) {
  const cola = await storage.get("sdcola") || [];
  const id = ahora.toString(36) + "-" + Math.random().toString(36).slice(2, 8);
  cola.push({ id, ts: ahora, fin: ahora, estado, detalle: texto(detalle, 160), usuario: texto(usuario, 80), ...orden });
  await storage.put("sdcola", cola.slice(-40));
  return { status: 200, cuerpo: { ok: true, id, estado, detalle: texto(detalle, 160), nube: true } };
}
var SHOW_CONTROL = "a11c0de0-5c01-4c11-a002-000000000002";
async function pongNubeSiempre(storage, sd, cuerpo, usuario, ahora = Date.now(), fetcher = fetch) {
  if (!cuerpo || typeof cuerpo !== "object") return null;
  const accion = cuerpo.accion == null ? "pulsar" : String(cuerpo.accion);
  if (accion !== "pulsar") return null;
  if (cuerpo.col == null || cuerpo.fila == null) return null;
  const col = Number(cuerpo.col), fila = Number(cuerpo.fila);
  if (!Number.isInteger(col) || !Number.isInteger(fila)) return null;
  const online = puenteEnLinea(sd, ahora);
  const vista = online ? null : await vistaNube(storage, sd);
  const actual = online ? String(sd?.pageId || "").toLowerCase() : vista?.pagina?.pageId || String(sd?.pageId || "").toLowerCase();
  const pedida = texto(cuerpo.pagina, 60).toLowerCase();
  const pageId = pedida || actual;
  if (!pageId) return null;
  const cat = await leerPagina(storage, pageId);
  let k = cat?.keys?.[col + "," + fila];
  let q = k?.q;
  if (!cat && pageId === SHOW_CONTROL && fila === 3 && (col === 0 || col === 1)) q = col === 0 ? "pong-start" : "pong-stop";
  if (!q || !PONG[q]) return null;
  const dormido = online ? !!(sd?.reposo && (sd.reposo === true || sd.reposo.estado === "reposo")) : !vista?.despierto && !vista?.virtual && !!(sd?.reposo && (sd.reposo === true || sd.reposo.estado === "reposo"));
  if (dormido && !pedida) return null;
  const r = await ejecutarPong(q, fetcher);
  const det = "pong nube " + r.enviados.map((e) => e.id + ":" + e.cmd + ":" + e.status).join(" ");
  return registrar(storage, { accion: "pulsar", pagina: pageId, col, fila }, usuario, r.ok ? "executed" : "failed", det, ahora);
}
async function ordenNube(storage, sd, cuerpo, usuario, ahora = Date.now(), fetcher = fetch) {
  const pong = await pongNubeSiempre(storage, sd, cuerpo, usuario, ahora, fetcher);
  if (pong) return pong;
  if (puenteEnLinea(sd, ahora)) return null;
  if (!cuerpo || typeof cuerpo !== "object") return null;
  const accion = cuerpo.accion == null ? "pulsar" : String(cuerpo.accion);
  const vista = await vistaNube(storage, sd);
  const reposoFisico = !!(sd?.reposo && sd.reposo.estado === "reposo");
  const dormido = !vista.despierto && (vista.virtual ? false : reposoFisico);
  const v = await storage.get("sdvirt") || {};
  if (accion === "despertar" || dormido && (accion === "pulsar" || accion === "carpeta" || accion === "volver")) {
    const base = vista.pagina?.pageId || sd?.pageId;
    if (!base || !await leerPagina(storage, base)) return null;
    await storage.put("sdvirt", { pageId: base, despierto: true });
    return registrar(storage, { accion: "despertar", pagina: base }, usuario, "executed", "despierto (nube)", ahora);
  }
  const actual = vista.pagina;
  if (!actual) return null;
  if (accion === "volver") {
    const padre = actual.padre || actual.pageId;
    await storage.put("sdvirt", { pageId: padre, despierto: true });
    return registrar(storage, { accion: "volver", pagina: padre }, usuario, "executed", "volver (nube)", ahora);
  }
  if (accion !== "pulsar" && accion !== "carpeta") return null;
  const col = Number(cuerpo.col), fila = Number(cuerpo.fila);
  if (!Number.isInteger(col) || !Number.isInteger(fila)) return null;
  const pedida = texto(cuerpo.pagina, 60).toLowerCase();
  const pagina = pedida && pedida !== actual.pageId ? await leerPagina(storage, pedida) : actual;
  if (!pagina) return null;
  const k = pagina.keys[col + "," + fila];
  const orden = { accion, pagina: pagina.pageId, col, fila };
  if (!k) return registrar(storage, orden, usuario, "failed", "tecla_vacia", ahora);
  if (k.d || k.a === "carpeta" || accion === "carpeta") {
    if (k.d && await leerPagina(storage, k.d)) {
      await storage.put("sdvirt", { pageId: k.d, despierto: true });
      return registrar(storage, orden, usuario, "executed", "carpeta (nube)", ahora);
    }
    return registrar(storage, orden, usuario, "failed", "carpeta_no_encontrada", ahora);
  }
  if (k.a === "volver" || k.u === "profile.backtoparent") {
    const padre = pagina.padre || pagina.pageId;
    await storage.put("sdvirt", { pageId: padre, despierto: true });
    return registrar(storage, orden, usuario, "executed", "volver (nube)", ahora);
  }
  if (k.q && PONG[k.q]) {
    const r = await ejecutarPong(k.q, fetcher);
    await storage.put("sdvirt", { pageId: pagina.pageId, despierto: true });
    const det = "pong nube " + r.enviados.map((e) => e.id + ":" + e.cmd + ":" + e.status).join(" ");
    return registrar(storage, orden, usuario, r.ok ? "executed" : "failed", det, ahora);
  }
  return registrar(storage, orden, usuario, "blocked", "solo_local (AdmiraNeXT01 apagado)", ahora);
}


export { normalizarCatalogo, guardarCatalogo, leerPagina, puenteEnLinea, vistaNube, hashPagina, ejecutarPong, pongNubeSiempre, ordenNube };
