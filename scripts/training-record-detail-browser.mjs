
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import {createServer} from "node:http";
import {createRequire} from "node:module";
const {chromium}=await import(process.env.EVAORBIT_PLAYWRIGHT_MODULE||"playwright");
const {build}=createRequire(createRequire(import.meta.url).resolve("vite/package.json"))("esbuild");
await fs.mkdir("tmp",{recursive:true});
const dir=await fs.mkdtemp(path.resolve("tmp/training-details-"));
const target=process.argv[2]||dir;
await fs.mkdir(target,{recursive:true});
const app=`
import React from "react";
import {createRoot} from "react-dom/client";
import "../../src/app/globals.css";
import "../../src/app/fonts.css";
import "../../src/app/vintage-theme.css";
import "../../src/app/spectrum-theme.css";
import {LocaleController} from "../../src/components/locale-controller";
import {HealthDataProvider} from "../../src/components/health-data-context";
import {TrainingSection} from "../../src/app/health/training-section";
import {PageNavigationProvider,PageNavigationSlot,usePageNavigationBack} from "../../src/components/page-navigation-heading";
const base={id:10,course:"上肢跟练＋低冲击有氧",teacher:"",notes:"先完成上肢训练，再做低冲击有氧。",bodyParts:["手臂"],trainingType:"mixed",durationMinutes:47,occurredAt:"2026-12-16T10:30:00Z",occurredHasExplicitTime:true};
const detail={...base,sessionDetails:{workoutLogIds:[21,22],exercises:[],videos:[{url:"https://example.test/workout",title:"Eleni · 低冲击有氧",completed:true}]}};
const sourceA={...base,id:21,course:"",notes:"",trainingType:"strength",durationMinutes:20,workout:{metric:"workout",startAt:"2026-12-16T10:30:00Z",endAt:"2026-12-16T10:50:00Z",timeZone:"Asia/Shanghai",workout:{activityType:50,activityName:"traditionalStrengthTraining",durationSeconds:1200,activeEnergyKcal:74}}};
const sourceB={...base,id:22,course:"",notes:"",occurredAt:"2026-12-16T10:52:00Z",trainingType:"cardio",durationMinutes:27,workout:{metric:"workout",startAt:"2026-12-16T10:52:00Z",endAt:"2026-12-16T11:19:00Z",timeZone:"Asia/Shanghai",workout:{activityType:73,activityName:"mixedCardio",durationSeconds:1620,activeEnergyKcal:130}}};
const manual={...base,id:11,course:"垫上拉伸",notes:"",durationMinutes:10};
const past=[
 {...manual,id:31,course:"肩背放松",occurredAt:"2026-12-14T09:15:00Z",durationMinutes:15},
 {...manual,id:32,course:"核心与侧臀",occurredAt:"2026-12-11T07:10:00Z",durationMinutes:23},
 {...manual,id:33,course:"低冲击有氧",occurredAt:"2026-12-02T07:05:00Z",durationMinutes:32},
 {...manual,id:34,course:"全身灵活性练习",occurredAt:"2026-11-18T07:05:00Z",durationMinutes:20},
];
const read=async url=>{
 const q=new URL(url,"https://preview.test").searchParams;
 const mode=q.get("history");
 const data=mode==="days"?[...past,manual].map(row=>row.occurredAt.slice(0,10)).filter(day=>day.startsWith(q.get("month"))):
  mode==="day"?past.filter(row=>row.occurredAt.startsWith(q.get("date"))):
  mode==="recent"?past.slice(0,3):url.includes("plan")?null:[];
 return new Response(JSON.stringify(data));
};
function Bar(){const back=usePageNavigationBack();return <div className="fixture-header">{back&&<button className="icon-button subtle" aria-label="返回训练" onClick={back}>‹</button>}<PageNavigationSlot kind="title"/><PageNavigationSlot kind="actions"/></div>;}
function App(){return <LocaleController localOnly><PageNavigationProvider><HealthDataProvider Link={props=><a {...props}/>} read={read}><Bar/><main className="page health-page health-refined" data-view="training" style={{padding:"14px 19px 38px",margin:"0 auto"}}><TrainingSection initial={[detail,sourceA,sourceB,manual]} initialRecent={past.slice(0,2)} initialSuggestions={{exercises:[],teachers:[],courses:[],presets:[]}} initialFocused={location.search.includes("deep")?detail:undefined} initialPlan={null} today="2026-12-16"/></main></HealthDataProvider></PageNavigationProvider></LocaleController>;}
createRoot(document.getElementById("app")).render(<App/>);
`;
await fs.writeFile(path.join(dir,"fixture.tsx"),app);
await build({entryPoints:[path.join(dir,"fixture.tsx")],outfile:path.join(dir,"fixture.js"),bundle:true,format:"iife",platform:"browser",banner:{js:"var process={env:{},nextTick:queueMicrotask};"},jsx:"automatic",alias:{"@":path.resolve("src")},define:{"process.env.NODE_ENV":'"production"',"process.env.EVAORBIT_TIME_ZONE":'"Asia/Shanghai"'},loader:{".ttf":"file",".woff2":"file",".otf":"file"},external:["/fonts/*","/icons/*","/images/*","/ui/*","/textures/*","/eva-home-cat.png"],logLevel:"warning"});
const server=createServer(async(req,res)=>{
 const url=new URL(req.url,"http://fixture").pathname;
 if(url==="/"){res.setHeader("Content-Type","text/html;charset=utf-8");res.end('<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/fixture.css"><style>.fixture-header{position:sticky;top:0;z-index:1;display:flex;min-height:57px;align-items:center;gap:8px;padding:0 17px;background:var(--page-bg,var(--surface));}.fixture-header .page-navigation-actions{margin-inline-start:auto}.fixture-header button{font-size:20px}</style><div id="app"></div><script defer src="/fixture.js"></script>');return;}
 const served=url==="/fixture.js"||url==="/fixture.css";const staticFile=/^\/(fonts|icons|textures)\/[\w./-]+$/.test(url)&&!url.includes("..");
 if(!served&&!staticFile){res.writeHead(404).end();return;}
 try {res.setHeader("Content-Type",url.endsWith(".css")?"text/css":url.endsWith(".js")?"text/javascript":"application/octet-stream");res.end(await fs.readFile(path.join(served?dir:path.resolve("public"),url.slice(1))));}catch{res.writeHead(404).end();}
});
let browser;
try{
 await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
 const url="http://127.0.0.1:"+server.address().port;
 browser=await chromium.launch({channel:"chrome",headless:true});
 for(const [width,theme,mode] of [[402,"vintage","light"],[320,"spectrum","dark"]]){
   const context=await browser.newContext({viewport:{width,height:874},isMobile:true,hasTouch:true,colorScheme:mode});
   await context.addInitScript(({theme,mode})=>{
     localStorage.setItem("evaorbit.uiLanguage","zh"); document.addEventListener("DOMContentLoaded",()=>{document.documentElement.dataset.theme="eva"; document.documentElement.dataset.designTheme=theme; document.documentElement.dataset.mode=mode;},{once:true});
     window.heartReads=[];
     if(location.search.includes("web"))return;
     window.EvaOrbitNative={version:1,async call(method,params){
       if(method==="host.getInfo")return {ok:true,result:{methods:["healthkit.workoutHeartRate"]}};
       window.heartReads.push([method,params.trainingId]);
       if(params.trainingId===21)return {ok:true,result:{status:"unavailable"}};
       const points=Array.from({length:77},(_,i)=>({seconds:i*21,endSeconds:i*21,bpm:Math.round(91+38*Math.min(1,i/22)+16*Math.sin(i/6)**2+5*Math.sin(i*2.5)+4*Math.cos(i/20))}));
       return {ok:true,result:{status:"available",durationSeconds:1620,averageBpm:129,maximumBpm:153,points,zones:[{index:0,seconds:342,maximumBpm:115},{index:1,seconds:828,minimumBpm:115,maximumBpm:136},{index:2,seconds:420,minimumBpm:137,maximumBpm:149},{index:3,seconds:30,minimumBpm:150,maximumBpm:160},{index:4,seconds:0,minimumBpm:161}]}};
     }};
   },{theme,mode});
   const page=await context.newPage();page.setDefaultTimeout(4500);
   const errors=[];page.on("pageerror",e=>{errors.push(e.message);console.error(e.stack);});
   await page.goto(url);
   const row=page.getByRole("button",{name:/查看训练：上肢/});
   await row.click();
   const detail=page.getByRole("region",{name:"训练详情"});
   await detail.waitFor();
   assert.equal(await page.getByRole("dialog").count(),0);
   assert.deepEqual(await page.evaluate(()=>window.heartReads),[]);
   await detail.getByRole("button",{name:"读取心率",exact:true}).nth(1).click();
   await detail.getByText("129 bpm",{exact:true}).waitFor();
   await detail.getByText("13:48",{exact:true}).waitFor();
   assert.deepEqual(await page.evaluate(()=>window.heartReads),[["healthkit.workoutHeartRate",22]]);
   assert.equal(await detail.getByRole("img",{name:"本场心率曲线"}).count(),1);
   const geometry=await page.evaluate(()=>({view:innerWidth,width:document.documentElement.scrollWidth}));
   assert.equal(geometry.width,geometry.view);
   await page.screenshot({path:path.join(target,`training-detail-${theme}-${mode}.png`),fullPage:true,animations:"disabled"});
   await detail.getByRole("button",{name:"读取心率",exact:true}).click();
   await detail.getByText(/没有可读取的心率/).waitFor();
   await page.getByRole("button",{name:"编辑",exact:true}).click();
   const editor=page.getByRole("dialog");
   await editor.waitFor();
   assert.equal(await editor.getByRole("button",{name:"读取心率",exact:true}).count(),0);
   await page.keyboard.press("Escape");await editor.waitFor({state:"hidden"});
   await detail.getByText("129 bpm",{exact:true}).waitFor();
   await page.getByRole("button",{name:"返回训练",exact:true}).click();
   await row.waitFor();
   assert.equal(await row.evaluate(el=>document.activeElement===el),true);
   await page.getByRole("button",{name:"查看训练：垫上拉伸",exact:true}).click();
   await detail.getByRole("heading",{name:"垫上拉伸"}).waitFor();
   assert.equal(await detail.getByRole("heading",{name:"心率",exact:true}).count(),0);
   assert.equal(await page.getByRole("dialog").count(),0);
   await page.getByRole("button",{name:"返回训练",exact:true}).click();
   const history=page.getByRole("region",{name:"训练历史",exact:true});
   const historyRows=history.getByRole("button",{name:/^查看训练：/});
   await historyRows.nth(2).waitFor();
   assert.equal(await historyRows.count(),3);
   assert.equal(await history.locator(".training-log-list").count(),1);
   assert.match(await historyRows.first().innerText(),/12月14日 · 17:15/);
   await history.getByRole("button",{name:"查看训练：低冲击有氧",exact:true}).waitFor();
   const todayRow=page.getByRole("button",{name:"查看训练：垫上拉伸",exact:true});
   await todayRow.waitFor();
   assert.doesNotMatch(await todayRow.innerText(),/手动记录|Apple 健康/);
   assert.doesNotMatch(await historyRows.first().innerText(),/手动记录|Apple 健康/);
   if(width===402){await page.screenshot({path:path.join(target,"training-history-default.png"),fullPage:true,animations:"disabled"});await history.screenshot({path:path.join(target,"training-history-panel.png"),animations:"disabled"});}
   await history.getByRole("button",{name:"选择训练日期",exact:true}).click();
   const calendar=page.getByRole("dialog",{name:"选择训练日期",exact:true});
   await calendar.getByRole("button",{name:/2026年12月14日，有训练记录/}).waitFor();
   await calendar.getByRole("button",{name:"上个月",exact:true}).click();
   const older=calendar.getByRole("button",{name:/2026年11月18日，有训练记录/});
   await older.waitFor();
   assert.equal(await calendar.getByRole("button",{name:/2026年11月17日，有训练记录/}).count(),0);
   if(width===402)await page.screenshot({path:path.join(target,"training-history-calendar.png"),animations:"disabled"});
   await older.click();
   await calendar.waitFor({state:"hidden"});
   const archived=history.getByRole("button",{name:"查看训练：全身灵活性练习",exact:true});
   await archived.waitFor(); await todayRow.waitFor();
   assert.equal(await historyRows.count(),1);
   if(width===402)await page.screenshot({path:path.join(target,"training-history-selected.png"),fullPage:true,animations:"disabled"});
   await archived.click();
   await detail.getByRole("heading",{name:"全身灵活性练习"}).waitFor();
   await page.getByRole("button",{name:"返回训练",exact:true}).click();
   await archived.waitFor();
   await history.getByRole("button",{name:/^更改训练日期/}).click();
   await calendar.getByRole("button",{name:"2026年11月17日",exact:true}).click();
   await history.getByText("这天没有训练记录。",{exact:true}).waitFor(); await todayRow.waitFor();
   await history.getByRole("button",{name:"清除训练日期",exact:true}).click();
   await historyRows.nth(2).waitFor();assert.equal(await historyRows.count(),3);
   await page.goto(url+"?deep&web");
   await detail.getByText(/心率可在 iPhone App/).first().waitFor();
   assert.deepEqual(await page.evaluate(()=>window.heartReads),[]);
   assert.deepEqual(errors,[]);
   await context.close();
 }
 console.log("PASS mobile detail, segment isolation, native read-on-demand, missing/web states, edit and focus restoration",target);
}finally{await browser?.close();server.closeAllConnections();if(server.listening)await new Promise(resolve=>server.close(resolve));}
