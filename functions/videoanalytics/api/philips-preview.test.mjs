import test from "node:test";
import assert from "node:assert/strict";
import { onRequestGet } from "./philips-preview.js";

const FUTURO = Date.now() + 3600_000;
const env = (record) => ({ ACCESS: { get: async (k) => (record && k.endsWith(":tok") ? JSON.stringify(record) : null) } });
const req = (cookie = "") => new Request("https://admira.tv/videoanalytics/api/philips-preview", {
  headers: cookie ? { Cookie: cookie } : {},
});

function fetchNow(map) {
  return async (url) => {
    const screen = new URL(url).searchParams.get("screen");
    const state = map[screen];
    if (!state) return { ok: false, json: async () => ({}) };
    return { ok: true, json: async () => state };
  };
}

test("sin sesión no consulta la emisión y responde 401", async () => {
  let called = 0;
  const r = await onRequestGet({ request: req(), env: env(null), fetchImpl: async () => { called += 1; throw new Error("no"); } });
  assert.equal(r.status, 401);
  assert.deepEqual(await r.json(), { ok: false, error: "unauthorized", playing: false });
  assert.equal(called, 0);
});

test("con sesión, emite si cualquiera de los dos IDs de la Philips07 está en antena", async () => {
  const session = env({ email: "a@b.c", expiresAt: FUTURO });
  const now = 1_000_000;
  const live = { item: { id: "x" }, standby: false, lastSeen: now - 1000 };
  const r1 = await onRequestGet({
    request: req("__Host-atv_session=tok"), env: session, now,
    fetchImpl: fetchNow({ "p7-mupi": live, "terminator-philips": { item: null, standby: true, lastSeen: 0 } }),
  });
  assert.equal(r1.status, 200);
  assert.deepEqual(await r1.json(), { playing: true });

  const r2 = await onRequestGet({
    request: req("__Host-atv_session=tok"), env: session, now,
    fetchImpl: fetchNow({ "terminator-philips": live }),
  });
  assert.equal((await r2.json()).playing, true);

  const r3 = await onRequestGet({
    request: req("__Host-atv_session=tok"), env: session, now,
    fetchImpl: fetchNow({ "p7-mupi": { item: { id: "x" }, standby: false, lastSeen: now - 30_000 } }),
  });
  assert.equal((await r3.json()).playing, false);
});
