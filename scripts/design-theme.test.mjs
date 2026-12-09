import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

const script = readFileSync(new URL("../public/theme-init.js", import.meta.url), "utf8");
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
