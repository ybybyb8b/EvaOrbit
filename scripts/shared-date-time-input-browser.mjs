import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import {createServer} from "vite";
import {freeLocalPort} from "./local-navigation-browser.mjs";

const {chromium}=await import(process.env.EVAORBIT_PLAYWRIGHT_MODULE||"playwright");
await fs.mkdir("tmp",{recursive:true});
const directory=await fs.mkdtemp(path.resolve("tmp/date-time-input-browser-"));
await fs.writeFile(path.join(directory,"index.html"),'<meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script type="module" src="/main.tsx"></script>');
await fs.writeFile(path.join(directory,"main.tsx"),`
import {useState} from "react";
import {createRoot} from "react-dom/client";
import {DateTimeInput} from "@/components/date-time-input";
import "@/app/globals.css";
window.probe={dates:[], applied:[], submitted:null};
function App(){
 const [date,setDate]=useState("2026-12-15"), [time,setTime]=useState("21:10");
 const [range,setRange]=useState("");
 return <main style={{margin:10,padding:8}}>
 <form aria-label="fixture" onSubmit={event=>{event.preventDefault(); window.probe.submitted=Object.fromEntries(new FormData(event.currentTarget));}}>
  <label className="field"><span>日程日期</span><DateTimeInput name="date" required type="date" min="2026-12-14" max="2026-12-20" value={date} onInput={event=>window.probe.dates.push(event.currentTarget.value)} onChange={event=>setDate(event.currentTarget.value)}/></label>
  <label className="field"><span>提醒时间</span><DateTimeInput name="time" required type="time" min="00:00" step={300} value={time} onChange={event=>setTime(event.target.value)}/></label>
  <label className="field"><span>范围终点</span><DateTimeInput name="range" type="datetime-local" ref={el=>el?.setCustomValidity(range && range < "2026-12-15T09:00" ? "Range order" : "")} value={range} onChange={event=>setRange(event.target.value)}/></label>
  <button type="submit">保存测试</button>
 </form>
 <label className="field"><span>稍后提醒</span><DateTimeInput type="datetime-local" defaultValue="2026-12-15T13:00" apply onChange={event=>window.probe.applied.push(event.target.value)} /></label>
 </main>;
}
createRoot(document.getElementById("root")).render(<App/>);
`);
const port=await freeLocalPort(),server=await createServer({configFile:false,define:{"process.env":"{}"},root:directory,resolve:{alias:{"@":path.resolve("src")}},esbuild:{jsx:"automatic"},server:{host:"127.0.0.1",port,strictPort:true,fs:{allow:[process.cwd()]}}});
let browser;
try{
 await server.listen();
 browser=await chromium.launch({headless:true,...(process.env.EVAORBIT_BROWSER_EXECUTABLE ? {executablePath:process.env.EVAORBIT_BROWSER_EXECUTABLE} : {channel:"chrome"})});
 for(const theme of ["vintage","spectrum"]) for(const mode of ["light","dark"]){
   const page=await browser.newPage({viewport:{width:320,height:690},hasTouch:true,isMobile:true});
   const errors=[];page.on("pageerror",error=>errors.push(String(error))); page.setDefaultTimeout(7000);
   await page.clock.setFixedTime(new Date("2026-12-15T09:00:00Z"));
   await page.goto("http://127.0.0.1:"+port,{waitUntil:"domcontentloaded",timeout:20000});
   await page.evaluate(([theme,mode])=>Object.assign(document.documentElement.dataset,{designTheme:theme,mode}),[theme,mode]);
   const date=page.locator("[data-date-time-input=date]");
   const time=page.locator("[data-date-time-input=time]");
   const range=page.locator("form [data-date-time-input=datetime-local]");
   const snooze=page.locator("main > label [data-date-time-input=datetime-local]");
   const save=page.getByRole("button",{name:"保存测试"});
   await date.locator("[data-date-trigger]").tap();
   assert(await page.getByRole("button",{name:"2026-12-13",exact:true}).isDisabled());
   await page.getByRole("button",{name:"2026-12-17",exact:true}).tap();
   await page.locator("[data-date-panel]").waitFor({state:"detached"});
   assert.deepEqual(await page.evaluate(()=>window.probe.dates),["2026-12-17"]);
   await time.locator("[data-time-entry]").fill("2160");
   await save.tap();
   assert.equal(await page.evaluate(()=>window.probe.submitted),null);
   await time.locator("[data-time-entry]").fill("2137");
   await save.tap();
   assert.equal(await page.evaluate(()=>window.probe.submitted),null,"legacy five minute step lost");
   await time.locator("[data-time-entry]").fill("2140");
   await save.tap();
   assert.deepEqual(await page.evaluate(()=>window.probe.submitted),{date:"2026-12-17",time:"21:40",range:""});
   await range.locator("[data-date-trigger]").tap();
   await page.getByRole("button",{name:"2026-12-15",exact:true}).tap();
   await page.locator("[data-date-panel]").waitFor({state:"detached"});
   await save.tap();
   assert(await range.getByRole("alert").isVisible(),"partial datetime must not submit as blank");
   await range.locator("[data-time-add]").tap();
   assert.match(await range.locator("[data-time-entry]").inputValue(),/^\d\d:\d\d$/);
   await range.locator("[data-time-entry]").fill("0815");
   await save.tap();
   assert.equal(await range.getByRole("alert").textContent(),"Range order");
   await range.getByRole("button",{name:/Remove time|清除时间/}).tap();
   assert.equal(await range.locator("[data-date-time-sink]").inputValue(),"");
   // A component that writes on change receives nothing before explicit Apply.
   await snooze.locator("[data-time-entry]").fill("1705");
   assert.deepEqual(await page.evaluate(()=>window.probe.applied),[]);
   await snooze.locator(".eva-date-time-apply").tap();
   assert.deepEqual(await page.evaluate(()=>window.probe.applied),["2026-12-15T17:05"]);
   assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
   assert.deepEqual(errors,[]);
   await page.close();
 }
 console.log("PASS date, time, validity, FormData, events and deferred snooze in both themes and modes at 320px.");
}finally{await browser?.close();await server.close();await fs.rm(directory,{recursive:true,force:true});}
