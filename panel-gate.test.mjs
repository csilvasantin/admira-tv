// Encargo #8073: los paneles de gestión no se entregan sin sesión (401 + verja), el canal sí.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { panelDe, guardaPanel } from "./functions/_panel-gate.js";

const env = (record) => ({ ACCESS: { get: async (k) => (record && k.endsWith(":tok") ? JSON.stringify(record) : null) } });
const req = (path, { cookie = "", method = "GET" } = {}) =>
  new Request("https://admira.tv" + path, { method, headers: cookie ? { Cookie: cookie } : {} });
const COOKIE = "__Host-atv_session=tok";
const FUTURO = Date.now() + 3600_000;

test("reconoce las páginas de panel con y sin barra, .html o index.html", () => {
  for (const p of ["/cms", "/cms/", "/cms.html", "/cms/calendar/", "/cms/calendar/index.html", "/remotecontrol/",
    "/mando", "/mando.html", "/users/", "/usuarios/", "/accesscontrol/", "/playlists/", "/emision/", "/emision/index.html",
    "/programacion/sombra/", "/CMS/",
    "/videoanalytics/xtore", "/videoanalytics/xtore/", "/videoanalytics/xtore/index.html",
    "/videoanalytics/xtore/xtore.mjs", "/videoanalytics/xtore/philips-preview.mjs"]) assert.ok(panelDe(p), p);
  for (const p of ["/", "/canal", "/canal.html", "/player/", "/users/api/access", "/emision/aviso-parrilla.js",
    "/api/emision", "/programacion/", "/auth/session", "/version.json", "/auth-gate.js",
    "/videoanalytics/", "/videoanalytics/index.html", "/videoanalytics/api/philips-preview",
    "/api/virtual-players", "/api/audiencia-virtual"]) assert.equal(panelDe(p), null, p);
});

test("sin sesión: 401 con la verja (no el panel), sin caché", async () => {
  for (const p of ["/cms", "/cms/calendar/", "/remotecontrol/", "/users/", "/playlists/", "/emision/", "/programacion/sombra/",
    "/videoanalytics/xtore/", "/videoanalytics/xtore/xtore.mjs"]) {
    const r = await guardaPanel(req(p), env(null));
    assert.equal(r && r.status, 401, p);
    const html = await r.text();
    assert.match(html, /src="\/auth-gate\.js"/);
    assert.match(html, /data-auth-server-session/);
    assert.match(r.headers.get("Cache-Control"), /no-store/);
    assert.equal(r.headers.get("Referrer-Policy"), "strict-origin-when-cross-origin");
  }
});

test("con sesión viva pasa; caducada o lectura muerta no", async () => {
  assert.equal(await guardaPanel(req("/cms", { cookie: COOKIE }), env({ email: "a@b.c", expiresAt: FUTURO })), null);
  assert.equal(await guardaPanel(req("/videoanalytics/xtore/", { cookie: COOKIE }), env({ email: "a@b.c", expiresAt: FUTURO })), null);
  assert.equal((await guardaPanel(req("/cms", { cookie: COOKIE }), env({ email: "a@b.c", expiresAt: Date.now() - 1 }))).status, 401);
  const lectura = env({ email: "lectura@x", lectura: true, sid: "s", expiresAt: FUTURO });
  assert.equal(await guardaPanel(req("/emision/", { cookie: COOKIE }), lectura, async () => true), null);
  assert.equal((await guardaPanel(req("/emision/", { cookie: COOKIE }), lectura, async () => false)).status, 401);
});

test("el canal, las APIs y los POST no pasan por la verja de paneles", async () => {
  for (const p of ["/canal", "/canal.html", "/player/", "/", "/videoanalytics/", "/videoanalytics/api/philips-preview"]) {
    assert.equal(await guardaPanel(req(p), env(null)), null, p);
  }
  assert.equal(await guardaPanel(req("/cms", { method: "POST" }), env(null)), null);
  assert.equal(await guardaPanel(req("/videoanalytics/xtore/", { method: "POST" }), env(null)), null);
});

test("el middleware aplica la verja antes de seguir", () => {
  const mw = readFileSync(new URL("./functions/_middleware.js", import.meta.url), "utf8");
  assert.match(mw, /guardaPanel\(context\.request, context\.env\)/);
});

test("version.json público sin nombre de máquina", () => {
  const sh = readFileSync(new URL("./deploy.sh", import.meta.url), "utf8");
  const plantilla = sh.split("\n").find((l) => l.includes("{version:$version"));
  assert.ok(plantilla && !/machine/.test(plantilla), plantilla);
});

// Demos protegidas (Carlos, 29-12-2026): todas las demos de admira.tv piden sesión.
test("demos de admira.tv detrás del login", async () => {
  const demos = ["/adcelerate/demo", "/adcelerate/demo/", "/adcelerate/demo/best/", "/adcelerate/demo/best/street-walk.js",
    "/adcelerate/demo/best-caixa/scan", "/adcelerate/simulador/", "/adcelerate/callao/", "/adcelerate/callao/surfaces.js",
    "/demo/contexto/", "/galleon-twin/", "/galleon-twin/twin.mjs", "/xpaceos/", "/admiraxperience/"];
  for (const p of demos) {
    assert.ok(panelDe(p), p);
    const r = await guardaPanel(req(p), env(null));
    assert.equal(r && r.status, 401, p);
  }
  for (const p of ["/adcelerate/", "/adcelerate/mando/", "/galleon", "/galleon.html", "/creel/", "/noir/", "/demos/", "/xpaceosx/"]) assert.equal(panelDe(p), null, p);
  assert.equal(await guardaPanel(req("/adcelerate/demo/", { cookie: COOKIE }), env({ email: "a@b.c", expiresAt: FUTURO })), null);
});
