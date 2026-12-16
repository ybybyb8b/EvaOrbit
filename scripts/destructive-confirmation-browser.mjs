import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { createServer } from "vite";
import { freeLocalPort } from "./local-navigation-browser.mjs";

const { chromium } = await import(process.env.EVAORBIT_PLAYWRIGHT_MODULE || "playwright");
await fs.mkdir("tmp", { recursive: true });
const directory = await fs.mkdtemp(path.resolve("tmp/destructive-confirmation-"));
await fs.writeFile(path.join(directory, "index.html"), '<meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script type="module" src="/main.tsx"></script>');
await fs.writeFile(path.join(directory, "main.tsx"), `
  import React from "react";
  import { createRoot } from "react-dom/client";
  import { FormSheet } from "@/components/form-sheet";
  import { confirmDestructive } from "@/components/destructive-confirmation";
  import "@/app/globals.css";
  window.probe = { writes: 0, closes: 0, duplicate: undefined };
  window.duplicate = async () => { window.probe.duplicate = await confirmDestructive("duplicate"); };
  createRoot(document.getElementById("root")).render(
    <FormSheet title="Original sheet" onClose={() => window.probe.closes++}>
      <button id="start" type="button" onClick={async () => {
        const action = new URLSearchParams(location.search).get("action") || "delete";
        if (await confirmDestructive("Retain this detail: <fixture> 🐈", action)) window.probe.writes++;
      }}>Start confirmation</button>
    </FormSheet>
  );
`);
const port = await freeLocalPort();
const server = await createServer({
  configFile: false, root: directory, define: { "process.env": "{}" },
  resolve: { alias: { "@": path.resolve("src") } }, esbuild: { jsx: "automatic" },
  server: { host: "127.0.0.1", port, strictPort: true, fs: { allow: [process.cwd()] } },
});
let browser;
try {
  await server.listen();
  browser = await chromium.launch({ headless: true, ...(process.env.EVAORBIT_BROWSER_EXECUTABLE ? { executablePath: process.env.EVAORBIT_BROWSER_EXECUTABLE } : { channel: "chrome" }) });
  const backgrounds = new Map();
  for (const theme of ["vintage", "spectrum"]) for (const mode of ["light", "dark"]) {
    const page = await browser.newPage({ viewport: { width: 320, height: 600 }, isMobile: true, hasTouch: true });
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    page.on("dialog", dialog => { errors.push("Unexpected browser prompt"); void dialog.dismiss(); });
    page.setDefaultTimeout(6000);
    const en = mode === "light";
    const action = theme === "vintage" ? "remove" : en ? "cancelTask" : "replace";
    await page.goto(`http://127.0.0.1:${port}/?action=${action}`);
    await page.evaluate(([theme, mode, en]) => {
      const root = document.documentElement;
      root.dataset.designTheme = theme;
      root.dataset.mode = mode;
      root.lang = en ? "en" : "zh-CN";
    }, [theme, mode, en]);
    const opener = page.getByRole("button", { name: "Start confirmation", exact: true });
    const modal = page.locator(".eo-confirm-modal");
    const cancel = modal.locator("[value=cancel]");
    const approve = modal.locator("[value=confirm]");
    const verify = async writes => {
      await modal.waitFor({ state: "detached" });
      assert.equal(await page.evaluate(() => window.probe.writes), writes);
      assert.equal(await page.evaluate(() => window.probe.closes), 0);
      assert(await opener.evaluate(node => node === document.activeElement));
    };
    await opener.focus();
    await page.keyboard.press("Enter");
    await modal.waitFor();
    assert.equal(await approve.textContent(), theme === "vintage" ? en ? "Remove" : "移除" : en ? "Cancel task" : "替换");
    assert.equal(await modal.locator("p").textContent(), "Retain this detail: <fixture> 🐈");
    assert(await cancel.evaluate(node => node === document.activeElement));
    assert((await approve.boundingBox()).height >= 44);
    assert((await modal.boundingBox()).width <= 288);
    backgrounds.set(theme + mode, await modal.evaluate(node => getComputedStyle(node).backgroundColor));
    await page.evaluate(() => window.duplicate());
    assert.equal(await page.evaluate(() => window.probe.duplicate), false);
    await page.keyboard.press("Enter");
    await verify(0);
    await opener.click();
    await page.keyboard.press("Tab");
    assert(await approve.evaluate(node => node === document.activeElement));
    await page.keyboard.press("Escape");
    await verify(0);
    await opener.click();
    await page.touchscreen.tap(5, 5);
    await verify(0);
    await opener.click();
    await approve.click();
    await verify(1);
    assert.deepEqual(errors, []);
    await page.close();
  }
  assert.notEqual(backgrounds.get("spectrumlight"), backgrounds.get("spectrumdark"));
  assert.notEqual(backgrounds.get("vintagelight"), backgrounds.get("vintagedark"));
  console.log("PASS confirmation in Vintage/Spectrum light/dark at 320px; keyboard safe default, modal focus, Escape, touch backdrop, duplicate, focus restore, one approval.");
} finally {
  await browser?.close();
  await server.close();
  await fs.rm(directory, { recursive: true, force: true });
}
