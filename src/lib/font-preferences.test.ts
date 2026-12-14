import assert from "node:assert/strict";
import test from "node:test";
import { CHINESE_FONTS, ENGLISH_FONTS, englishFontStorageKey, normalizeChineseFont, normalizeEnglishFont, parseDeviceFontProfiles } from "./font-preferences.ts";

test("font preferences expose only bundled choices", () => {
  assert.deepEqual(CHINESE_FONTS, ["canger", "lxgw", "alimama", "ibm", "chiron", "zhisong"]);
  assert.deepEqual(ENGLISH_FONTS, ["nunito", "ibm", "polyamine", "cormorant"]);
});

test("font preferences normalize invalid stored values", () => {
  for (const value of CHINESE_FONTS) assert.equal(normalizeChineseFont(value), value);
  assert.equal(normalizeChineseFont("unknown"), "canger");
  assert.equal(normalizeEnglishFont("polyamine"), "polyamine");
  assert.equal(normalizeEnglishFont(null), "nunito");
  assert.equal(normalizeEnglishFont("zen"), "nunito");
  assert.equal(englishFontStorageKey("nunito"), "zen");
  for (const other of ["ibm","polyamine","cormorant"] as const) assert.equal(englishFontStorageKey(other), other);
});

test("theme font profiles keep only allowed fonts, separated by theme and Home scope",()=>{
  const value=JSON.stringify({vintage:{body:{chineseFont:"chiron",englishFont:"nunito"},home:{englishFont:"cormorant",chineseFont:"invalid"},customHome:true},spectrum:{body:{englishFont:"polyamine"},customHome:"yes"},unknown:{body:{englishFont:"ibm"}}});
  assert.deepEqual(parseDeviceFontProfiles(value),{vintage:{body:{chineseFont:"chiron",englishFont:"nunito"},home:{englishFont:"cormorant"},customHome:true},spectrum:{body:{englishFont:"polyamine"},home:{},customHome:false}});
  assert.deepEqual(parseDeviceFontProfiles(null),{});
  assert.deepEqual(parseDeviceFontProfiles("{broken"),{});
});
