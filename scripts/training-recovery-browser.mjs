import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { createServer } from "node:http";
import { createRequire } from "node:module";

const { chromium }=await import(process.env.EVAORBIT_PLAYWRIGHT_MODULE || "playwright");
const { build }=createRequire(createRequire(import.meta.url).resolve("vite/package.json"))("esbuild");
await fs.mkdir("tmp",{recursive:true});
const dir=await fs.mkdtemp(path.resolve("tmp/training-recovery-"));
const app=`
import {createRoot} from "react-dom/client";
import "../../src/app/globals.css";
import "../../src/app/fonts.css";
import "../../src/app/vintage-theme.css";
import "../../src/app/spectrum-theme.css";
import {LocaleController} from "../../src/components/locale-controller";
import {HealthDataProvider} from "../../src/components/health-data-context";
import {TrainingSection} from "../../src/app/health/training-section";
const library=[{id:7,kind:"course",name:"Anna 上肢跟练",course:{trainingType:"strength",bodyParts:["手臂"],durationMinutes:22,teacher:"Anna",notes:"",exercises:[],videos:[{url:"https://www.bilibili.com/video/BV1iz421m79N/"}],videoEntry:true}}];
const suggestions={teachers:[],courses:[],presets:[]};
const day={id:"c",name:"核心与臀部",trainingType:"strength",bodyParts:["核心"],durationMinutes:25,courseName:"",content:"",videoUrls:[]};
const plan={name:"训练计划",currentDayId:"c",days:[{...day,id:"a",name:"上肢与背部"},{...day,id:"b",name:"低冲击有氧"},day],version:1};
const q=new URLSearchParams(location.search);
let logs=q.has("done")?[{id:42,course:"低冲击有氧",teacher:"",notes:"",trainingType:"cardio",bodyParts:["全身"],durationMinutes:30,planCompleted:true,occurredAt:"2026-12-17T08:00:00+08:00",occurredHasExplicitTime:true}]:[];
if(q.has("apple"))logs=[{id:9,course:"Apple Watch 导入",teacher:"",notes:"",trainingType:"cardio",bodyParts:["全身"],durationMinutes:10,occurredAt:"2026-12-17T08:00:00+08:00",occurredHasExplicitTime:true,workout:{metric:"workout",workout:{activityType:73,activityName:"mixedCardio"}}}];
window.writes=[];window.mode=q.get("mode");
const read=async(url,init)=>{
  const method=init?.method || "GET";
  if(method!=="GET"){const payload=JSON.parse(init.body);window.writes.push({url,method,payload});logs=[{...payload,id:100}];return Response.json(logs[0]);}
  if(url.startsWith("/api/health/periods?trainingMode"))return Response.json({today:"2026-12-17",mode:window.mode});
  if(url.startsWith("/api/health/training/library"))return Response.json(library);
  if(url.startsWith("/api/health/training/suggestions"))return Response.json(suggestions);
  if(url.startsWith("/api/health/training/plan"))return Response.json(plan);
  return Response.json(logs);
};
createRoot(document.getElementById("app")).render(<LocaleController localOnly><HealthDataProvider read={read} Link={props=><a {...props}/>}><main className="page health-page health-refined" data-view="training"><TrainingSection initial={logs} initialRecent={[]} initialSuggestions={suggestions} initialPlan={plan} today="2026-12-17" recoveryMode={q.get("mode")}/></main></HealthDataProvider></LocaleController>);
`;
await fs.writeFile(path.join(dir,"fixture.tsx"),app);
await build({entryPoints:[path.join(dir,"fixture.tsx")],outfile:path.join(dir,"fixture.js"),bundle:true,format:"iife",platform:"browser",banner:{js:"var process={env:{},nextTick:queueMicrotask};"},jsx:"automatic",alias:{"@":path.resolve("src")},define:{"process.env.NODE_ENV":'"production"',"process.env.EVAORBIT_TIME_ZONE":'"Asia/Shanghai"'},loader:{".ttf":"file",".woff2":"file",".otf":"file"},external:["/fonts/*","/icons/*","/images/*","/ui/*","/textures/*","/eva-home-cat.png"],logLevel:"warning"});
const server=createServer(async(req,res)=>{
  const url=new URL(req.url,"http://fixture").pathname;
  if(url==="/"){res.setHeader("Content-Type","text/html;charset=utf-8");return res.end('<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/fixture.css"><div id="app"></div><script defer src="/fixture.js"></script>');}
  const built=url==="/fixture.js"||url==="/fixture.css";const asset=/^\/(fonts|icons|textures)\/[\w./-]+$/.test(url)&&!url.includes("..");
  if(!built&&!asset)return res.writeHead(404).end();
  try{if(built)res.setHeader("Content-Type",url.endsWith(".css")?"text/css":"application/javascript");res.end(await fs.readFile(path.join(built?dir:path.resolve("public"),url.slice(1))));}catch{res.writeHead(404).end();}
});
let browser;
try{
  await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
  const base="http://127.0.0.1:"+server.address().port;
  browser=await chromium.launch({channel:"chrome",headless:true});
  for(const [width,theme,mode] of [[320,"spectrum","dark"],[402,"vintage","light"]]){
    const context=await browser.newContext({viewport:{width,height:874},isMobile:true,hasTouch:true,colorScheme:mode});
    await context.addInitScript(({theme,mode})=>{
      localStorage.setItem("evaorbit.uiLanguage","zh");
      document.addEventListener("DOMContentLoaded",()=>{document.documentElement.dataset.designTheme=theme;document.documentElement.dataset.mode=mode},{once:true});
    },{theme,mode});
    const page=await context.newPage();
    page.setDefaultTimeout(5000);
    const errors=[];page.on("pageerror",error=>{errors.push(String(error));console.error(error.stack);});
    await page.goto(base+"?mode=rest");
    const card=page.getByRole("article",{name:"训练循环"});
    const switcher=card.getByRole("button",{name:"切换经期课表",exact:true});
    await card.getByRole("button",{name:"Day 3"}).waitFor();
    assert.equal(await switcher.getAttribute("aria-pressed"),"false");
    assert.equal(await page.getByRole("button",{name:"记录：Anna 手臂"}).count(),0);
    await card.screenshot({path:path.join(dir,"training-regular-"+theme+".png"),animations:"disabled"});
    const before=await switcher.boundingBox();await switcher.tap();
    assert.equal(await switcher.getAttribute("aria-pressed"),"true");
    const after=await switcher.boundingBox();assert.equal(after.x,before.x,"the schedule toggle should stay in place");
    assert.equal(await card.getByRole("button",{name:"Day 3"}).count(),0);
    await page.getByRole("link",{name:"播放：Anna 手臂"}).waitFor();
    assert.equal(await page.getByRole("link",{name:"播放：Anna 手臂"}).getAttribute("rel"),"noopener noreferrer");
    assert.equal(await card.getByRole("link",{name:"播放：Jo 日常恢复"}).getAttribute("href"),"https://www.bilibili.com/video/BV1N34y1L7fg/");
    assert.equal(await card.getByRole("link",{name:"播放：Jo 低冲击踏步"}).getAttribute("href"),"https://www.bilibili.com/video/BV1iJcMzvESC/");
    assert.equal(await card.getByRole("link",{name:"播放：帕梅拉颈背拉伸"}).getAttribute("href"),"https://www.bilibili.com/video/BV1uf4y187x1/");
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
    await card.screenshot({path:path.join(dir,"training-recovery-"+theme+".png"),animations:"disabled"});
    await page.getByRole("button",{name:"记录：Anna 手臂"}).tap();
    const dialog=page.getByRole("dialog",{name:"记录临时训练"});await dialog.waitFor();
    await dialog.getByRole("checkbox",{name:"已跟练：Anna 上肢跟练"}).waitFor();
    assert.equal(await dialog.getByRole("spinbutton").inputValue(),"","estimated duration should not become actual duration");
    await dialog.getByRole("spinbutton").fill("19");
    await dialog.getByRole("button",{name:"保存训练"}).tap();
    await dialog.waitFor({state:"hidden"});
    const [write]=await page.evaluate(()=>window.writes);
    assert.deepEqual([write.method,write.url,write.payload.durationMinutes,write.payload.sessionDetails.plan],["POST","/api/health/training",19,null]);
    assert.equal(write.payload.sessionDetails.videos[0].libraryId,7);
    assert.equal(await page.evaluate(()=>window.writes.length),1);
    await page.getByRole("button",{name:/查看训练.*Anna/}).waitFor();

    await page.goto(base+"?mode=optional");
    await switcher.tap();
    await card.getByRole("button",{name:"记录：Anna 手臂"}).waitFor();
    await switcher.tap();
    await page.getByRole("button",{name:"Day 3"}).waitFor();
    assert.equal(await page.getByRole("button",{name:"Day 3"}).getAttribute("aria-current"),"step");
    assert.deepEqual(await page.evaluate(()=>window.writes),[]);

    await page.goto(base+"?mode=rest&apple");
    await page.getByRole("button",{name:/查看训练.*Apple Watch 导入/}).waitFor();
    await switcher.tap();
    await card.getByRole("button",{name:"记录：Anna 手臂"}).waitFor();
    assert.equal(await page.getByText("今日还没有训练记录。",{exact:true}).count(),0);
    await page.goto(base+"?mode=rest&done");
    await page.getByRole("button",{name:/查看训练.*低冲击有氧/}).waitFor();
    await switcher.tap();
    await card.getByRole("button",{name:"记录：Anna 手臂"}).waitFor();
    await page.getByRole("button",{name:/查看训练.*低冲击有氧/}).waitFor();
    await page.goto(base);
    await page.getByRole("heading",{name:"今日训练"}).waitFor();
    assert.equal(await switcher.getAttribute("aria-pressed"),"false");
    await page.evaluate(()=>{window.mode="rest";window.dispatchEvent(new Event("focus"));});
    await card.getByRole("button",{name:"Day 3"}).waitFor();
    await switcher.tap();
    await card.getByText("今天可以休息，想动一动就挑一项。",{exact:true}).waitFor();
    await page.evaluate(()=>{window.mode=null;window.dispatchEvent(new Event("focus"));});
    await card.getByText("按今天的状态挑一项就好。",{exact:true}).waitFor();
    assert.equal(await switcher.getAttribute("aria-pressed"),"true");
    assert.deepEqual(await page.evaluate(()=>window.writes),[]);
    assert.deepEqual(errors,[]);
    await context.close();
  }
  console.log("Training recovery mobile-browser checks passed; screenshots:",dir);
}finally{await browser?.close();await new Promise(resolve=>server.close(resolve));}
