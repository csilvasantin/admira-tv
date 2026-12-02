import test from "node:test";
import assert from "node:assert/strict";
import { PHILIPS07_CANONICAL, PHILIPS07_ALIASES, isPhilips07, canonicalScreen, screenAliases, readAliasedPairing } from "./_screen-aliases.js";

test("p7-mupi y terminator-philips son la misma pantalla, canónica p7-mupi", () => {
  assert.equal(PHILIPS07_CANONICAL, "p7-mupi");
  assert.deepEqual([...PHILIPS07_ALIASES].sort(), ["p7-mupi", "terminator-philips"].sort());
  for (const id of ["p7-mupi", "terminator-philips", "Terminator-Philips", " P7-MUPI "]) {
    assert.equal(isPhilips07(id), true, id);
    assert.equal(canonicalScreen(id), "p7-mupi", id);
    assert.deepEqual(screenAliases(id), ["p7-mupi", "terminator-philips"]);
  }
  assert.equal(isPhilips07("terminator-philips-vigilante"), false);
  assert.equal(canonicalScreen("terminator-philips-vigilante"), "terminator-philips-vigilante");
  assert.deepEqual(screenAliases("admiranext01-b"), ["admiranext01-b"]);
  assert.deepEqual(screenAliases(""), []);
});

test("la lectura de emparejamiento encuentra la pareja guardada en cualquier alias", async () => {
  const pairs = new Map();
  const ns = {
    getByName(key) {
      return {
        async readPairing() {
          return pairs.get(key) || { source: null, revision: 0 };
        },
      };
    },
  };
  const source = { screen: "xtore-virtual-zapatillas", mode: "conditional" };
  pairs.set("physical:p7-mupi", { screen: "p7-mupi", source, revision: 1 });
  const fromAlias = await readAliasedPairing(ns, "terminator-philips");
  assert.equal(fromAlias.source.screen, "xtore-virtual-zapatillas");
  assert.equal(fromAlias.revision, 1);

  pairs.clear();
  pairs.set("physical:terminator-philips", { screen: "terminator-philips", source, revision: 2 });
  const fromLegacy = await readAliasedPairing(ns, "p7-mupi");
  assert.equal(fromLegacy.revision, 2);
  assert.equal(fromLegacy.source.screen, "xtore-virtual-zapatillas");
});
