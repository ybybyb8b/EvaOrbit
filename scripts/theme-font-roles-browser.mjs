
import assert from "node:assert/strict";
import { createReadStream, existsSync } from "node:fs";
import { createServer } from "node:http";
import path from "node:path";
import { chromium } from "playwright";

const sheets = [
  "src/app/globals.css", "src/app/fonts.css", "src/app/memo/echo.module.css",
  "src/app/media/media-exhibit.css", "src/app/memo/graph/graph.module.css",
  "src/components/theme-font-settings.module.css",
];
const html = '<!doctype html><meta charset="utf-8"><script src="/public/theme-init.js"></script>' +
  sheets.map(sheet => '<link rel="stylesheet" href="/'+sheet+'">').join("") +
  `<main class="home-page">
    <header class="home-masthead"><h1 id="greeting">Hello 中文</h1><button data-home-weather-trigger><strong id="weather">Clear 中文</strong></button></header>
    <div class="vintage-task-title"><strong id="task">Task 中文</strong></div>
    <div class="section-heading"><h2 id="section">Health 中文</h2></div><div class="meal-reminder-settings"><h2 id="meal">Reminder 中文</h2></div>
    <h1 id="title" class="compact-page-title">Days 中文</h1>
    <article class="echo"><p id="memo">Memo 中文</p></article>
    <div class="media-page media-exhibit-page"><div class="media-poster-copy" id="poster">Film 中文</div></div>
    <div class="factStatement" id="fact">Graph 中文</div>
    <div class="homeFields"><label><span>Font</span><select id="settings"><option>Font 中文</option></select></label></div>
    <div id="edit" contenteditable="true">Edit 中文</div>
  </main>`;
const server = createServer((req, res) => {
  const pathname = new URL(req.url, "http://localhost").pathname.slice(1);
  if (!pathname) { res.setHeader("Content-Type", "text/html; charset=utf-8"); res.end(html); return; }
  if (!/^(?:public\/theme-init\.js|src\/(?:app|components)\/[\w./-]+\.(?:css|otf|ttf|woff2))$/.test(pathname) ||
      pathname.split("/").includes("..") || !existsSync(path.resolve(pathname))) { res.writeHead(404).end(); return; }
  const mime = { css:"text/css", js:"application/javascript", ttf:"font/ttf", otf:"font/otf", woff2:"font/woff2" }[pathname.split(".").at(-1)];
  res.setHeader("Content-Type", mime); createReadStream(path.resolve(pathname)).pipe(res);
});
await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
let browser;
try {
  browser = await chromium.launch({ channel:"chrome", headless:true });
  const page = await browser.newPage({ viewport:{width:390,height:900} });
  const url = "http://127.0.0.1:" + server.address().port;
  await page.goto(url);
  // Same saved profile survives a real reload; header can override only two role tokens.
  const checks = [["vintage","light","chiron","polyamine"],["spectrum","dark","lxgw","nunito"]];
  for (const [theme,mode,zh,en] of checks) {
    await page.evaluate(([theme,mode,zh,en])=>{
      localStorage.setItem("evaorbit.localDesignTheme",theme);
      localStorage.setItem("evaorbit.appearanceMode",mode);
      localStorage.setItem("evaorbit.themeFonts.v1",JSON.stringify({[theme]:{body:{chineseFont:zh,englishFont:en},home:{englishFont:"cormorant"},customHome:true}}));
    },[theme,mode,zh,en]);
    await page.reload();
    await page.evaluate(()=>document.fonts.ready);
    const families = await page.evaluate(()=>Object.fromEntries(["greeting","weather","task","section","meal","title","memo","poster","fact","settings","edit"].map(id=>[id,getComputedStyle(document.getElementById(id)).fontFamily])));
    const zhFamily=zh==="chiron"?"EO Chiron GoRound":"EO LXGW";
    const enFamily=en==="polyamine"?"EO Polyamine":"EO Nunito";
    for (const [id,family] of Object.entries(families)) {
      assert(family.startsWith('"'+(["greeting","weather"].includes(id)?"Cormorant Garamond":enFamily)+'"'), `${theme} ${id}: ${family}`);
      assert(family.includes(zhFamily),`${theme} ${id}: ${family}`);
    }
    const cdp=await page.context().newCDPSession(page);
    await cdp.send("DOM.enable");await cdp.send("CSS.enable");
    const {root}=await cdp.send("DOM.getDocument");
    for (const selector of ["#greeting","#task","#memo","#poster"]) {
      const {nodeId}=await cdp.send("DOM.querySelector",{nodeId:root.nodeId,selector});
      const {fonts}=await cdp.send("CSS.getPlatformFontsForNode",{nodeId});
      assert(fonts.filter(font=>font.isCustomFont && font.glyphCount).length>=2,JSON.stringify({theme,selector,fonts}));
    }
    await cdp.detach();
  }
  console.log("PASS: Vintage/Spectrum font profiles, Home override isolation, shared roles, and actual Latin/CJK glyph faces");
} finally { await browser?.close(); server.close(); }
