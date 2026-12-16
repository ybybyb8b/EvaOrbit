import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { createServer } from "vite";
import { freeLocalPort } from "./local-navigation-browser.mjs";

const { chromium } = await import(process.env.EVAORBIT_PLAYWRIGHT_MODULE || "playwright");
await fs.mkdir("tmp",{recursive:true});
const directory=await fs.mkdtemp(path.resolve("tmp/date-time-browser-"));
const outputs=process.env.EVAORBIT_PICKER_SCREENSHOTS;
if (outputs) await fs.mkdir(outputs,{recursive:true});
await fs.writeFile(path.join(directory,"index.html"),'<html><meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script type="module" src="/main.tsx"></script></html>');
await fs.writeFile(path.join(directory,"main.tsx"),`
import {useState} from "react";
import {createRoot} from "react-dom/client";
import {FormSheet} from "@/components/form-sheet";
import {LocaleController} from "@/components/locale-controller";
import {DateTimeField,dateTimePayload} from "@/components/date-time-field";
import {DateCalendarFields} from "@/app/days/date-calendar-fields";
import "@/app/globals.css";

function Example(){
  const [value,setValue]=useState({date:"2026-12-15",time:""});
  const [birthday,setBirthday]=useState({date:"2025-07-25",calendar:"lunar",lunar:{year:2025,month:6,day:1,leap:true},recurrence:"yearly",category:"生日"});
  const birthdayMode=location.search.includes("birthday");
  return <FormSheet title={birthdayMode?"编辑生日":"记录日期和时间"} formId="preview" submitLabel="保存" onClose={()=>{}}>
    <form id="preview" style={{display:"grid",gap:14}} onSubmit={event=>{event.preventDefault();window.result=birthdayMode?birthday:dateTimePayload(value);}}>
      {birthdayMode?<DateCalendarFields value={birthday} onChange={patch=>setBirthday(current=>({...current,...patch}))}/>:
        <DateTimeField label="记录日期" timeLabel="记录时间" value={value} onChange={setValue} now={()=>"21:37"}/>}
    </form>
  </FormSheet>;
}
createRoot(document.getElementById("root")).render(<LocaleController localOnly defaults={{uiLanguage:"zh-CN"}}><Example/></LocaleController>);
`);
const port=await freeLocalPort();
const server=await createServer({configFile:false,root:directory,define:{"process.env":"{}"},resolve:{alias:{"@":path.resolve("src")}},esbuild:{jsx:"automatic"},server:{host:"127.0.0.1",port,strictPort:true,fs:{allow:[process.cwd()]}}});
let browser;
try {
  await server.listen();
  browser=await chromium.launch({headless:true,...(process.env.EVAORBIT_BROWSER_EXECUTABLE?{executablePath:process.env.EVAORBIT_BROWSER_EXECUTABLE}:{channel:"chrome"})});
  for(const [theme,mode] of [["vintage","light"],["vintage","dark"],["spectrum","light"],["spectrum","dark"]]){
    const context=await browser.newContext({viewport:{width:402,height:874},isMobile:true,hasTouch:true,timezoneId:"Asia/Shanghai",deviceScaleFactor:2});
    const page=await context.newPage();
    page.on("pageerror",error=>console.error(error));
    page.setDefaultTimeout(7500);
    await page.goto(`http://127.0.0.1:${port}`);
    await page.evaluate(([theme,mode])=>{Object.assign(document.documentElement.dataset,{theme:"default",designTheme:theme,mode});},[theme,mode]);
    const add=page.getByRole("button",{name:"添加时间",exact:true});
    const save=page.getByRole("button",{name:"保存",exact:true});
    await add.tap();
    const time=page.getByRole("textbox",{name:"记录时间",exact:true});
    assert.equal(await time.inputValue(),"21:37");
    const timeBox=await page.locator(".date-time-clock-row").boundingBox();
    const dateBox=await page.locator(".date-time-field > .field").first().locator("button:visible,summary:visible,input:visible").first().boundingBox();
    assert(Math.abs(timeBox.y-dateBox.y)<1 && Math.abs(timeBox.height-dateBox.height)<1, JSON.stringify({timeBox,dateBox}));
    const dateTrigger=page.locator(".date-time-field > .field").first().getByRole("button").first();
    const formGeometry = () => page.locator(".form-sheet-panel").evaluate(panel => ({
      height:panel.getBoundingClientRect().height,
      top:panel.getBoundingClientRect().top,
      control:panel.querySelector("[data-date-trigger]").getBoundingClientRect().top,
      scroll:panel.querySelector(".form-sheet-body").scrollTop,
      footer:panel.querySelector(".form-sheet-footer").getBoundingClientRect().top,
    }));
    await page.locator('.form-sheet-layer[data-state="open"]').waitFor();
    await page.waitForTimeout(220);
    const before = await formGeometry();
    await dateTrigger.tap();
    const popup=page.locator("[data-date-panel]:visible");
    await popup.last().waitFor();
    const floating=page.locator(".eo-select-dropdown[data-large-panel]:visible");
    await floating.waitFor();
    assert.equal(await floating.getAttribute("data-placement"),"above");
    assert.deepEqual(await formGeometry(),before,"opening the popup must not move or resize the form");
    const topClip=async()=>{
      const b=await floating.boundingBox();
      return {x:0,y:Math.max(0,Math.floor(b.y)-12),width:402,height:874-Math.max(0,Math.floor(b.y)-12)};
    };
    if(outputs) await page.screenshot({clip:await topClip(),path:path.join(outputs,`EvaOrbit-${theme}-${mode}-浮起月历.png`),animations:"disabled"});
    await page.evaluate(()=>{
      const v=window.visualViewport;
      for(const [key,value] of Object.entries({height:310,offsetTop:150,width:402,offsetLeft:0}))Object.defineProperty(v,key,{value,configurable:true});
      v.dispatchEvent(new Event("resize"));
    });
    await page.locator('.eo-select-dropdown[data-placement="center"]').waitFor();
    const compact=await floating.boundingBox();
    assert(compact.y>=150&&compact.y+compact.height<=461,JSON.stringify(compact));
    await page.locator("[data-date-trigger]").first().press("Escape");
    await floating.waitFor({state:"hidden"});
    await page.evaluate(()=>{const v=window.visualViewport;for(const key of ["height","offsetTop","width","offsetLeft"])delete v[key];v.dispatchEvent(new Event("resize"));});
    await page.waitForTimeout(120);
    assert.deepEqual(await formGeometry(),before,"closing must leave the form where it started");
    await time.fill("1937");
    assert.equal(await time.inputValue(),"19:37");
    await time.fill("1977");
    await save.tap();
    assert.equal(await page.evaluate(()=>window.result),undefined,"invalid minute must not submit");
    await time.fill("2037");
    await save.tap();
    assert.deepEqual(await page.evaluate(()=>window.result),{value:"2026-12-15T12:37:00.000Z",hasExplicitTime:true});
    await page.getByRole("button",{name:"移除记录时间"}).tap();
    await add.waitFor();
    await save.tap();
    assert.deepEqual(await page.evaluate(()=>window.result),{value:"2026-12-15T04:00:00.000Z",hasExplicitTime:false});
    await add.tap();
    if(outputs) await page.locator(".form-sheet-panel").screenshot({path:path.join(outputs,`EvaOrbit-${theme}-${mode}-时分.png`),animations:"disabled"});
    await page.goto(`http://127.0.0.1:${port}/?birthday`);
    await page.evaluate(([theme,mode])=>Object.assign(document.documentElement.dataset,{theme:"default",designTheme:theme,mode}),[theme,mode]);
    await page.locator("[data-date-trigger]").first().tap();
    await page.getByRole("button",{name:"闰六月",exact:true}).waitFor();
    assert.equal(await page.getByRole("button",{name:"闰六月",exact:true}).getAttribute("aria-pressed"),"true");
    if(outputs) await page.screenshot({clip:await topClip(),path:path.join(outputs,`EvaOrbit-${theme}-${mode}-浮起农历.png`),animations:"disabled"});
    await context.close();
  }
  const legacy = await browser.newContext({viewport:{width:402,height:874},isMobile:true,hasTouch:true});
  await legacy.addInitScript(()=>Object.defineProperty(HTMLElement.prototype,"showPopover",{value:undefined,configurable:true}));
  const oldPage=await legacy.newPage();
  await oldPage.goto(`http://127.0.0.1:${port}`);
  const oldPanel=oldPage.locator(".form-sheet-panel");
  await oldPage.locator('.form-sheet-layer[data-state="open"]').waitFor();
  await oldPage.waitForTimeout(220);
  const oldHeight=(await oldPanel.boundingBox()).height;
  await oldPage.locator("[data-date-trigger]").tap();
  const oldPopup=oldPage.locator("dialog.eo-select-dropdown[open]");
  await oldPopup.waitFor();
  assert.equal((await oldPanel.boundingBox()).height,oldHeight,"older browsers must not fall back to inline reflow");
  await oldPage.getByRole("button",{name:"2026-12-12",exact:true}).tap();
  await oldPopup.waitFor({state:"hidden"});
  assert.match(await oldPage.locator("[data-date-trigger]").innerText(),/2026\/12\/12/);
  await legacy.close();
  console.log("Date and time: four themes/modes; pixel alignment, calendar panel, now, 24-hour entry, invalid-minute validation, submit and clear.");
} finally {await browser?.close();await server.close();await fs.rm(directory,{recursive:true,force:true});}
