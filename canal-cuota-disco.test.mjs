// Planeta 7 (Philips BDL3650Q, 24-nov-2026): con poco disco la caché del canal se llenaba
// de piezas viejas y la nueva se quedaba en «0/1» para siempre. Contrato del arreglo.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const canal = readFileSync(new URL("./canal.html", import.meta.url), "utf8");

test("mira la cuota antes de guardar y poda aunque haya menos de PRECACHE_MAX+12 piezas", () => {
  assert.match(canal, /async function storageTight\(need\)/);
  assert.match(canal, /if\(await storageTight\(total\*1\.1\)\)\{ await pruneCache\(true\);/);
  assert.match(canal, /async function pruneCache\(force\)\{/);
  assert.match(canal, /if\(!force && keys\.length<=PRECACHE_MAX\+12 && !\(await storageTight\(0\)\)\) return;/);
});

test("un fallo de cuota borra la entrada parcial, poda, reintenta una vez y luego emite online", () => {
  assert.match(canal, /try\{ await c\.delete\(it\.url\); \}catch\(__\)\{\}/);
  assert.match(canal, /if\(quota&&!it\._quotaRetry\)\{ it\._quotaRetry=true; try\{ await pruneCache\(true\); \}catch\(__\)\{\} return fetchToCache\(it\); \}/);
  assert.match(canal, /if\(quota\)\{ _streamOnly\.add\(it\.id\);/);
  assert.match(canal, /if\(!STREAM_OK && !_streamOnly\.has\(it\.id\) && /);
});

test("los vídeos no se guardan dos veces (caché HTTP + Cache API)", () => {
  assert.doesNotMatch(canal, /fetch\(it\.url,\{mode:'cors',cache:'force-cache'\}\)/);
});
