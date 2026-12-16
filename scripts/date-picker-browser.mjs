import fs from "node:fs/promises";
import path from "node:path";
import assert from "node:assert/strict";
import {createServer} from "vite";
const pw=await import(process.env.EVAORBIT_PLAYWRIGHT_MODULE||"playwright");
const {chromium}=pw.default??pw;
import {freeLocalPort} from "./local-navigation-browser.mjs";
await fs.mkdir("tmp",{recursive:true});
const directory=await fs.mkdtemp(path.resolve("tmp/date-picker-browser-"));
const screenshots=process.env.EVAORBIT_DATE_SCREENSHOTS;
await fs.writeFile(path.join(directory,"index.html"),'<html><head><meta name="viewport" content="width=device-width,initial-scale=1"/></head><body><div id="root"></div><script type="module" src="/main.tsx"></script></body></html>');
await fs.writeFile(path.join(directory,"main.tsx"),`
import {useState} from 'react';import {createRoot} from 'react-dom/client';import {DatePicker,LunarDatePicker} from '@/components/date-picker';import '@/app/globals.css';
function App(){const [date,setDate]=useState("2026-12-15"),[lunar,setLunar]=useState({year:2025,month:6,day:1,leap:false});return <main style={{maxWidth:400,margin:"20px auto",padding:12}}><h1>日期</h1><div className="field"><span>回忆日期</span><DatePicker value={date} onValueChange={setDate} required shortcuts label="回忆日期" /></div><form onSubmit={e=>{e.preventDefault();window.saved=true;}}><div className="field"><span>农历生日</span><LunarDatePicker value={lunar} onValueChange={setLunar} defaultMode="entry" label="农历生日" /></div><button type="submit">保存测试</button></form></main>;}
createRoot(document.getElementById("root")).render(<App/>);
`);
const port=await freeLocalPort(),server=await createServer({configFile:false,define:{"process.env":JSON.stringify({})},root:directory,resolve:{alias:{"@":path.resolve("src")}},esbuild:{jsx:"automatic"},server:{host:"127.0.0.1",port,strictPort:true,fs:{allow:[process.cwd()]}}});
let browser;
try{
  await server.listen();
  browser=await chromium.launch({headless:true,...(process.env.EVAORBIT_BROWSER_EXECUTABLE?{executablePath:process.env.EVAORBIT_BROWSER_EXECUTABLE}:{channel:"chrome"})});
  for(const theme of ["vintage","spectrum"])for(const mode of ["light","dark"]){
    const p=await browser.newPage({viewport:{width:402,height:874},isMobile:true,hasTouch:true});
    p.setDefaultTimeout(6000);p.on("pageerror",e=>console.error(e));p.on("console",m=>{if(m.type()==="error")console.error(m.text());});
    await p.goto(`http://127.0.0.1:${port}`,{waitUntil:"domcontentloaded"});
    await p.evaluate(([theme,mode])=>Object.assign(document.documentElement.dataset,{theme:"default",designTheme:theme,mode}),[theme,mode]);
    const trigger=()=>p.getByRole("button",{name:/^回忆日期:/});
    await trigger().tap();
    assert(await p.getByRole("button",{name:"2026-12-15",exact:true}).isVisible());
    assert.equal(await p.getByRole("button",{name:"2026-12-15",exact:true}).getAttribute("aria-pressed"),"true");
    if(screenshots){await fs.mkdir(screenshots,{recursive:true});await p.screenshot({path:path.join(screenshots,`${theme}-${mode}.png`)});}
    await p.getByRole("button",{name:"跳到年月"}).tap();
    await p.getByLabel("年",{exact:true}).fill("1998");
    await p.getByRole("button",{name:"5月",exact:true}).tap();
    await p.getByRole("button",{name:"1998-05-24",exact:true}).tap();
    assert.match(await trigger().innerText(),/1998\/05\/24/);
    const lunar=p.getByRole("button",{name:/^农历生日:/});
    await lunar.tap();
    await p.getByRole("button",{name:"闰六月",exact:true}).tap();
    await p.locator("form").evaluate(form=>form.requestSubmit());
    assert.equal(await p.evaluate(()=>window.saved),undefined);
    assert.match(await p.getByRole("alert").innerText(),/请先确认/);
    if(screenshots)await p.screenshot({path:path.join(screenshots,`${theme}-${mode}-lunar.png`)});
    await p.getByRole("button",{name:"确定"}).tap();
    assert.match(await lunar.innerText(),/闰六月/);
    await p.close();
  }
}finally{await browser?.close();await server.close();await fs.rm(directory,{recursive:true,force:true});}
