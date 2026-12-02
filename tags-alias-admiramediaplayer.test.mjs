// Encargo #8078 (Carlos, 2-dic-2026): el traductor del Stock convertía #AdmiraMediaPlayer en «#admirador» y la pieza
// no llegaba a la playlist del Admira Media Player de Win95. Alias tolerante, en minúsculas y sin #.
import test from "node:test";
import assert from "node:assert/strict";
import { TAG_ALIAS, norm } from "./functions/api/_playlist-live.js";
import { canonicalPlayTag, tagNeedles } from "./functions/api/_emision.js";

test("admira-media-player, «admira media player» y admirador apuntan a admiramediaplayer", () => {
  for (const k of ["admira-media-player", "admira media player", "admirador"]) assert.equal(TAG_ALIAS[k], "admiramediaplayer");
  for (const t of ["#AdmiraMediaPlayer", "admiramediaplayer", "#admirador", "Admirador", "admira-media-player", "#Admira Media Player", "ADMIRA_MEDIA_PLAYER"]) {
    assert.equal(canonicalPlayTag(t.replace(/_/g, "-")), "admiramediaplayer", t);
  }
  assert.equal(norm("#Admira-Media-Player"), "admiramediaplayer");
  assert.equal(norm("#admirador"), "admiramediaplayer");
  assert.ok(Object.keys(TAG_ALIAS).every(k => k === k.toLowerCase() && !k.startsWith("#")));
  const needles = tagNeedles("AdmiraMediaPlayer");
  for (const n of ["admiramediaplayer", "admira-media-player", "admirador"]) assert.ok(needles.includes(n), n);
});
