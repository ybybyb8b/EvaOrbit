
// Device-health samples are synthetic; the server serves this test bundle only.
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import {createServer} from "node:http";
import {createRequire} from "node:module";
const {chromium} = await import(process.env.EVAORBIT_PLAYWRIGHT_MODULE || "playwright");
const resolveVite = createRequire(createRequire(import.meta.url).resolve("vite/package.json"));
const {build} = resolveVite("esbuild");
await fs.mkdir("tmp",{recursive:true});
const dir = await fs.mkdtemp(path.resolve("tmp/workout-heart-test-"));
await fs.writeFile(path.join(dir,"fixture.tsx"),`
import React,{useState} from "react";
import {createRoot} from "react-dom/client";
import {LocaleController} from "../../src/components/locale-controller";
import {TrainingWorkoutHeartRate} from "../../src/app/health/training-workout-heart-rate";
function App(){
  const [id,setId]=useState(7);
  return <LocaleController localOnly><button onClick={()=>setId(8)}>Change record</button><TrainingWorkoutHeartRate trainingId={id}/></LocaleController>;
}
createRoot(document.getElementById("app")!).render(<App/>);
`);
await build({entryPoints:[path.join(dir,"fixture.tsx")],outfile:path.join(dir,"fixture.js"),bundle:true,format:"iife",platform:"browser",banner:{js:"var process={env:{},nextTick:queueMicrotask};"},jsx:"automatic",alias:{"@":path.resolve("src")},define:{"process.env.NODE_ENV":'"production"'}});
const server=createServer(async(req,res)=>{
  if(req.url.split("?",1)[0]==="/"){res.setHeader("Content-Type","text/html; charset=utf-8");res.end('<!doctype html><meta name="viewport" content="width=device-width"><div id="app"></div><script defer src="/fixture.js"></script>');return;}
  if(req.url==="/fixture.js" || req.url==="/fixture.css"){
    res.setHeader("Content-Type",req.url.endsWith(".js")?"text/javascript":"text/css");res.end(await fs.readFile(path.join(dir,req.url.slice(1))));return;
  }
  res.writeHead(404).end();
});
const errors=[];
let browser;
try {
  await new Promise((resolve,reject)=>{server.once("error",reject);server.listen(0,"127.0.0.1",resolve);});
  const url="http://127.0.0.1:"+server.address().port;
  browser=await chromium.launch({channel:"chrome",headless:true});
  const context=await browser.newContext({viewport:{width:320,height:720},isMobile:true,hasTouch:true});
  await context.addInitScript(()=>{
    localStorage.setItem("evaorbit.uiLanguage","zh");
    window.heartReads=[];
    const mode=location.search;
    if(mode.includes("no-host"))return;
    window.EvaOrbitNative={version:1,async call(method,params){
      if(method==="host.getInfo")return {ok:true,result:{methods:mode.includes("legacy")?["healthkit.getStatus"]:["healthkit.workoutHeartRate"]}};
      window.heartReads.push({method,params});
      if(params.trainingId===8 || mode.includes("empty"))return {ok:true,result:{status:"unavailable"}};
      if(mode.includes("error"))return {ok:false,error:{code:"health_unavailable",message:"Synthetic failure"}};
      const result={status:"available",durationSeconds:2000,averageBpm:128.4,maximumBpm:152.5,points:[
        {seconds:15,endSeconds:15,bpm:92},{seconds:28,endSeconds:31,bpm:104},{seconds:105,endSeconds:109,bpm:140}],
        ...(mode.includes("no-zones")?{}:{zones:[{index:0,seconds:303,maximumBpm:125},{index:1,seconds:960,minimumBpm:125,maximumBpm:138}]})};
      return {ok:true,result};
    }};
  });
  const page=await context.newPage();page.setDefaultTimeout(4500);page.on("pageerror",e=>{errors.push(e.message);console.error(e.stack);});
  for(const mode of ["no-host","legacy"]){
    await page.goto(url+"?"+mode);
    await page.getByRole("button",{name:"Change record"}).waitFor();
    assert.equal(await page.getByRole("button",{name:"查看心率"}).count(),0);
    assert.deepEqual(await page.evaluate(()=>window.heartReads),[]);
  }
  await page.goto(url);
  await page.getByRole("button",{name:"查看心率"}).waitFor();
  assert.deepEqual(await page.evaluate(()=>window.heartReads),[]);
  await page.getByRole("button",{name:"查看心率"}).click();
  await page.getByText("128 bpm",{exact:true}).waitFor();
  await page.getByText("153 bpm",{exact:true}).waitFor();
  await page.getByText("16:00",{exact:true}).waitFor();
  assert.equal(await page.getByRole("img",{name:"本场心率曲线"}).count(),1);
  const line=await page.getByRole("img",{name:"本场心率曲线"}).locator("path").getAttribute("d");
  assert.equal((line.match(/M/g)||[]).length,2,"the curve leaves a gap instead of connecting missing samples");
  assert.deepEqual(await page.evaluate(()=>window.heartReads),[{method:"healthkit.workoutHeartRate",params:{trainingId:7}}]);
  await page.getByRole("button",{name:"Change record"}).click();
  await page.getByRole("button",{name:"查看心率"}).waitFor();
  assert.equal(await page.getByText("128 bpm",{exact:true}).count(),0);
  await page.getByRole("button",{name:"查看心率"}).click();
  await page.getByText(/这场没有可读取的心率/).waitFor();
  await page.goto(url+"?no-zones");
  await page.getByRole("button",{name:"查看心率"}).click();
  await page.getByText("128 bpm",{exact:true}).waitFor();
  await page.getByText(/这场没有可读取的 Apple 健康区间用时/).waitFor();
  await page.goto(url+"?error");
  await page.getByRole("button",{name:"查看心率"}).click();
  await page.getByText(/这场心率暂时读不到/).waitFor();
  assert.deepEqual(errors,[]);
  console.log("PASS old and web Hosts, one-ID lookup, native zone display, chart gaps, no zones, missing data and record switching");
} finally {
  await browser?.close();
  server.closeAllConnections();
  if(server.listening)await new Promise(resolve=>server.close(resolve));
}
