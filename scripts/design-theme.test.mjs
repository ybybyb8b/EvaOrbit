import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import { normalizeVintageColorway } from "../src/lib/theme.ts";

const script = readFileSync(new URL("../public/theme-init.js", import.meta.url), "utf8");
const runtime = ts.transpileModule(readFileSync("src/lib/theme-runtime.ts", "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS },
}).outputText;

test("first paint and runtime switches follow the active CSS color, including system changes", () => {
  const root = { dataset: {}, style: {} };
  const meta = { setAttribute(key, value) { this[key] = value; } };
  let theme, mode, dark, ready, onReady;
  const colors = { vintage: {light:"#123456",dark:"#654321"}, spectrum: {light:"#abcdef",dark:"#fedcba"} };
  const context = {
    document: { documentElement: root, querySelector: selector => selector === 'meta[name="theme-color"]' ? meta : null,
      readyState: "loading", addEventListener(name, handler) { if (name === "DOMContentLoaded") onReady = handler; } },
    localStorage: { getItem: key => ({"evaorbit.localDesignTheme":theme,"evaorbit.appearanceMode":mode})[key] ?? null },
    matchMedia: () => ({matches:dark}), dispatchEvent() {}, CustomEvent,
    getComputedStyle: element => ({getPropertyValue: key => ready && key === "--browser-theme-color"
      ? colors[element.dataset.designTheme][element.dataset.mode] : ""}),
    exports: {}, require: name => name === "./font-runtime" ? {
      applyDeviceFonts() { assert.equal(root.dataset.designTheme, theme); },
    } : ({normalizeVintageColorway}),
  };
  context.window = context;
  runInNewContext(runtime, context);
  for (theme of ["vintage","spectrum"]) for (mode of ["system","light","dark"]) for (dark of [true,false]) {
    const expected = colors[theme][mode === "system" ? (dark ? "dark" : "light") : mode];
    for (const late of [false,true]) {
      ready = !late;
      meta.content = "initial";
      onReady = undefined;
      runInNewContext(script,context);
      if (late) {
        assert.equal(meta.content,"initial");
        ready = true;
        onReady();
      }
      assert.equal(meta.content,expected);
      context.exports.applyAppearance(root.dataset.mode === "light" ? "dark" : "light");
      assert.notEqual(meta.content,expected);
      context.exports.applyAppearance(mode);
      assert.equal(meta.content,expected);
    }
  }
});
for (const [saved, expected] of [[null, "vintage"], ["unknown", "vintage"], ["vintage", "vintage"], ["spectrum", "spectrum"]]) {
  test("initial design theme with saved value " + saved, () => {
    const settings = new Map(Object.entries({
      "evaorbit.localDesignTheme": saved, "evaorbit.vintageColorway": "oat-plum",
      "evaorbit.englishFont": "polyamine", "evaorbit.chineseFont": "ibm",
    }));
    for (const localAppearance of ["true", "false"]) {
      const root = { dataset: { localAppearance }, style: {} };
      runInNewContext(script, {
        document: { documentElement: root, querySelector: () => null },
        localStorage: { getItem: key => settings.get(key) ?? null },
        matchMedia: () => ({ matches: true }),
      });
      assert.deepEqual([root.dataset.designTheme, root.dataset.theme, root.dataset.mode], [expected, expected, "dark"]);
      assert.deepEqual([root.dataset.englishFont, root.dataset.chineseFont, root.dataset.vintageColorway], ["polyamine", "ibm", "oat-plum"]);
    }
  });
}
