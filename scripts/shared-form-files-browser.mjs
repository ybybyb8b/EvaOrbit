import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { createServer } from "vite";
import { freeLocalPort } from "./local-navigation-browser.mjs";

const {chromium}=await import(process.env.EVAORBIT_PLAYWRIGHT_MODULE||"playwright");
await fs.mkdir("tmp",{recursive:true});
const fixture=await fs.mkdtemp(path.resolve("tmp/shared-form-files-"));
await fs.writeFile(path.join(fixture,"index.html"),'<meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script type="module" src="/main.tsx"></script>');
await fs.writeFile(path.join(fixture,"exifr.ts"), 'export default {parse: async file=>({DateTimeOriginal:file.name.slice(0,10)})};');
await fs.writeFile(path.join(fixture,"main.tsx"),`
import {useState} from "react";
import {createRoot} from "react-dom/client";
import {MemoryEditor} from "@/app/days/memory-editor";
import {FileSelectField} from "@/components/file-select-field";
import {BusinessRequestContext} from "@/components/business-request-context";
import "@/app/globals.css";
function FileFixture(){const [files,setFiles]=useState([]);return <FileSelectField label="备份附件" files={files} multiple accept=".json" onSelect={setFiles}/>;}
const read=async(_,init)=>{if(init?.method){window.saved=JSON.parse(init.body);return Response.json({ok:true});}return Response.json([{id:1,title:"测试",date:"2026-12-01"}]);};
createRoot(document.getElementById("root")).render(location.search?<FileFixture/>:<BusinessRequestContext.Provider value={read}><MemoryEditor eventId={1} initialDate="2026-12-01" onClose={()=>{}}/></BusinessRequestContext.Provider>);
`);
const port=await freeLocalPort();
const server=await createServer({configFile:false,root:fixture,define:{"process.env":"{}"},resolve:{alias:{"@":path.resolve("src"),"exifr":path.join(fixture,"exifr.ts")}},esbuild:{jsx:"automatic"},server:{host:"127.0.0.1",port,strictPort:true,fs:{allow:[process.cwd()]}}});
let browser;
try{
 await server.listen();
 browser=await chromium.launch({headless:true,...(process.env.EVAORBIT_BROWSER_EXECUTABLE?{executablePath:process.env.EVAORBIT_BROWSER_EXECUTABLE}:{channel:"chrome"})});
 const page=await browser.newPage({viewport:{width:402,height:874},isMobile:true,hasTouch:true});
 page.on("pageerror",error=>console.error(error));page.setDefaultTimeout(8000);
 const home=`http://127.0.0.1:${port}`;
 await page.goto(home);
 await page.locator("[data-date-trigger]").tap();
 await page.getByRole("button",{name:"2026-12-02",exact:true}).tap();
 await page.locator(".eo-select-dropdown[data-large-panel]").waitFor({state:"hidden"});
 const valid=await page.evaluate(()=>document.createElement("canvas").toDataURL("image/png").split(",")[1]);
 const files=[
  {name:"2026-12-04-a.png",mimeType:"image/png",buffer:Buffer.from(valid,"base64")},
  {name:"broken.heic",mimeType:"image/heic",buffer:Buffer.from("not an image")},
  {name:"2026-12-05-b.png",mimeType:"image/png",buffer:Buffer.from(valid,"base64")},
 ];
 await page.locator('input[type="file"]').setInputFiles(files);
 await page.getByText(/无法处理：broken.heic/).waitFor();
 assert.equal(await page.getByRole("button",{name:/移除第/}).count(),2);
 await page.getByRole("button",{name:"按拍摄日期分开",exact:true}).tap();
 await page.getByRole("button",{name:"合成一条",exact:true}).tap();
 assert.match(await page.locator("[data-date-trigger]").innerText(),/2026\/12\/02/);
 await page.getByRole("button",{name:"保存",exact:true}).tap();
 const saved=await page.evaluate(()=>window.saved);
 assert.equal(saved[0].date,"2026-12-02");
 assert.equal(saved[0].photos.length,2);
 await page.goto(home+"/?files");
 await page.locator('input[type="file"]').setInputFiles(["a","b"].map(name=>({name:`${name}.json`,mimeType:"application/json",buffer:Buffer.from("{}")})));
 await page.getByRole("button",{name:"移除 a.json"}).tap();
 await page.getByText("b.json",{exact:true}).waitFor();
 assert.equal(await page.getByText("a.json",{exact:true}).count(),0);
 await page.getByRole("button",{name:"清除选择"}).tap();
 await page.getByText("尚未选择文件").waitFor();
 console.log("Partial image failure keeps valid files; split/merge preserves chosen date; file removal and clear work.");
}finally{await browser?.close();await server.close();await fs.rm(fixture,{recursive:true,force:true});}
