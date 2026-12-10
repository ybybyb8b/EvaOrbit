// Shared Health components and styles; all browser requests use synthetic fixtures.
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import {createServer} from "node:http";
import {createRequire} from "node:module";
const resolveVite = createRequire(createRequire(import.meta.url).resolve("vite/package.json"));
const {build}=resolveVite("esbuild");
const {chromium,webkit}=await import(process.env.EVAORBIT_PLAYWRIGHT_MODULE||"playwright");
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
const suggestions={teachers:["Anna"],courses:["Pull day"],exercises:["Dumbbell row"],presets:[],exercisePresets:[{name:"平板支撑",sets:3,target:"30 秒"},{name:"肩部热身",sets:2,target:"15 秒",phase:"warmup"},{name:"哑铃划船",sets:3,target:"单侧 · 10 次",phase:"training"}]};
const history=[{id:71,course:"历史跟练",teacher:"历史教练",occurredAt:"2026-12-08T10:00:00Z",trainingType:"strength",durationMinutes:18,bodyParts:["核心"],trainingContent:"历史课程说明",sessionDetails:{exercises:[{id:"history-a",name:"历史侧撑",sets:3,target:"15 秒",phase:"warmup",completed:true,completedSets:3}],videos:[{url:"https://example.test/history",title:"历史视频",completed:true}]}}];
function App(){
 const [view,setView]=useState("");
 const close=()=>setView("");
 return <LocaleController localOnly><HealthDataProvider read={fetch} Link={props=><a {...props}/>}><main className="page" style={{padding:16}}>
 <button type="button" onClick={()=>setView("library")}>打开训练库</button> <button type="button" onClick={()=>setView("log")}>临时训练</button> <button type="button" onClick={()=>setView("plan")}>查看计划</button> <button type="button" onClick={()=>setView("compact")}>预览动作卡</button>
 {view==="library"&&<TrainingLibraryManager suggestions={suggestions} history={history}/>}
 {view==="log"&&<TrainingLogEditor suggestions={suggestions} onClose={close} onSaved={()=>{}} initialDate="2026-12-09"/>}
 {view==="compact"&&<TrainingLogEditor compact suggestions={suggestions} onClose={close} onSaved={()=>{}} initialDate="2026-12-09"/>}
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
 browser=process.env.EVAORBIT_TEST_WEBKIT ? await webkit.launch({headless:true}) : await chromium.launch({channel:"chrome",headless:true});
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
     const item={...req.postDataJSON(),id:method==="POST"?100+writes:rows[index].id};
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
 const management=page.locator("section.health-section").filter({has:page.getByRole("searchbox")});
 const checkFold=async(scope,title)=>{
   const trigger=scope.locator(".eo-disclosure-trigger").filter({has:page.getByText(title,{exact:true})});
   await trigger.waitFor();
   assert.deepEqual(await trigger.evaluate(node=>{
     const heading=node.closest(".eo-disclosure-header"), region=document.getElementById(node.getAttribute("aria-controls")), body=region.querySelector(":scope > .eo-disclosure-clip > .eo-disclosure-body"), sample=document.createElement("span");
     sample.style.backgroundColor="var(--disclosure-body)";body.append(sample);
     const style=getComputedStyle(node), bodyStyle=getComputedStyle(body);
     const result=[node.getAttribute("aria-expanded"),style.borderBottomLeftRadius,style.borderBottomRightRadius,getComputedStyle(heading).borderBottomLeftRadius,bodyStyle.backgroundColor===getComputedStyle(sample).backgroundColor,bodyStyle.backgroundColor!=="rgba(0, 0, 0, 0)"];
     sample.remove();return result;
   }),["true","0px","0px","0px",true,true]);
 };
 const dismiss=async()=>{ await page.locator(".form-sheet-header button").first().click(); await dialog.waitFor({state:"detached"}); };
 await button("打开训练库").click();
 await button("从训练历史存入").click();
 await button("平板支撑").click();
 await button("保存模板").click();
 await management.getByText("平板支撑",{exact:true}).waitFor();
 assert.equal(writes,1);
 await button("旧课程",management).click();
 const search=management.getByRole("searchbox",{name:"搜索训练库"});
 await search.fill("missing"); await management.getByText("找不到匹配的模板。").waitFor();
 await search.fill("Anna"); await management.getByText("核心跟练",{exact:true}).waitFor();
 await search.fill("");
 for(const mode of ["light","dark"]) {
   await page.locator("html").evaluate((node,mode)=>{node.dataset.designTheme="spectrum";node.dataset.mode=mode;},mode);
   await page.setViewportSize({width:320,height:874});
   assert(await management.evaluate(node=>node.scrollWidth<=node.clientWidth+1));
   assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
   await page.setViewportSize({width:402,height:874});
   await management.screenshot({path:output.replace(/\.png$/,"-"+mode+".png"),animations:"disabled"});
 }

 await button("临时训练").click();
 assert.equal(await dialog.getByRole("combobox",{name:"老师",exact:true}).count(),0);
 await button("从训练库选",dialog).click(); await button("旧课程",dialog).click(); await dialog.getByText("核心跟练",{exact:true}).click();
 const teacher=dialog.getByRole("combobox",{name:"老师",exact:true});
 await teacher.fill("An");
 const anna=dialog.getByRole("option",{name:"Anna",exact:true});
 await anna.waitFor();
 // Mobile focus can transfer to another sheet control before the pending tap fires.
 await anna.evaluate(option=>option.addEventListener("pointerdown",()=>queueMicrotask(()=>document.querySelector(".form-sheet-header button").focus({preventScroll:true})),{once:true}));
 await anna.tap();
 await dialog.locator('input[aria-label="老师"][value="Anna"]').waitFor();
 assert.equal(await teacher.inputValue(),"Anna","Training history must commit even if focus transfers before click");
 const course=dialog.getByRole("combobox",{name:"课程",exact:true});
 await course.fill("Pull");
 await dialog.getByRole("option",{name:"Pull day",exact:true}).tap();
 await dialog.locator('input[aria-label="课程"][value="Pull day"]').waitFor();
 assert.equal(await course.inputValue(),"Pull day");
 await button("从训练库选",dialog).click();
 await button("旧课程",dialog).click(); await dialog.getByText("核心跟练",{exact:true}).click();
 const add=dialog.getByRole("button",{name:/^前臂平板支撑/});
 await add.click();
 await dialog.getByRole("spinbutton",{name:"组数",exact:true}).fill("2");
 await page.locator('button[form="training-log-form"]').click();
 await dialog.waitFor({state:"detached"});
 assert.equal(lastLog.course,"核心跟练");
 assert.equal(lastLog.durationMinutes,12);
 assert.equal(lastLog.teacher,"Anna");
 assert.equal(lastLog.sessionDetails.exercises[0].sets,2);
 assert.equal(lastLog.sessionDetails.videos[0].completed,false);
 assert.equal(lastLog.sessionDetails.plan,null);
 assert.equal(rows[0].course.exercises[0].sets,3);
 await button("查看计划").click(); await button("从训练库选",dialog).first().click();
 await button("旧课程",dialog).click(); await dialog.getByText("核心跟练",{exact:true}).click();
 await page.locator('button[form="training-plan-form"]').click();
 await dialog.waitFor({state:"detached"});
 assert.equal(lastPlan.currentDayId,"day-1");
 assert.equal(lastPlan.days[0].name,"上肢 + 核心");
 assert.equal(lastPlan.days[0].courseName,"核心跟练");
 assert.equal(lastPlan.days[0].exercises[0].sets,3);
 assert.equal(lastPlan.days[0].videoUrls[0],"https://example.test/core");
 assert.equal(writes,1);
 rows.push({id:11,kind:"course",name:"有氧跟练",course:{trainingType:"cardio",bodyParts:["腿"],durationMinutes:24,teacher:"Bea",notes:"跟练说明",exercises:[{id:"step",name:"踏步",sets:2,target:"1 分钟"}],videos:[{url:"https://example.test/step",title:"踏步视频"}]}},
   {id:13,kind:"exercise",name:"肩部热身",exercise:{sets:2,target:"15 秒",phase:"warmup"}},
   {id:14,kind:"exercise",name:"哑铃划船",exercise:{sets:3,target:"10 次",phase:"training"}},
   {id:15,kind:"course",name:"只记名字",course:{trainingType:null,bodyParts:[],durationMinutes:null,teacher:"",notes:"",exercises:[],videos:[]}});
 for(const [i,theme] of ["vintage","spectrum"].entries()) rows.push({id:41+i,kind:"course",name:"复用视频"+theme,course:{trainingType:null,bodyParts:[],durationMinutes:null,teacher:"",notes:"",exercises:[],videos:[]}});
 await button("打开训练库").click(); await button("旧课程",management).click();
 await button("从训练历史存入").click();
 const historyFold=management.locator(".eo-disclosure").filter({has:button("从训练历史存入")});
 for(const theme of ["vintage","spectrum"]) for(const mode of ["light","dark"]) {
   await page.locator("html").evaluate((node,[theme,mode])=>{node.dataset.designTheme=theme;node.dataset.mode=mode;},[theme,mode]);
   const colors=await historyFold.evaluate(node=>{
     const header=node.querySelector(".eo-disclosure-trigger"), body=node.querySelector(".eo-disclosure-body"), row=node.querySelector(".training-picker-row"), sample=document.createElement("span");
     sample.style.backgroundColor="var(--disclosure-body)";node.append(sample);
     const result=[getComputedStyle(body).backgroundColor,getComputedStyle(sample).backgroundColor,getComputedStyle(header).borderBottomLeftRadius,getComputedStyle(header).borderBottomRightRadius,getComputedStyle(row).boxShadow];
     sample.remove();return result;
   });
   assert.notEqual(colors[0],"rgba(0, 0, 0, 0)");
   assert.deepEqual(colors,[colors[0],colors[0],"0px","0px","none"]);
   if(theme==="vintage"&&mode==="dark") await historyFold.screenshot({path:output.replace(/\.png$/,"-history-corners.png"),animations:"disabled"});
 }
 await management.getByText("历史跟练",{exact:true}).click();
 assert.equal(await dialog.getByRole("textbox",{name:"视频链接 1",exact:true}).inputValue(),"https://example.test/history");
 assert.equal(await dialog.getByRole("textbox",{name:/^动作 1$/}).inputValue(),"历史侧撑");
 await button("保存模板").click(); await dialog.waitFor({state:"detached"});
 const imported=rows.find(row=>row.kind==="course"&&row.name==="历史跟练");
 assert.equal(imported.course.exercises[0].completed,undefined);
 assert.equal(imported.course.videos[0].completed,undefined);
 assert.equal(imported.course.videos[0].title,"历史视频");
 assert.equal(imported.course.notes,"历史课程说明");

 for(const theme of ["vintage","spectrum"]) {
   const screenshot=output.replace(/\.png$/,"-batch-"+theme+".png");
   await page.locator("html").evaluate((node,theme)=>{node.dataset.designTheme=theme;node.dataset.mode="light";},theme);
   await management.getByText("复用视频"+theme,{exact:true}).click();
   await button("添加库里的动作",dialog).click();
   await checkFold(dialog,"添加库里的动作");
   await dialog.getByRole("checkbox",{name:/肩部热身/}).tap();
   await dialog.getByRole("checkbox",{name:/哑铃划船/}).tap();
   await button("加入所选（2）",dialog).click();
   assert.equal(await dialog.getByRole("checkbox",{name:/哑铃划船.*已加入/}).isDisabled(),true);
   await button("添加视频链接",dialog).click();
   const video=dialog.getByRole("textbox",{name:"视频链接 1",exact:true});
   await video.fill("【肩部热身-哔哩哔哩】 https://www.bilibili.com/video/BV1xx411c7mD?share=1");
   assert.equal(await video.inputValue(),"https://www.bilibili.com/video/BV1xx411c7mD");
   await video.fill("https://example.test/replaced");
   await button("添加视频链接",dialog).click();
   await button("保存模板").click(); await dialog.waitFor({state:"detached"});
   const row=rows.find(item=>item.name==="复用视频"+theme);
   assert.equal(row.course.trainingType,null);
   assert.deepEqual(row.course.videos,[{url:"https://example.test/replaced",title:"肩部热身"}]);
   assert.deepEqual(row.course.exercises.map(x=>x.name),["肩部热身","哑铃划船"]);
   await button("动作",management).click(); await button("新增动作",management).click();
   await dialog.getByRole("textbox",{name:"名称",exact:true}).fill("长目标"+theme);
   assert.equal(await dialog.getByRole("spinbutton").count(),0);
   await dialog.locator('input[type="file"]').setInputFiles({name:"reference.png",mimeType:"image/png",buffer:await fs.readFile(output.replace(/\.png$/,"-light.png"))});
   await button("放大参考图",dialog).click(); assert.equal(await button("缩小参考图",dialog).getAttribute("aria-expanded"),"true");
   await button("保存模板").click(); await dialog.waitFor({state:"detached"});
   const photoIndex=rows.findIndex(item=>item.name==="长目标"+theme);
   assert.match(rows[photoIndex].exercise.image,/^data:image\/jpeg;base64,/);
   assert.equal(rows[photoIndex].exercise.sets,null);
   rows.splice(photoIndex,1);
   await button("旧课程",management).click();

   await button("临时训练").click(); await button("从训练库选",dialog).click();
   for(const width of [320,402]) {
     await page.setViewportSize({width,height:874});
     const list=dialog.getByRole("group",{name:"选择动作"});
     await list.waitFor(); assert(await list.evaluate(node=>node.scrollWidth<=node.clientWidth+1));
   }
   await dialog.getByRole("checkbox",{name:/肩部热身/}).tap();
   await dialog.getByRole("searchbox").fill("划船");
   await dialog.getByRole("checkbox",{name:/哑铃划船/}).tap();
   await dialog.getByRole("searchbox").fill("");
   const selectedRow=dialog.locator(".training-picker-row").filter({hasText:"哑铃划船"});
   const flat=await selectedRow.evaluate(row=>{const css=getComputedStyle(row), box=row.querySelector("input"), tick=row.querySelector("svg");return [css.boxShadow,css.backgroundColor,getComputedStyle(box).opacity,getComputedStyle(tick).visibility];});
   assert.deepEqual(flat,["none","rgba(0, 0, 0, 0)","0","visible"]);
   await checkFold(dialog,"从训练库选");
   await button("加入所选（2）",dialog).focus();
   await button("加入所选（2）",dialog).evaluate(button=>button.blur());
   const picker=selectedRow.locator("xpath=ancestor::section[contains(@class, 'training-flat-picker')]");
   await picker.evaluate(section=>{const body=section.closest(".form-sheet-body");body.scrollTop+=section.getBoundingClientRect().top-body.getBoundingClientRect().top-8;});
   await dialog.screenshot({path:screenshot,animations:"disabled"});
   await page.locator("html").evaluate(node=>{node.dataset.mode="dark";});
   await checkFold(dialog,"从训练库选");
   assert(await button("加入所选（2）",dialog).evaluate(node=>getComputedStyle(node).backgroundColor!==getComputedStyle(node.closest(".eo-disclosure-body")).backgroundColor));
   await dialog.screenshot({path:screenshot.replace(".png","-dark.png"),animations:"disabled"});
   await button("加入所选（2）",dialog).click();
   for(const courseName of ["核心跟练","有氧跟练"]) {
     await button("从训练库选",dialog).click(); await button("旧课程",dialog).click(); await dialog.getByText(courseName,{exact:true}).click();
   }
   await page.locator('button[form="training-log-form"]').click(); await dialog.waitFor({state:"detached"});
   assert.equal(lastLog.teacher,"Bea"); assert.equal(lastLog.durationMinutes,24); assert.equal(lastLog.trainingType,"cardio");
   assert.deepEqual(lastLog.sessionDetails.exercises.map(x=>x.name),["肩部热身","哑铃划船","踏步"]);
   assert.deepEqual(lastLog.sessionDetails.videos.map(x=>x.url),["https://example.test/step"]);
   await button("临时训练").click(); await dialog.waitFor({state:"visible"});
   assert.equal(await button("从历史动作添加",dialog).count(),0);
   assert.equal(await button("从训练库选",dialog).count(),1);
   await checkFold(dialog,"训练信息");
   await dismiss();
   await button("打开训练库").click(); await button("旧课程",management).click();
 }
 await button("临时训练").click(); await button("从训练库选",dialog).click();
 await button("旧课程",dialog).click(); await dialog.getByText("只记名字",{exact:true}).click();
 await button("核心",dialog).click();
 await page.locator('button[form="training-log-form"]').click();
 await dialog.getByText("这门课没设置训练类型，请先选本次训练类型。",{exact:true}).waitFor();
 await button("有氧",dialog).click();
 await page.locator('button[form="training-log-form"]').click(); await dialog.waitFor({state:"detached"});
 assert.equal(lastLog.trainingType,"cardio");
 await button("查看计划").click();
 for(const courseName of ["核心跟练","有氧跟练"]) {
   await button("从训练库选",dialog).first().click(); await button("旧课程",dialog).click(); await dialog.getByText(courseName,{exact:true}).click();
 }
 await button("从训练库选",dialog).first().click(); await button("动作",dialog).click();
 await dialog.getByRole("checkbox",{name:/肩部热身/}).tap();
 await dialog.getByRole("checkbox",{name:/哑铃划船/}).tap();
 await button("加入所选（2）",dialog).click();
 await page.locator('button[form="training-plan-form"]').click(); await dialog.waitFor({state:"detached"});
 assert.equal(lastPlan.days[0].courseTeacher,"Bea");
 assert.deepEqual(lastPlan.days[0].exercises.map(x=>x.name),["踏步","肩部热身","哑铃划船"]);
 assert.deepEqual(lastPlan.days[0].videoUrls,["https://example.test/step"]);
 await button("打开训练库").click(); await button("视频",management).click();
 await management.getByText("跟练视频",{exact:true}).click();
 await dialog.getByRole("checkbox",{name:"归到常用老师"}).check();
 await button("保存模板").click(); await dialog.waitFor({state:"detached"});
 await button("Anna",management).click();
 await management.getByText("跟练视频",{exact:true}).waitFor();
 await button("新增视频",management).click();
 await dialog.getByRole("textbox",{name:"名称",exact:true}).fill("临时视频收藏");
 await dialog.getByRole("textbox",{name:"视频链接",exact:true}).fill("https://example.test/find");
 await dialog.getByRole("textbox",{name:"老师 · 可选",exact:true}).fill("偶遇教练");
 await button("保存模板").click(); await dialog.waitFor({state:"detached"});
 await button("随手收藏",management).click();
 await management.getByText("临时视频收藏",{exact:true}).waitFor();
 await button("预览动作卡").click();
 await button("添加热身",dialog).click();
 const warmup=dialog.getByRole("combobox",{name:"动作 1",exact:true});
 await warmup.fill("肩部热身");
 const reuse=button("沿用",dialog);
 await reuse.waitFor();
 const first=dialog.getByRole("group",{name:"动作 1",exact:true});
 await first.getByRole("spinbutton",{name:"组数",exact:true}).fill("4");
 await reuse.click();
 assert.equal(await first.getByRole("spinbutton",{name:"组数",exact:true}).inputValue(),"4");
 assert.equal(await first.getByRole("textbox",{name:"每组次数 / 时长",exact:true}).inputValue(),"15 秒");
 for(const theme of ["vintage","spectrum"]) for(const mode of ["light","dark"]) {
   await page.locator("html").evaluate((node,[theme,mode])=>{node.dataset.designTheme=theme;node.dataset.mode=mode;},[theme,mode]);
   await page.setViewportSize({width:320,height:874}); assert(await first.evaluate(node=>node.scrollWidth<=node.clientWidth+1));
   await page.setViewportSize({width:402,height:874});
   const actionPanel=first.locator("xpath=ancestor::section[contains(@class, 'training-exercises')]");
   await actionPanel.evaluate(section=>{const body=section.closest(".form-sheet-body");body.scrollTop+=section.getBoundingClientRect().top-body.getBoundingClientRect().top-10;});
   await dialog.screenshot({path:output.replace(/\.png$/,"-card-"+theme+"-"+mode+".png"),animations:"disabled"});
 }
 await button("从训练库选",dialog).click(); await button("视频",dialog).click();
 await button("Anna",dialog).click();
 await page.setViewportSize({width:320,height:874});
 assert(await dialog.getByRole("group",{name:"跟练视频"}).evaluate(node=>node.scrollWidth<=node.clientWidth+1));
 await page.setViewportSize({width:402,height:874});
 await dialog.getByRole("checkbox",{name:/跟练视频/}).click();
 await button("随手收藏",dialog).click(); await dialog.getByRole("searchbox").fill("临时");
 await dialog.getByRole("checkbox",{name:/临时视频收藏/}).click();
 await dialog.getByRole("searchbox").fill(""); await button("全部",dialog).click();
 await button("加入所选（2）",dialog).scrollIntoViewIfNeeded();
 await dialog.screenshot({path:output.replace(/\.png$/,"-video-groups.png"),animations:"disabled"});
 await button("加入所选（2）",dialog).click();
 await button("粘贴临时视频链接",dialog).click();
 await dialog.getByRole("textbox",{name:"视频链接",exact:true}).fill("https://example.test/direct");
 await button("加入本次训练",dialog).click();
 await button("核心",dialog).click();
 await page.locator('button[form="training-log-form"]').click();await dialog.waitFor({state:"detached"});
 assert.equal(lastLog.sessionDetails.exercises[0].sets,4);
 assert.deepEqual(lastLog.sessionDetails.videos.map(row=>[row.url,row.teacher??""]),[["https://example.test/core","Anna"],["https://example.test/find","偶遇教练"],["https://example.test/direct",""]]);
 assert(!rows.some(item=>item.course?.videos.some(video=>video.url==="https://example.test/direct")));
 assert.deepEqual(errors,[]);
 console.log(JSON.stringify({pass:true,historyImport:true,search:true,temporaryTraining:true,plannedDay:true,copyIsolation:true,batchAcrossSearch:true,replacedCourses:true,videoShareAndBlank:true,zeroSilentType:true,output}));
} catch(error) {
 console.error(error);
 process.exitCode=1;
} finally {
 await browser?.close();
 server.closeAllConnections();
 if(server.listening) await new Promise(resolve=>server.close(resolve));
}
