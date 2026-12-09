// Shared Health components and styles; all browser requests use synthetic fixtures.
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import {createServer} from "node:http";
import {createRequire} from "node:module";
const resolveVite = createRequire(createRequire(import.meta.url).resolve("vite/package.json"));
const {build}=resolveVite("esbuild");
const {chromium}=await import(process.env.EVAORBIT_PLAYWRIGHT_MODULE||"playwright");
const directory=await fs.mkdtemp(path.resolve("tmp/training-library-qa-"));
const output=process.argv[2]??path.join(directory,"training-library.png");
const fixture = `
import React,{useState} from "react";
import "../../src/app/globals.css";
import "../../src/app/fonts.css";
import "../../src/app/vintage-theme.css";
import "../../src/app/spectrum-theme.css";
import {createRoot} from "react-dom/client";
import {LocaleController} from "../../src/components/locale-controller";
import {HealthDataProvider} from "../../src/components/health-data-context";
import {TrainingLibraryManager} from "../../src/app/health/training-library";
import {TrainingLogEditor} from "../../src/app/health/training-log-editor";
import {TrainingPlanEditor} from "../../src/app/health/training-plan-editor";
import {trainingTemplate} from "../../src/lib/training-plan";
const suggestions={teachers:[],courses:[],presets:[],exercisePresets:[{name:"平板支撑",sets:3,target:"30 秒"}]};
function App(){
 const [view,setView]=useState("");
 const close=()=>setView("");
 return <LocaleController localOnly><HealthDataProvider read={fetch} Link={props=><a {...props}/>}><main className="page" style={{padding:16}}>
 <button type="button" onClick={()=>setView("library")}>打开训练库</button> <button type="button" onClick={()=>setView("log")}>临时训练</button> <button type="button" onClick={()=>setView("plan")}>查看计划</button>
 {view==="library"&&<TrainingLibraryManager suggestions={suggestions} onClose={close}/>}
 {view==="log"&&<TrainingLogEditor suggestions={suggestions} onClose={close} onSaved={()=>{}} initialDate="2026-12-09"/>}
 {view==="plan"&&<TrainingPlanEditor plan={{...trainingTemplate(),version:1,updatedAt:""}} suggestions={suggestions} onClose={close} onSaved={()=>{}}/>}
 </main></HealthDataProvider></LocaleController>;
}
createRoot(document.getElementById("root")!).render(<App/>);
`;
await fs.writeFile(path.join(directory,"fixture.tsx"),fixture);
await build({entryPoints:[path.join(directory,"fixture.tsx")],outfile:path.join(directory,"app.js"),bundle:true,format:"iife",platform:"browser",banner:{js:"var process={env:{},nextTick:queueMicrotask};"},jsx:"automatic",alias:{"@":path.resolve("src")},define:{"process.env.NODE_ENV":'"production"', "process.env.EVAORBIT_TIME_ZONE":'"Asia/Shanghai"'},loader:{".ttf":"file",".woff2":"file",".otf":"file"},assetNames:"fixture-assets/[name]-[hash]",external:["/fonts/*","/icons/*","/images/*","/ui/*","/textures/*","/eva-home-cat.png"],logLevel:"warning"});
const html='<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/app.css"><div id="root"></div><script defer src="/app.js"></script>';
const server=createServer(async(req,res)=>{
 const route=new URL(req.url??"/","http://localhost").pathname;
 if(route==="/"){res.setHeader("Content-Type","text/html; charset=utf-8");res.end(html);return;}
 const entry=route==="/app.js"||route==="/app.css"||route.startsWith("/fixture-assets/");
 const asset=route.startsWith("/fonts/")||route.startsWith("/icons/")||route.startsWith("/textures/")||route==="/eva-home-cat.png";
 if(!entry&&!asset){res.writeHead(404);res.end();return;}
 const root=entry?directory:path.resolve("public");
 const file=path.resolve(root,"."+route);
 if(!file.startsWith(root+path.sep)){res.writeHead(403);res.end();return;}
 try {
   res.setHeader("Content-Type",route.endsWith(".js")?"text/javascript":route.endsWith(".css")?"text/css":route.endsWith(".svg")?"image/svg+xml":route.endsWith(".png")?"image/png":"application/octet-stream");
   res.end(await fs.readFile(file));
 }catch{res.writeHead(404);res.end();}
});
let browser;
try {
 await new Promise((resolve,reject)=>{server.once("error",reject);server.listen(0,"127.0.0.1",resolve);});
 const {port}=server.address();
 console.log(JSON.stringify({directory,port}));
 browser=await chromium.launch({channel:"chrome",headless:true});
 const context=await browser.newContext({viewport:{width:402,height:874},isMobile:true,hasTouch:true});
 await context.addInitScript(()=>{ localStorage.setItem("evaorbit.uiLanguage","zh"); localStorage.setItem("evaorbit.appearanceMode","light"); localStorage.setItem("evaorbit.localDesignTheme","spectrum"); });
 const page=await context.newPage(); page.setDefaultTimeout(10000);
 const errors=[]; page.on("pageerror",error=>{errors.push(String(error));console.error(error.stack);});
 page.on("console",message=>{if(message.type()==="error")console.error(message.text())});
 const rows=[{id:1,kind:"course",name:"核心跟练",course:{trainingType:"strength",bodyParts:["核心"],durationMinutes:12,teacher:"Anna",notes:"一组短练习",exercises:[{id:"template-plank",name:"前臂平板支撑",sets:3,target:"30 秒"}],videos:[{url:"https://example.test/core",title:"跟练视频"}]}}];
 let lastLog,lastPlan, writes=0;
 await page.route("**/api/**",async route=>{
   const req=route.request(),url=new URL(req.url()),method=req.method();
   const json=value=>route.fulfill({json:value});
   if(url.pathname.endsWith("/suggestions"))return json({teachers:[],courses:[],presets:[]});
   if(url.pathname==="/api/health/training/library") {
     if(method==="GET")return json(rows);
     const index=rows.findIndex(row=>row.id===Number(url.searchParams.get("id")));
     writes++;
     if(method==="DELETE"){rows.splice(index,1);return json({deleted:true});}
     const item={...req.postDataJSON(),id:method==="POST"?2:rows[index].id};
     if(method==="POST")rows.push(item);else rows[index]=item;
     return json(item);
   }
   if(url.pathname==="/api/health/training"){lastLog=req.postDataJSON();return json({id:3});}
   if(url.pathname==="/api/health/training/plan"){lastPlan=req.postDataJSON();return json({...lastPlan,version:2});}
   return route.fulfill({status:404,json:{error:"Fixture only"}});
 });
 await page.goto("http://127.0.0.1:"+port,{waitUntil:"domcontentloaded"});
 const button=(name,scope=page)=>scope.getByRole("button",{name,exact:true});
 const dialog=page.locator(".form-sheet-panel");
 const dismiss=async()=>{ await page.locator(".form-sheet-header button").first().click(); await dialog.waitFor({state:"detached"}); };
 await button("打开训练库").click();
 await button("从训练历史存入").click();
 await button("平板支撑").click();
 await button("保存模板").click();
 await dialog.getByText("平板支撑",{exact:true}).waitFor();
 assert.equal(writes,1);
 await button("课程",dialog).click();
 const search=dialog.getByRole("searchbox",{name:"搜索训练库"});
 await search.fill("missing"); await dialog.getByText("找不到匹配的模板。").waitFor();
 await search.fill("Anna"); await dialog.getByText("核心跟练",{exact:true}).waitFor();
 await search.fill("");
 for(const mode of ["light","dark"]) {
   await page.locator("html").evaluate((node,mode)=>{node.dataset.designTheme="spectrum";node.dataset.mode=mode;},mode);
   await page.setViewportSize({width:320,height:874});
   assert(await dialog.evaluate(node=>node.scrollWidth<=node.clientWidth+1));
   assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
   await page.setViewportSize({width:402,height:874});
   await dialog.screenshot({path:output.replace(/\.png$/,"-"+mode+".png"),animations:"disabled"});
 }
 await dismiss();
 await button("临时训练").click(); await button("从训练库选",dialog).click();
 await button("课程",dialog).click(); await dialog.getByText("核心跟练",{exact:true}).click();
 const add=dialog.getByRole("button",{name:/^前臂平板支撑/});
 await add.click();
 await dialog.getByRole("spinbutton",{name:"组数",exact:true}).fill("2");
 await page.locator('button[form="training-log-form"]').click();
 await dialog.waitFor({state:"detached"});
 assert.equal(lastLog.course,"核心跟练");
 assert.equal(lastLog.durationMinutes,12);
 assert.equal(lastLog.sessionDetails.exercises[0].sets,2);
 assert.equal(lastLog.sessionDetails.videos[0].completed,false);
 assert.equal(lastLog.sessionDetails.plan,null);
 assert.equal(rows[0].course.exercises[0].sets,3);
 await button("查看计划").click(); await button("从训练库选",dialog).first().click();
 await button("课程",dialog).click(); await dialog.getByText("核心跟练",{exact:true}).click();
 await page.locator('button[form="training-plan-form"]').click();
 await dialog.waitFor({state:"detached"});
 assert.equal(lastPlan.currentDayId,"day-1");
 assert.equal(lastPlan.days[0].name,"上肢 + 核心");
 assert.equal(lastPlan.days[0].courseName,"核心跟练");
 assert.equal(lastPlan.days[0].exercises[0].sets,3);
 assert.equal(lastPlan.days[0].videoUrls[0],"https://example.test/core");
 assert.equal(writes,1);
 assert.deepEqual(errors,[]);
 console.log(JSON.stringify({pass:true,historyImport:true,search:true,temporaryTraining:true,plannedDay:true,copyIsolation:true,output}));
} catch(error) {
 console.error(error);
 process.exitCode=1;
} finally {
 await browser?.close();
 server.closeAllConnections();
 if(server.listening) await new Promise(resolve=>server.close(resolve));
}
