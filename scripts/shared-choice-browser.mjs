import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
const { chromium } = await import(process.env.EVAORBIT_PLAYWRIGHT_MODULE || "playwright");
import { createServer } from "vite";
import { freeLocalPort } from "./local-navigation-browser.mjs";

await fs.mkdir("tmp", {recursive: true});
const directory = await fs.mkdtemp(path.resolve("tmp/shared-choice-"));
await fs.writeFile(path.join(directory,"index.html"), '<meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script type="module" src="/main.tsx"></script>');
await fs.writeFile(path.join(directory,"main.tsx"), `
import React,{useState} from "react";
import {createRoot} from "react-dom/client";
import {ChoiceSelect} from "@/components/choice-select";
import {FormSheet} from "@/components/form-sheet";
import {LocaleController} from "@/components/locale-controller";
import {TrainingVideoList} from "@/app/health/training-video-picker";
import "@/app/globals.css";
function Probe(){
  const [part,setPart]=useState("");
  return <FormSheet title="Choices" formId="choices" onClose={()=>{}} submitLabel="Save">
    <form id="choices" onSubmit={e=>{e.preventDefault();window.saved=Object.fromEntries(new FormData(e.currentTarget));}}>
      <label className="field"><span>Training part</span><ChoiceSelect presentation="dropdown" name="part" required value={part} onChange={e=>setPart(e.target.value)}>
        <option value="">Choose a part</option><option value="core">Core</option><option value="legs" disabled>Legs</option>
      </ChoiceSelect></label>
      <label className="field"><span>Widget</span><ChoiceSelect presentation="dropdown" defaultValue="month" name="range">
        <option value="month">Month</option><option value="week">Week</option>
      </ChoiceSelect></label>
      <label className="field"><span>Year</span><ChoiceSelect name="year" defaultValue={1996}>
        {Array.from({length:60},(_,i)=><option key={i} value={1960+i}>{1960+i}</option>)}
      </ChoiceSelect></label>
      <button type="reset">Reset choices</button>
    </form>
  </FormSheet>;
}
createRoot(document.getElementById("root")).render(<LocaleController localOnly defaults={{uiLanguage:"en"}}>
  {location.search?<TrainingVideoList collection query="" onEdit={()=>{}} videos={[
    {title:"Core video",url:"https://example.com/core",group:"alice",teacher:"Alice",bodyParts:["核心"]},
    {title:"Leg video",url:"https://example.com/leg",group:"bob",teacher:"Bob",bodyParts:["腿"]},
  ]}/>:<Probe/>}
</LocaleController>);
`);
const port = await freeLocalPort();
const server = await createServer({configFile:false,root:directory,define:{"process.env": "{}"},resolve:{alias:{"@":path.resolve("src")}},esbuild:{jsx:"automatic"},server:{host:"127.0.0.1",port,strictPort:true,fs:{allow:[process.cwd()]}}});
let browser;
try {
  await server.listen();
  browser = await chromium.launch({headless:true,...(process.env.EVAORBIT_BROWSER_EXECUTABLE?{executablePath:process.env.EVAORBIT_BROWSER_EXECUTABLE}:{channel:"chrome"})});
  for (const theme of ["vintage","spectrum"]) {
    const context = await browser.newContext({viewport:{width:402,height:874},isMobile:true,hasTouch:true});
    const page=await context.newPage();
    page.on("pageerror",error=>console.error(error));
    page.on("console",message=>{if(message.type()==="error")console.error(message.text());});
    page.on("response",response=>{if(response.status()>=400)console.error(response.status(),response.url());});
    page.setDefaultTimeout(8500);
    await page.addInitScript(theme=>{document.addEventListener("DOMContentLoaded",()=>{document.documentElement.dataset.designTheme=theme;document.documentElement.dataset.mode="dark";},{once:true});},theme);
    await page.goto(`http://127.0.0.1:${port}`);
    const trigger = label=>page.locator(`summary[aria-label="${label}"]`);
    await trigger("Training part").waitFor();
    assert.equal(await page.locator("select:visible").count(),0,"browser select stays hidden");
    await page.getByRole("button",{name:"Save",exact:true}).tap();
    await page.getByRole("button",{name:"Core",exact:true}).waitFor();
    assert.equal(await page.getByRole("button",{name:"Legs",exact:true}).isDisabled(),true);
    await page.getByRole("button",{name:"Core",exact:true}).tap();
    assert.equal(await trigger("Training part").innerText(),"Core");
    await trigger("Widget").tap();
    await page.getByRole("button",{name:"Week",exact:true}).tap();
    assert.equal(await trigger("Widget").innerText(),"Week");
    await trigger("Year").tap();
    await page.getByRole("searchbox",{name:"Search Year"}).fill("1974");
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Enter");
    assert.equal(await trigger("Year").innerText(),"1974");
    await page.getByRole("button",{name:"Save",exact:true}).tap();
    assert.deepEqual(await page.evaluate(()=>window.saved),{part:"core",range:"week",year:"1974"});
    await page.getByRole("button",{name:"Reset choices"}).tap();
    await trigger("Widget").filter({hasText:"Month"}).waitFor();
    await trigger("Year").filter({hasText:"1996"}).waitFor();
    await page.goto(`http://127.0.0.1:${port}/?training`);
    await trigger("Training area").tap();
    await page.getByRole("button",{name:"Core",exact:true}).tap();
    assert.equal(await page.getByRole("button",{name:/Leg video/}).count(),0);
    assert.equal(await page.getByRole("button",{name:/Core video/}).count(),1);
    assert.equal(await page.locator("select:visible").count(),0);
    await context.close();
  }
  console.log("Shared choices: Vintage + Spectrum mobile; required, disabled, search/keyboard, submissions, reset and training video filters.");
} finally { await browser?.close(); await server.close(); await fs.rm(directory,{recursive:true,force:true}); }
