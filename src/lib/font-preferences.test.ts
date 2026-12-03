import assert from "node:assert/strict";
import test from "node:test";
import { CHINESE_FONTS, ENGLISH_FONTS, normalizeChineseFont, normalizeEnglishFont } from "./font-preferences.ts";

test("font preferences expose only bundled choices", () => {
  assert.deepEqual(CHINESE_FONTS, ["canger", "lxgw", "alimama", "ibm", "chiron", "zhisong"]);
  assert.deepEqual(ENGLISH_FONTS, ["zen", "ibm", "polyamine", "cormorant"]);
});

test("font preferences normalize invalid stored values", () => {
  for (const value of CHINESE_FONTS) assert.equal(normalizeChineseFont(value), value);
  assert.equal(normalizeChineseFont("unknown"), "canger");
  assert.equal(normalizeEnglishFont("polyamine"), "polyamine");
  assert.equal(normalizeEnglishFont(null), "zen");
});
