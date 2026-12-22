// Shared Health components and styles; all browser requests use synthetic fixtures.
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import {trainingVideoBookmark} from "../src/lib/training-video.ts";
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
import {PageHeading} from "../../src/components/page-heading";
import {TrainingLibraryManager} from "../../src/app/health/training-library";
import {TrainingLogEditor} from "../../src/app/health/training-log-editor";
import {TrainingPlanEditor} from "../../src/app/health/training-plan-editor";
import {TrainingSection} from "../../src/app/health/training-section";
import {HealthViewContent} from "../../src/app/health/health-view-content";
import {parseTrainingLibrarySection} from "../../src/lib/training-library-navigation";
import {PageNavigationProvider,usePageNavigationBack} from "../../src/components/page-navigation-heading";
function FixtureBack(){
 const back=usePageNavigationBack();
 return back?<button type="button" onClick={back}>返回训练</button>:null;
}
function SplitShell(){
  const params=new URLSearchParams(location.search);
  const view=params.get("view")==="training-library"?"training-library":"training";
  return <LocaleController localOnly><PageNavigationProvider><HealthDataProvider read={fetch} Link={props=><a {...props}/>}><FixtureBack/><HealthViewContent
    navigation={{push:path=>location.assign(path),refresh:()=>{}}} view={view}
    librarySection={parseTrainingLibrarySection(params.get("section"))}
    initial={{current:[],recent:[]}} initialTraining={[]} initialRecentTraining={[]} initialTrainingSuggestions={suggestions}
    initialTrainingPlan={trial} initialWeights={[]} initialPeriods={[]} initialMenstrualFlows={[]}
    initialMedicationPresets={[]} initialMedicationDoses={[]} initialMedicationReminders={[]} today="2026-12-09"/>
  </HealthDataProvider></PageNavigationProvider></LocaleController>;
}

import {trainingTemplate,videoCycleTemplate} from "../../src/lib/training-plan";
const trial={...videoCycleTemplate(false),currentDayId:"video-cycle-c",version:24,updatedAt:""};
const suggestions={teachers:["Anna"],courses:["Pull day"],exercises:["Dumbbell row"],presets:[],exercisePresets:[{name:"平板支撑",sets:3,target:"30 秒"},{name:"肩部热身",sets:2,target:"15 秒",phase:"warmup"},{name:"哑铃划船",sets:3,target:"单侧 · 10 次",phase:"training"}]};
const history=[{id:71,course:"历史跟练",teacher:"历史教练",occurredAt:"2026-12-08T10:00:00Z",trainingType:"strength",durationMinutes:18,bodyParts:["核心"],trainingContent:"历史课程说明",sessionDetails:{exercises:[{id:"history-a",name:"历史侧撑",sets:3,target:"15 秒",phase:"warmup",completed:true,completedSets:3}],videos:[{url:"https://example.test/history",title:"历史视频",completed:true}]}}];
function App(){
 const [view,setView]=useState(location.pathname==="/health"?"library":"");
 const close=()=>setView("");
 return <LocaleController localOnly><HealthDataProvider read={fetch} Link={props=><a {...props}/>}><main className={view==="cycle"?"page health-page health-refined":"page"} data-view={view==="cycle"?"training":undefined} style={{padding:16}}>
 <div id="fixture-controls"><button type="button" onClick={()=>setView("cycle")}>预览跟练循环</button><button type="button" onClick={()=>setView("library")}>打开训练库</button> <button type="button" onClick={()=>setView("log")}>临时训练</button> <button type="button" onClick={()=>setView("plan")}>查看计划</button> <button type="button" onClick={()=>setView("compact")}>预览动作卡</button></div>
 {view==="library"&&<div id="library-fixture"><PageHeading eyebrow="Health" title="训练库"/><TrainingLibraryManager suggestions={suggestions} history={history}/></div>}
 {view==="log"&&<TrainingLogEditor suggestions={suggestions} onClose={close} onSaved={()=>{}} initialDate="2026-12-09"/>}
 {view==="compact"&&<TrainingLogEditor compact suggestions={suggestions} onClose={close} onSaved={()=>{}} initialDate="2026-12-09"/>}
 {view==="cycle"&&<TrainingSection initial={[]} initialRecent={[]} initialSuggestions={suggestions} initialPlan={trial} today="2026-12-09"/>}
 {view==="plan"&&<TrainingPlanEditor plan={{...trainingTemplate(),version:1,updatedAt:""}} suggestions={suggestions} onClose={close} onSaved={()=>{}}/>}
 </main></HealthDataProvider></LocaleController>;
}
createRoot(document.getElementById("root")!).render(sessionStorage.getItem("eoTestSplitTraining")==="yes"?<SplitShell/>:<App/>);
`;
await fs.writeFile(path.join(directory,"fixture.tsx"),fixture);
await build({entryPoints:[path.join(directory,"fixture.tsx")],outfile:path.join(directory,"app.js"),bundle:true,format:"iife",platform:"browser",banner:{js:"var process={env:{},nextTick:queueMicrotask};"},jsx:"automatic",alias:{"@":path.resolve("src")},define:{"process.env.NODE_ENV":'"production"', "process.env.EVAORBIT_TIME_ZONE":'"Asia/Shanghai"'},loader:{".ttf":"file",".woff2":"file",".otf":"file"},assetNames:"fixture-assets/[name]-[hash]",external:["/fonts/*","/icons/*","/images/*","/ui/*","/textures/*","/eva-home-cat.png"],logLevel:"warning"});
const html='<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/app.css"><div id="root"></div><script defer src="/app.js"></script>';
const server=createServer(async(req,res)=>{
 const route=new URL(req.url??"/","http://localhost").pathname;
 if(route==="/"||route==="/health"){res.setHeader("Content-Type","text/html; charset=utf-8");res.end(html);return;}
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
 browser=process.env.EVAORBIT_TEST_WEBKIT ? await webkit.launch({headless:true,...(process.env.EVAORBIT_BROWSER_EXECUTABLE?{executablePath:process.env.EVAORBIT_BROWSER_EXECUTABLE}:{})}) : await chromium.launch({headless:true,...(process.env.EVAORBIT_BROWSER_EXECUTABLE?{executablePath:process.env.EVAORBIT_BROWSER_EXECUTABLE}:{channel:"chrome"})});
 const context=await browser.newContext({viewport:{width:402,height:874},isMobile:true,hasTouch:true});
 await context.addInitScript(()=>{ localStorage.setItem("evaorbit.uiLanguage","zh"); localStorage.setItem("evaorbit.appearanceMode","light"); localStorage.setItem("evaorbit.localDesignTheme","spectrum"); });
 const page=await context.newPage(); page.setDefaultTimeout(10000);
 const errors=[]; page.on("pageerror",error=>{errors.push(String(error));console.error(error.stack);});
 page.on("console",message=>{if(message.type()==="error")console.error(message.text())});
 const rows=[{id:1,kind:"course",name:"核心跟练",course:{trainingType:"strength",bodyParts:["核心"],durationMinutes:12,teacher:"Anna",notes:"一组短练习",exercises:[{id:"template-plank",name:"前臂平板支撑",sets:3,target:"30 秒"}],videos:[{url:"https://example.test/core",title:"跟练视频"}]}}];
 const autoCover="data:image/webp;base64,UklGRiwAAABXRUJQVlA4ICAAAAAwAQCdASoQAAkAAUAmJYgAA3AA/vNLN/9qflZ7vuAAAA==";
 const changedVideoUrl="https://bili2233.cn/changed";
 const addedVideoUrl="https://b23.tv/newvideo";
 const videoUrl="https://bili2233.cn/fQxReoK";
 const videoTitle="30 分钟站立有氧跟练 · 全身训练、低冲击无跳跃";
 const fixtureVideo={id:804,kind:"course",name:videoTitle,course:{...rows[0].course,teacher:"Eleni Fit",regularTeacher:true,notes:"",exercises:[],bodyParts:["手臂"],videos:[{url:videoUrl,title:"Retired upstream title"}],videoEntry:true,sourceCoverImage:autoCover}};
 const metadataRequests=[];
 let lastLog,lastPlan,lastCompletion, writes=0;
 await page.route("**/api/**",async route=>{
   const req=route.request(),url=new URL(req.url()),method=req.method();
   const json=value=>route.fulfill({json:value});
   if(url.pathname==="/api/health/training/video"&&[videoUrl,changedVideoUrl,addedVideoUrl].includes(url.searchParams.get("url"))){
     const link=url.searchParams.get("url"), skipTitle=url.searchParams.get("skipTitle")==="1";
     metadataRequests.push({link,skipTitle});
     return json({url:link,...(!skipTitle?{title:"新视频自动标题"}:{}),...(url.searchParams.get("importCover")==="1"?{coverImage:autoCover}:{})});
   }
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
   if(url.pathname==="/api/health/training"){if(method==="GET")return json([]);lastLog=req.postDataJSON();return json({id:3});}
   if(url.pathname==="/api/health/training/plan/complete"){lastCompletion=req.postDataJSON();return json({plan:{...lastPlan,currentDayId:"video-cycle-a",version:25}});}
   if(url.pathname==="/api/health/training/plan"){if(method==="GET")return json(null);lastPlan=req.postDataJSON();return json({...lastPlan,version:2});}
   return route.fulfill({status:404,json:{error:"Fixture only"}});
 });
 await page.goto("http://127.0.0.1:"+port,{waitUntil:"domcontentloaded"});
 const button=(name,scope=page)=>scope.getByRole("button",{name,exact:true});
 const dialog=page.locator(".form-sheet-panel");
 // Tap the actual action coordinates without scrolling the list to the end.
 const tapItems=Array.from({length:18},(_,idx)=>[
   {id:7100+idx,kind:"course",name:"误触回归视频 "+idx,course:{trainingType:null,bodyParts:[],durationMinutes:null,teacher:"",notes:"",exercises:[],videos:[{url:"https://example.test/tap-video-"+idx}],videoEntry:true}},
   {id:7200+idx,kind:"exercise",name:"误触回归动作 "+idx,exercise:{sets:null,target:"",phase:"training"}},
 ]).flat();
 rows.push(...tapItems);
 for(const [theme,mode,width] of [["vintage","light",320],["spectrum","dark",402]]) {
   await page.setViewportSize({width,height:874});
   await page.locator("html").evaluate((node,[theme,mode])=>{node.dataset.designTheme=theme;node.dataset.mode=mode;},[theme,mode]);
   await button("临时训练").click();
   for(const kind of ["视频","动作"]) {
     await button("从训练库选",dialog).tap();
     await button(kind,dialog).tap();
     await dialog.getByRole("searchbox").fill("误触回归"+kind);
     const results=dialog.getByRole("region",{name:"训练库结果"});
     const first=results.getByRole("checkbox",{name:new RegExp("误触回归"+kind+" 0(?:\\s|$)")});
     await first.tap();
     const add=button("加入所选（1）",dialog);
     await add.scrollIntoViewIfNeeded();
     await results.evaluate(node=>{node.scrollTop=30;});
     await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
     const geometry=await results.evaluate(node=>{
       const footer=node.closest(".training-workout-picker").querySelector(".training-exercise-batch-footer");
       const action=footer.querySelector("button"), rect=action.getBoundingClientRect();
       const x=rect.left+rect.width/2,y=rect.top+rect.height/2;
       return {x,y,scrollTop:node.scrollTop,remaining:node.scrollHeight-node.clientHeight-node.scrollTop,
         overlaps:footer.getBoundingClientRect().top<node.getBoundingClientRect().bottom-1,
         hits:document.elementFromPoint(x,y)?.closest("button")===action};
     });
     assert(geometry.scrollTop>0&&geometry.remaining>0,"test must be away from both ends of the list");
     assert(!geometry.overlaps,"the action must not cover a scrollable result");
     assert(geometry.hits,"the visible action must receive the tap");
     await page.touchscreen.tap(geometry.x,geometry.y);
     await results.waitFor({state:"detached"});
     if(kind==="视频"){
       const link=dialog.getByRole("link",{name:"打开视频: 误触回归视频 0",exact:true});
       await link.waitFor();
       assert.equal(await link.getAttribute("href"),"https://example.test/tap-video-0");
       assert.equal(await dialog.getByRole("link",{name:/误触回归视频/}).count(),1);
     }
   }
   await button("核心",dialog).click();
   await page.locator('button[form="training-log-form"]').click();
   await dialog.waitFor({state:"detached"});
   assert.deepEqual(lastLog.sessionDetails.videos.map(video=>video.url),["https://example.test/tap-video-0"]);
   assert.deepEqual(lastLog.sessionDetails.exercises.map(exercise=>exercise.name),["误触回归动作 0"]);
   lastLog=undefined;
 }
 rows.splice(rows.indexOf(tapItems[0]),tapItems.length);
 await page.setViewportSize({width:402,height:874});
 if(process.env.EVAORBIT_TRAINING_PICKER_TAP_ONLY) {
   assert.deepEqual(errors,[]);
   console.log("PASS: on mid-scroll video and exercise lists, the actual bottom tap adds only the selected item");
 } else {
 const waitForSheet=()=>page.locator('.form-sheet-layer[data-state="open"] .form-sheet-panel').waitFor();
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
 const previewPhotos=process.env.EVAORBIT_EXERCISE_PREVIEW_PHOTOS;
 const placeholderFixture="data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABAAAAAJCAIAAAC0SDtlAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAAFUlEQVQYlWNYtWgLSYhhVMOiwRBKABqhIBB0kVQ6AAAAAElFTkSuQmCC";
 const samplePhoto=async file=>previewPhotos?`data:image/jpeg;base64,${(await fs.readFile(path.join(previewPhotos,file))).toString("base64")}`:placeholderFixture;
 rows.push(
   {id:801,kind:"exercise",name:"杠铃深蹲",exercise:{image:await samplePhoto("squat.jpg")}},
   {id:802,kind:"exercise",name:"前臂平板",exercise:{phase:"training",image:await samplePhoto("plank.jpg")}},
   {id:803,kind:"exercise",name:"侧桥热身",exercise:{phase:"warmup"}},
 );
 rows.push(fixtureVideo);
 await button("打开训练库").click();
 const tabs=management.getByRole("group",{name:"模板类型"});
 assert.equal(await tabs.locator("button").first().textContent(),"视频");
 assert.equal(await tabs.locator("button").count(),2);
 const filterTrigger=label=>management.locator("summary[aria-label='"+label+"']");
 const managerTeacher=filterTrigger("老师");
 const filterOptions=trigger=>trigger.locator("..").locator(".eo-select-results");
 async function pickFilter(trigger,label){
   await trigger.click();
   await filterOptions(trigger).getByRole("button",{name:label,exact:true}).click();
 }
 assert.equal(await button("视频",tabs).getAttribute("aria-pressed"),"true");
 const video=management.getByRole("link",{name:/30 分钟站立有氧跟练/});
 const videoEdit=button(/编辑 30 分钟站立有氧跟练/,management);
 assert.equal(await video.getAttribute("href"),videoUrl);
 assert.equal(await video.getAttribute("target"),"_blank");
 await context.route(videoUrl,route=>route.fulfill({contentType:"text/html",body:"<title>Video destination</title>"}));
 const [videoPage]=await Promise.all([page.waitForEvent("popup"),video.click()]);
 await videoPage.waitForURL(videoUrl);
 assert.equal(await videoPage.title(),"Video destination");
 await videoPage.close();
 assert.equal(await dialog.count(),0);
 assert.equal(await videoEdit.evaluate(node=>getComputedStyle(node).opacity),"0");
 const pointer={pointerType:"touch",pointerId:8,isPrimary:true,button:0,clientX:60,clientY:250};
 await video.dispatchEvent("pointerdown",pointer);
 await video.dispatchEvent("pointermove",{...pointer,clientY:300});
 await page.waitForTimeout(550);
 assert.equal(await dialog.count(),0,"A scroll gesture cannot open the editor");
 const pagesBefore=context.pages().length;
 await video.dispatchEvent("pointerdown",pointer);
 await waitForSheet();
 await video.dispatchEvent("pointerup",pointer);
 await video.dispatchEvent("click",{detail:1});
 assert.equal(context.pages().length,pagesBefore,"A long press cannot also open the video");
 await page.keyboard.press("Escape");
 await dialog.waitFor({state:"detached"});

 await video.locator("img").waitFor();
 await page.waitForFunction(()=>[...document.images].some(img=>img.naturalWidth>0&&img.src.startsWith("data:image/webp;")));
 const fallback=management.getByRole("link",{name:/跟练视频/});
 await fallback.waitFor();
 assert.equal(await fallback.locator("img").count(),0);
 for(const theme of ["vintage","spectrum"])for(const mode of ["light","dark"])for(const width of [320,402]){
   await page.setViewportSize({width,height:874});
   await page.locator("html").evaluate((node,[theme,mode])=>{node.dataset.designTheme=theme;node.dataset.mode=mode;},[theme,mode]);
   const image=await video.locator("img").boundingBox(),label=await video.locator("strong").boundingBox();
   assert(image.width>=110&&Math.abs(image.width/image.height-16/9)<0.03);
   assert(label.y>=image.y+image.height);
   const other=await fallback.boundingBox();
   assert(Math.abs(other.y-(await video.boundingBox()).y)<1 && other.x>=image.x+image.width,"mobile video cards are side by side");
   const part=await filterTrigger("训练部位").boundingBox(),teacher=await managerTeacher.boundingBox();
   assert(part.width>=92&&teacher.width>=92&&part.height===teacher.height&&part.y===teacher.y&&part.x+part.width<teacher.x);
   assert(await video.evaluate(node=>node.scrollWidth<=node.clientWidth+1));
   if(width===402)await management.screenshot({path:output.replace(/\.png$/,"-covers-"+theme+"-"+mode+".png"),animations:"disabled"});
 }
 const onPhone=filterTrigger("训练部位");
 await pickFilter(onPhone,"手臂");await video.waitFor();await fallback.waitFor({state:"detached"});
 await pickFilter(onPhone,"肩");await management.getByText("没有匹配的视频。",{exact:true}).waitFor();
 await pickFilter(onPhone,"手臂");
 await pickFilter(managerTeacher,"随手收藏");await management.getByText("没有匹配的视频。",{exact:true}).waitFor();
 await pickFilter(managerTeacher,"Eleni Fit");await video.waitFor();
 await pickFilter(managerTeacher,"全部老师");await pickFilter(onPhone,"全部部位");
 await page.setViewportSize({width:1120,height:880});
 const areas=management.getByRole("group",{name:"训练部位",exact:true});
 await areas.waitFor();assert.equal(await onPhone.isVisible(),false);
 for(const theme of ["vintage","spectrum"]){
   await page.locator("html").evaluate((node,theme)=>{node.dataset.designTheme=theme;node.dataset.mode="light";},theme);
   const navigation=await areas.boundingBox(),cover=await video.locator("img").boundingBox(),caption=await video.locator("strong").boundingBox();
   assert(cover.x>navigation.x+navigation.width);
   assert(caption.y>=cover.y+cover.height-1);
   assert(Math.abs((await video.boundingBox()).height-(await fallback.boundingBox()).height)<1);
   await management.screenshot({path:output.replace(/\.png$/,"-desktop-collection-"+theme+".png"),animations:"disabled"});
 }
 await button("手臂",areas).click();await video.waitFor();await fallback.waitFor({state:"detached"});
 await button("全部部位",areas).click();
 await page.locator("html").evaluate(node=>{node.dataset.localAppearance="true";});
 await onPhone.waitFor();assert.equal(await areas.isVisible(),false);
 await page.locator("html").evaluate(node=>{delete node.dataset.localAppearance;});
 await page.setViewportSize({width:402,height:874});
 await pickFilter(managerTeacher,"Eleni Fit");
 await video.waitFor();
 await pickFilter(managerTeacher,"全部老师");
 await video.waitFor();
 assert.deepEqual(metadataRequests,[]);
 await videoEdit.press("Enter");
 const coverDialog=page.getByRole("dialog");
 const linkInput=coverDialog.locator('input[type="url"]');
 assert.equal(await linkInput.inputValue(),videoUrl);
 assert.equal(await coverDialog.getByRole("textbox",{name:"名称",exact:true}).inputValue(),videoTitle);
 assert.equal(await coverDialog.getByRole("button",{name:/^(?:获取标题(?:和封面)?|修改标题|填写标题)$/}).count(),0);
 assert.equal(await management.getByText("Retired upstream title",{exact:true}).count(),0);
 assert(await linkInput.evaluate(input=>input.getBoundingClientRect().height>=44));
 const editorAreas=coverDialog.getByRole("group",{name:"训练部位",exact:true});
 assert.equal(await button("手臂",editorAreas).getAttribute("aria-pressed"),"true");
 await button("核心",editorAreas).click();
 const coverField=coverDialog.getByRole("group",{name:"视频封面"});
 const coverInput=coverField.locator('input[type="file"]');
 await coverInput.setInputFiles({name:"cover.png",mimeType:"image/png",buffer:Buffer.from("iVBORw0KGgoAAAANSUhEUgAAABAAAAAJCAIAAAC0SDtlAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAAFUlEQVQYlWNYtWgLSYhhVMOiwRBKABqhIBB0kVQ6AAAAAElFTkSuQmCC","base64")});
 await button("更换图片",coverField).waitFor();
 await button("保存模板").click();
 await coverDialog.waitFor({state:"detached"});
 await video.locator('img[src^="data:image/jpeg"]').waitFor();
 assert.match(rows.find(item=>item.id===fixtureVideo.id).course.coverImage,/^data:image\/jpeg;base64,/);
 assert.deepEqual(rows.find(item=>item.id===fixtureVideo.id).course.bodyParts,["手臂","核心"]);
 await videoEdit.press("Enter");
 await button("移除自定义封面",coverDialog).click();
 await button("保存模板").click();
 await coverDialog.waitFor({state:"detached"});
 await video.locator('img[src^="data:image/webp"]').waitFor();
 assert.deepEqual(metadataRequests,[]);
 await videoEdit.press("Enter");
 await linkInput.fill(changedVideoUrl);
 await coverField.locator('img[src^="data:image/webp"]').waitFor();
 await button("保存模板").click();
 await coverDialog.waitFor({state:"detached"});
 assert.equal(rows.find(item=>item.id===fixtureVideo.id).course.videos[0].url,changedVideoUrl);
 assert.equal(rows.find(item=>item.id===fixtureVideo.id).course.sourceCoverImage,autoCover);
 assert.deepEqual(metadataRequests,[{link:changedVideoUrl,skipTitle:true}]);
 await videoEdit.press("Enter");
 await dismiss();
 assert.deepEqual(metadataRequests,[{link:changedVideoUrl,skipTitle:true}]);
 await button("新增视频",management).click();
 await linkInput.fill(addedVideoUrl);
 await coverField.locator('img[src^="data:image/webp"]').waitFor();
 await button("保存模板").click();
 await coverDialog.waitFor({state:"detached"});
 await management.getByRole("link",{name:/新视频自动标题/}).locator('img[src^="data:image/webp"]').waitFor();
 const addedIndex=rows.findIndex(item=>item.name==="新视频自动标题");
 assert.equal(rows[addedIndex].course.sourceCoverImage,autoCover);
 assert.deepEqual(metadataRequests,[{link:changedVideoUrl,skipTitle:true},{link:addedVideoUrl,skipTitle:false}]);
 rows.splice(addedIndex,1);
 rows.splice(rows.findIndex(item=>item.id===fixtureVideo.id),1);
 const coverWrites=writes;
 await button("动作",management).click();
 const mainActions=management.getByRole("region",{name:"正式动作",exact:true});
 const phase=management.getByRole("group",{name:"动作分组"});
 const photoButton=mainActions.getByRole("button",{name:"查看杠铃深蹲大图",exact:true});
 await photoButton.waitFor();
 assert.equal(await button("正式动作",phase).getAttribute("aria-pressed"),"true");
 assert.equal(await button("侧桥热身",management).count(),0);
 const exerciseSearch=management.getByRole("searchbox",{name:"搜索训练库"});
 await exerciseSearch.fill("深蹲");
 assert.equal(await mainActions.getByRole("listitem").count(),1);
 await exerciseSearch.fill("");
 await exerciseSearch.blur();
 const previous=await mainActions.getByRole("listitem").nth(0).boundingBox(),next=await mainActions.getByRole("listitem").nth(1).boundingBox();
 assert.equal(previous.x,next.x);
 assert(next.y>=previous.y+previous.height,"horizontal reference photos each get their own row");
 await page.locator("#fixture-controls").evaluate(node=>{node.hidden=true;});
 for (const theme of ["vintage","spectrum"]) {
   await page.locator("html").evaluate((node,theme)=>{node.dataset.designTheme=theme;node.dataset.mode="light";},theme);
   await page.setViewportSize({width:320,height:874});
   assert(await management.evaluate(node=>node.scrollWidth<=node.clientWidth+1));
   const add=await button("新增动作",management).boundingBox(),group=await phase.boundingBox(),search=await exerciseSearch.boundingBox();
   assert.equal(add.y,group.y,"phase filters and New exercise share the toolbar");
   assert(search.y>=group.y+group.height,"search spans its own row below the toolbar");
   await page.setViewportSize({width:402,height:874});
   await mainActions.locator("img").first().evaluate(node=>node.decode());
   const activeBackground=await button("正式动作",phase).evaluate(node=>getComputedStyle(node).backgroundColor);
   assert.notEqual(await button("热身",phase).evaluate(node=>getComputedStyle(node).backgroundColor),activeBackground);
   if(theme==="spectrum") assert.equal(await button("正式动作",phase).evaluate(node=>getComputedStyle(node).borderRadius),"999px");
   await page.screenshot({path:output.replace(/\.png$/,`-exercises-${theme}.png`),animations:"disabled"});
 }
 await photoButton.click();
 const imageViewer=page.getByRole("dialog",{name:"杠铃深蹲参考图",exact:true});
 const enlarged=imageViewer.getByRole("img",{name:"杠铃深蹲",exact:true});
 await enlarged.waitFor();
 await page.locator('dialog[open][data-visible="true"]').waitFor();
 assert.equal(await imageViewer.getByRole("button").count(),1,"the image itself is the only control");
 assert.match(await imageViewer.evaluate(node=>getComputedStyle(node).transitionProperty),/opacity/);
 const bounds=await enlarged.boundingBox();
 assert(Math.abs(bounds.x+bounds.width/2-201)<2 && Math.abs(bounds.y+bounds.height/2-437)<2,"photo is centred in the mobile viewport");
 if(previewPhotos) assert(bounds.width>previous.width,"preview uses more than the gallery width");
 await page.screenshot({path:output.replace(/\.png$/,"-exercise-large.png"),animations:"disabled"});
 await enlarged.click();
 await imageViewer.waitFor({state:"detached"});
 await page.emulateMedia({reducedMotion:"reduce"});
 await photoButton.click();
 await enlarged.waitFor();
 assert.equal(await imageViewer.evaluate(node=>getComputedStyle(node).transitionDuration),"0s");
 await imageViewer.click({position:{x:4,y:4}});
 await imageViewer.waitFor({state:"detached"});
 await page.emulateMedia({reducedMotion:"no-preference"});
 await button("杠铃深蹲",mainActions).click();
 await waitForSheet();
 assert.equal(await dialog.getByRole("textbox",{name:"名称",exact:true}).inputValue(),"杠铃深蹲");
 await dismiss();
 await button("热身",phase).click();
 await button("侧桥热身",management).waitFor();
 await management.getByText("暂无参考图",{exact:true}).waitFor();
 assert.equal(await button("杠铃深蹲",management).count(),0);
 await page.screenshot({path:output.replace(/\.png$/,"-exercises-warmup.png"),animations:"disabled"});
 await button("正式动作",phase).click();
 await photoButton.waitFor();
 rows.splice(1);
 await page.reload();
 await button("打开训练库").click();
 assert.equal(await button("从训练历史存入",management).count(),0);
 await button("动作",management).click();
 await button("新增动作",management).click();
 await waitForSheet();
 await dialog.getByRole("textbox",{name:"名称",exact:true}).fill("平板支撑");
 await dialog.getByRole("button",{name:"热身",exact:true}).click();

 await button("保存模板",dialog).click();
 await button("热身",phase).click();
 await management.getByRole("region",{name:"热身",exact:true}).getByText("平板支撑",{exact:true}).waitFor();
 assert.equal(writes,coverWrites+1);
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
 assert.equal(writes,coverWrites+1);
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
   await button("显示全部动作",dialog).tap();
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
   await waitForSheet();
   await dialog.getByRole("textbox",{name:"名称",exact:true}).fill("长目标"+theme);
   assert.equal(await dialog.getByRole("spinbutton").count(),0);
   const upload=dialog.getByRole("group",{name:"参考图 · 可选"});
   assert.equal(await upload.locator('input[type="file"]').isVisible(),false);
   const chooser=page.waitForEvent("filechooser");
   await button("选择图片",upload).click();
   await (await chooser).setFiles({name:"reference.png",mimeType:"image/png",buffer:await fs.readFile(output.replace(/\.png$/,"-light.png"))});
   await button("更换图片",upload).waitFor();
   await dialog.screenshot({path:output.replace(/\.png$/,"-exercise-photo-"+theme+".png"),animations:"disabled"});
   await button("放大参考图",dialog).click(); assert.equal(await button("缩小参考图",dialog).getAttribute("aria-expanded"),"true");
   await button("保存模板").click(); await dialog.waitFor({state:"detached"});
   const photoIndex=rows.findIndex(item=>item.name==="长目标"+theme);
   assert.match(rows[photoIndex].exercise.image,/^data:image\/jpeg;base64,/);
   assert.equal(rows[photoIndex].exercise.sets,null);
   rows.splice(photoIndex,1);
   await button("旧课程",management).click();

   await button("临时训练").click(); await button("从训练库选",dialog).click(); await button("动作",dialog).click();
   for(const width of [320,402]) {
     await page.setViewportSize({width,height:874});
     const list=dialog.getByRole("group",{name:"选择动作"});
     await list.waitFor(); assert(await list.evaluate(node=>node.scrollWidth<=node.clientWidth+1));
   }
   await button("显示全部动作",dialog).tap();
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
 await dialog.getByRole("group",{name:"添加到哪个分组"}).getByRole("button",{name:"热身",exact:true}).tap();
 await button("显示全部动作",dialog).tap();
 await dialog.getByRole("checkbox",{name:/肩部热身/}).tap();
 await dialog.getByRole("checkbox",{name:/哑铃划船/}).tap();
 await button("加入所选（2）",dialog).click();
 assert.equal(await dialog.getByRole("textbox",{name:/视频链接/}).count(),0);
 rows.push({id:901,kind:"course",name:"计划网测试视频",course:{trainingType:null,bodyParts:[],durationMinutes:null,teacher:"",notes:"",exercises:[],videos:[{url:"https://example.test/linked-video"}],videoEntry:true}});
 await button("从训练库选",dialog).first().click();
 await button("视频",dialog).click();
 await dialog.getByRole("checkbox",{name:/计划网测试视频/}).click();
 await button("加入所选（1）",dialog).click();
 await dialog.getByRole("link",{name:"计划网测试视频"}).waitFor();
 await button("移除视频 2",dialog).click();
 assert.equal(await dialog.getByRole("link",{name:"计划网测试视频"}).count(),0);
 await button("从训练库选",dialog).first().click();
 await dialog.getByRole("checkbox",{name:/计划网测试视频/}).click();
 await button("加入所选（1）",dialog).click();
 await dialog.getByRole("link",{name:"计划网测试视频"}).waitFor();
 const linkedExercise=dialog.getByRole("group",{name:"动作 2",exact:true});
 await linkedExercise.getByText("肩部热身",{exact:true}).waitFor();
 await linkedExercise.getByRole("spinbutton",{name:"组数",exact:true}).fill("4");
 await linkedExercise.getByRole("textbox",{name:"每组次数 / 时长",exact:true}).fill("20 秒");
 await page.locator('button[form="training-plan-form"]').click(); await dialog.waitFor({state:"detached"});
 assert.equal(lastPlan.days[0].courseTeacher,"Bea");
 assert.deepEqual(lastPlan.days[0].exercises.map(x=>x.name),["踏步","肩部热身","哑铃划船"]);
 assert.deepEqual(lastPlan.days[0].exercises.slice(-2).map(x=>x.phase),["warmup","warmup"]);
 assert.deepEqual(lastPlan.days[0].videoUrls,["https://example.test/step","https://example.test/linked-video"]);
 assert.equal(lastPlan.days[0].videoLibraryIds["https://example.test/linked-video"],901);
 assert.deepEqual(lastPlan.days[0].exercises.slice(-2).map(x=>x.libraryId),[13,14]);
 assert.equal(lastPlan.days[0].exercises[1].sets,4);
 assert.equal(lastPlan.days[0].exercises[1].target,"20 秒");

 rows.splice(rows.findIndex(row=>row.id===901),1);
 await button("打开训练库").click(); await button("视频",management).click();
 await button("编辑 跟练视频",management).press("Enter");
 await button("保存模板").click(); await dialog.waitFor({state:"detached"});
 const manageTeachers=button("管理老师",management);
 const teacherFilters=managerTeacher;
 const videoRows=management.getByRole("group",{name:"跟练视频"});
 await teacherFilters.waitFor();
 for(const theme of ["vintage","spectrum"])for(const mode of ["light","dark"])for(const width of [320,402]) {
   await page.setViewportSize({width,height:874});
   await page.locator("html").evaluate((node,[theme,mode])=>{node.dataset.designTheme=theme;node.dataset.mode=mode;},[theme,mode]);
   const tags=await teacherFilters.boundingBox(),icon=await manageTeachers.boundingBox(),first=await videoRows.getByRole("link").first().boundingBox();
   assert(Math.abs(tags.y+tags.height/2-icon.y-icon.height/2)<1,"teacher tags and management icon share a centerline");
   assert(icon.x>=tags.x+tags.width+7&&icon.width>=44&&icon.height>=44,"fixed management target neither overlaps nor shrinks");
   assert(Math.abs(first.y-icon.y-icon.height-8)<1,"first video has an 8 px gap below the toolbar");
   assert(await management.evaluate(node=>node.scrollWidth<=node.clientWidth+1));
   if(width===402) await management.screenshot({path:output.replace(/\.png$/,"-video-toolbar-"+theme+"-"+mode+".png"),animations:"disabled"});
 }
 assert.equal(await manageTeachers.locator('svg[data-reicon="people"]').count(),1);
 assert.equal(await manageTeachers.textContent(),"");
 await manageTeachers.click();
 await button("其他老师",dialog).click();
 await button("移动 Anna · 常用老师",dialog).click();
 await button("常用老师",dialog).click();
 await button("新增老师",dialog).click();
 await dialog.getByRole("textbox",{name:"老师名称"}).last().fill("未绑定老师");
 await button("保存修改",dialog).click(); await dialog.waitFor({state:"detached"});
 assert.equal(rows.find(row=>row.name==="未绑定老师")?.course.regularTeacher,true);
 assert(!rows.some(row=>row.name==="未绑定老师"&&row.course?.videos.length));
 await pickFilter(managerTeacher,"Anna");
 await management.getByText("跟练视频",{exact:true}).waitFor();
 await button("新增视频",management).click();
 await waitForSheet();
 await dialog.getByRole("textbox",{name:"名称",exact:true}).fill("临时视频收藏");
 await dialog.getByRole("textbox",{name:"视频链接",exact:true}).fill("https://example.test/find");
 await dialog.getByRole("combobox",{name:"老师 · 可选",exact:true}).fill("偶遇教练");
 await button("保存模板").click(); await dialog.waitFor({state:"detached"});
 await pickFilter(managerTeacher,"随手收藏");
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
   await page.setViewportSize({width:320,height:874});
   await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
   assert(await first.evaluate(node=>node.scrollWidth<=node.clientWidth+1));
   assert.equal(await first.getByRole("button",{name:"清空 动作 1"}).count(),0);
   assert(await first.getByRole("button",{name:"删除动作 1"}).isVisible());
   const plannedSetsBox=await first.getByRole("spinbutton",{name:"组数",exact:true}).boundingBox();
   const durationBox=await first.getByRole("textbox",{name:"每组次数 / 时长",exact:true}).boundingBox();
   const sideBox=await first.getByRole("group",{name:"动作 1 单／双侧"}).boundingBox();
   assert.equal(await first.getByRole("spinbutton",{name:"实际完成组数",exact:true}).count(),0);
   assert.equal(await first.getByRole("checkbox").count(),0);
   assert(durationBox.width<=130, theme+' '+mode+': '+JSON.stringify(durationBox));
   assert(Math.abs(plannedSetsBox.y-sideBox.y)<3&&sideBox.x>durationBox.x+durationBox.width,"side choice aligns with the inputs");
   await page.setViewportSize({width:402,height:874});
   if(theme==="vintage"&&mode==="light"){
     const surface=await first.evaluate(card=>[getComputedStyle(card).backgroundColor,getComputedStyle(card.closest(".form-sheet-panel")).backgroundColor]);
     assert.notEqual(surface[0],surface[1],"Vintage light separates the action group from the sheet");
     assert.notEqual(await first.getByRole("textbox",{name:"每组次数 / 时长",exact:true}).evaluate(input=>getComputedStyle(input).boxShadow),"none");
   }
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
 const checkedVideo=dialog.getByRole("checkbox",{name:/已跟练：.*跟练视频/});
 assert(await checkedVideo.isChecked());
 const openVideo=dialog.getByRole("link",{name:"打开视频: 跟练视频",exact:true});
 assert.equal(await openVideo.getAttribute("href"),"https://example.test/core");
 const rowSpacing=await openVideo.evaluate(link=>link.nextElementSibling.getBoundingClientRect().left-link.getBoundingClientRect().right);
 assert(rowSpacing>=6,"video actions have a visible gap");
 await checkedVideo.uncheck();
 assert.equal(await checkedVideo.isChecked(),false);
 const allComplete=button("全部标为完成",dialog);
 assert(await allComplete.evaluate(node=>node.closest(".training-plan-links-heading")?.textContent.includes("训练内容")));
 await allComplete.click();
 assert(await checkedVideo.isChecked());
 assert.equal(await dialog.getByRole("textbox",{name:/备注/}).count(),1);
 assert.equal(await dialog.getByText("训练内容补充",{exact:true}).count(),0);
 await checkedVideo.scrollIntoViewIfNeeded();
 await dialog.screenshot({path:output.replace(/\.png$/,"-video-rows.png"),animations:"disabled"});
 await button("粘贴临时视频链接",dialog).click();
 await dialog.getByRole("textbox",{name:"视频链接",exact:true}).fill("https://example.test/direct");
 await button("加入本次训练",dialog).click();
 await button("核心",dialog).click();
 await page.locator('button[form="training-log-form"]').click();await dialog.waitFor({state:"detached"});
 assert.equal(lastLog.sessionDetails.exercises[0].sets,4);
 assert.equal(lastLog.sessionDetails.exercises[0].completedSets,4);
 assert.equal(lastLog.sessionDetails.exercises[0].completed,true);
 assert.deepEqual(lastLog.sessionDetails.videos.map(row=>[row.url,row.teacher??""]),[["https://example.test/core","Anna"],["https://example.test/find","偶遇教练"],["https://example.test/direct",""]]);
 assert(!rows.some(item=>item.course?.videos.some(video=>video.url==="https://example.test/direct")));
 await button("打开训练库").click(); await button("视频",management).click();
 await button("新增视频",management).click();
 await waitForSheet();
 await dialog.getByRole("textbox",{name:"名称",exact:true}).fill("另一支跟练");
 await dialog.getByRole("textbox",{name:"视频链接",exact:true}).fill("https://example.test/another");
 await dialog.getByRole("combobox",{name:"老师 · 可选",exact:true}).click();
 await page.getByRole("listbox").getByRole("option",{name:"Anna",exact:true}).tap();
 assert.equal(await dialog.getByRole("combobox",{name:"老师 · 可选",exact:true}).inputValue(),"Anna");

 await button("保存模板",dialog).click(); await dialog.waitFor({state:"detached"});
 await pickFilter(managerTeacher,"Anna");
 await management.getByText("另一支跟练",{exact:true}).waitFor();
 await button("管理老师",management).click();
 await waitForSheet();
 const annaInput=dialog.locator('input[value="Anna"]');
 await annaInput.fill("偶遇教练");
 const beforeTeacherWrite=writes;
 await button("保存修改",dialog).click();
 await dialog.getByText("老师名称不能为空或重复。").waitFor();
 assert.equal(writes,beforeTeacherWrite);
 await dialog.getByRole("textbox",{name:"老师名称"}).first().fill("安娜教练");
 assert.equal(await dialog.getByText("老师名称不能为空或重复。").count(),0);
 await button("移动 安娜教练 · 其他老师",dialog).click();
 await button("其他老师",dialog).click();
 await dialog.locator('input[value="安娜教练"]').waitFor();
 for(const theme of ["vintage","spectrum"]) for(const mode of ["light","dark"]) {
   await page.locator("html").evaluate((node,[theme,mode])=>{node.dataset.designTheme=theme;node.dataset.mode=mode;},[theme,mode]);
   await page.setViewportSize({width:320,height:874});
   assert(await dialog.evaluate(node=>node.scrollWidth<=node.clientWidth+1));
   await page.setViewportSize({width:402,height:874});
   await dialog.screenshot({path:output.replace(/\.png$/,"-teachers-"+theme+"-"+mode+".png"),animations:"disabled"});
 }
 await button("保存修改",dialog).click(); await dialog.waitFor({state:"detached"});
 await pickFilter(managerTeacher,"随手收藏");
 await management.getByText("另一支跟练",{exact:true}).waitFor();
 await managerTeacher.click();
 assert.equal(await filterOptions(managerTeacher).getByRole("button",{name:"Anna",exact:true}).count(),0);
 await page.keyboard.press("Escape");
 assert.equal(rows.filter(row=>row.course?.teacher==="安娜教练"&&row.course.videoEntry).length,2);
 assert.equal(rows.find(row=>row.name==="安娜教练"&&row.course.teacherEntry)?.course.regularTeacher,false);
 assert.equal(rows.find(row=>row.id===1).course.teacher,"Anna","Legacy template stays untouched");
 await button("编辑 另一支跟练",management).press("Enter");
 await waitForSheet();
 const removeTemplate=button("删除模板",dialog);
 for(const mode of ['light','dark']) {
   await page.locator('html').evaluate((node,mode)=>{node.dataset.designTheme='spectrum';node.dataset.mode=mode;},mode);
   const fieldSurfaces=await dialog.evaluate(node=>[getComputedStyle(node.querySelector('.form-sheet-body')).backgroundColor,...[...node.querySelectorAll('input:not([type="hidden"]),.suggested-input-row')].filter(field=>!field.closest('.suggested-input-row')||field.matches('.suggested-input-row')).map(field=>getComputedStyle(field).backgroundColor)]);
   assert(fieldSurfaces.length>=4);
   assert(fieldSurfaces.slice(1).every(fill=>fill!==fieldSurfaces[0]));
 }
 assert(await removeTemplate.locator("svg").count());
 const removeBox=await removeTemplate.boundingBox();
 assert(removeBox.width>=44&&removeBox.height>=44);
 await removeTemplate.click();
 await page.locator('.eo-confirm-modal button[value=cancel]').click();
 assert(rows.some(row=>row.name==="另一支跟练"));
 await removeTemplate.click();
 await page.locator('.eo-confirm-modal button[value=confirm]').click();
 await dialog.waitFor({state:"detached"});
 assert(!rows.some(row=>row.name==="另一支跟练"));
 const sourcePage="https://www.bilibili.com/video/BV1PeLm6JEFw/?p=2&share_source=copy";
 const coverUrl="https://i2.hdslb.com/bfs/archive/bookmark.jpg";
 await page.route("https://www.bilibili.com/video/**", route=>route.fulfill({contentType:"text/html",body:
   '<meta property="og:title" content="Imported workout"><meta property="og:image" content="'+coverUrl+'@1200w_630h">'}));
 let bookmarkCoverCalls=0;
 await page.route("https://i2.hdslb.com/bfs/archive/bookmark.jpg@320w_180h_1c.webp", route=>{
   bookmarkCoverCalls++;
   return route.fulfill({contentType:"image/webp",headers:{"Access-Control-Allow-Origin":"*"},body:Buffer.from(autoCover.split(",")[1],"base64")});
 });
 const metadataBefore=metadataRequests.length, writesBefore=writes;
 await page.goto(sourcePage);
 await Promise.all([
   page.waitForURL(url=>url.pathname==="/health"&&url.searchParams.get("view")==="training-library"),
   page.evaluate(bookmark=>{location.href=bookmark;},trainingVideoBookmark("http://127.0.0.1:"+port)),
 ]);
 await waitForSheet();
 assert.equal(await dialog.getByRole("textbox",{name:"名称",exact:true}).inputValue(),"Imported workout");
 assert.equal(await dialog.getByRole("textbox",{name:"视频链接",exact:true}).inputValue(),"https://www.bilibili.com/video/BV1PeLm6JEFw/?p=2");
 await dialog.locator('img[src^="data:image/webp;base64,"]').waitFor();
 assert.equal(new URL(page.url()).hash,"");
 assert.equal(writes,writesBefore,"A bookmark only prefills until explicitly saved");
 await dialog.getByRole("textbox",{name:"名称",exact:true}).fill("My workout name");
 await button("保存模板",dialog).click();
 await dialog.waitFor({state:"detached"});
 const bookmarkVideo=rows.find(row=>row.name==="My workout name");
 assert.equal(bookmarkVideo.course.sourceCoverImage,autoCover);
 assert.equal(bookmarkVideo.course.videos[0].title,undefined);
 await page.reload();
 await button("编辑 My workout name",management).press("Enter");
 await waitForSheet();
 await dialog.locator('img[src^="data:image/webp;base64,"]').waitFor();
 assert.equal(bookmarkCoverCalls,1,"Already stored, do not re-fetch when editing");
 assert.equal(metadataRequests.length,metadataBefore);
 await dismiss();
 await page.setViewportSize({width:320,height:874});
 await button("查看计划").click();
 await button("套用三练视频计划",dialog).click();
 await dialog.getByText("3 个训练日",{exact:true}).waitFor();
 assert.notEqual(lastPlan.currentDayId,"video-cycle-a","template only stages a draft");
 await button("保存计划",dialog).click();
 await dialog.waitFor({state:"detached"});
 assert.equal(lastPlan.days.length,3);
 assert.equal(lastPlan.days[2].shortVersion.videos.length,1);
 await button("预览跟练循环").click();
 const cycle=page.getByRole("article",{name:"训练循环"});
 await button("Day 2",cycle).click();
 await cycle.getByRole("link",{name:/33 分钟低冲击有氧/}).waitFor();
 assert.match(await cycle.getByRole("link",{name:/33 分钟低冲击有氧/}).getAttribute("href"),/BV1PeLm6JEFw/);
 await cycle.getByText(/每周先排 30 分钟/).waitFor();
 await button("轻量",cycle).click();
 assert.match(await cycle.getByRole("link",{name:/无跳跃有氧拳击/}).getAttribute("href"),/BV1M64y117Mw/);
 assert.equal(await cycle.getByRole("button",{name:"Day 3",exact:true}).getAttribute("aria-current"),"step");
 assert.equal(lastCompletion,undefined);
 await button("Day 3",cycle).click();
 for(const theme of ["vintage","spectrum"]) for(const mode of ["light","dark"]) {
   for(const width of [320,402]) {
     await page.setViewportSize({width,height:874});
     await page.locator("html").evaluate((node,[theme,mode])=>{node.dataset.designTheme=theme;node.dataset.mode=mode;},[theme,mode]);
     await cycle.getByRole("link",{name:/12 分钟侧臀/}).waitFor();
     assert(await cycle.evaluate(n=>n.scrollWidth<=n.clientWidth+1),"Cycle must not overflow "+theme+" "+mode+" "+width);
   }
 }
 await cycle.getByRole("link",{name:/12 分钟侧臀/}).waitFor();
 await button("轻量",cycle).click();
 assert.equal(await cycle.getByRole("link",{name:/12 分钟侧臀/}).count(),1);
 assert.equal(await cycle.getByRole("link",{name:/10 分钟臀腹/}).count(),0);
 assert.equal(await cycle.getByRole("button",{name:"Day 3",exact:true}).getAttribute("aria-current"),"step");
 await button("开始计时",cycle).click(); await button("重置计时",cycle).waitFor();
 await button("完成本练",cycle).click();
 assert.equal(await dialog.getByRole("spinbutton",{name:/时长/}).inputValue(),"");
 const actual=dialog.getByRole("spinbutton",{name:/时长/});
 await actual.fill("13");
 await dialog.getByRole("checkbox",{name:"完成死虫式",exact:true}).uncheck();
 assert.equal(lastCompletion,undefined);
 await button("完成并记录",dialog).click();
 await dialog.waitFor({state:"detached"});
 assert.equal(lastCompletion.dayId,"video-cycle-c");
 assert.equal(lastCompletion.log.durationMinutes,13);
 assert.equal(lastCompletion.log.sessionDetails.videos.length,1);
 assert.equal(lastCompletion.log.sessionDetails.exercises[0].completed,false);
 assert.equal(await cycle.getByRole("button",{name:"Day 1",exact:true}).getAttribute("aria-current"),"step");
 await cycle.getByRole("link",{name:/背部＋手臂/}).waitFor();
 await button("轻量",cycle).click();
 await cycle.getByRole("link",{name:/22 分钟哑铃手臂/}).waitFor();
 await page.clock.install();
 await button("开始计时",cycle).click();
 await cycle.getByText("左侧",{exact:true}).waitFor();
 await page.clock.fastForward(45100);
 await cycle.getByText("换边",{exact:true}).waitFor();
 await page.clock.fastForward(15000);
 await cycle.getByText("右侧",{exact:true}).waitFor();
 await page.clock.fastForward(45000);
 await cycle.getByText("休息",{exact:true}).waitFor();
 await page.clock.fastForward(135000);
 await cycle.getByText("再来一轮",{exact:true}).waitFor();
 await button("常规",cycle).click();
 await cycle.getByText("跪姿俯卧撑",{exact:true}).waitFor();
 assert.equal(await cycle.getByText("站姿单臂划船",{exact:true}).count(),0);

 const shell=await context.newPage();
 await shell.addInitScript(()=>sessionStorage.setItem("eoTestSplitTraining","yes"));
 await shell.route("**/api/**",route=>route.fulfill({json:new URL(route.request().url()).pathname.endsWith("/library")?[fixtureVideo,{id:880,kind:"exercise",name:"死虫式",exercise:{sets:2,target:"30 秒",phase:"training"}}]:[]}));
 await shell.setViewportSize({width:320,height:874});
 await shell.goto("http://127.0.0.1:"+port+"/health?view=training");
 const header=shell.locator(".compact-page-heading");
 const videos=header.getByRole("link",{name:"视频库",exact:true});
 const exercises=header.getByRole("link",{name:"动作库",exact:true});
 await videos.waitFor();
 const layout=await header.evaluate(node=>({fits:node.scrollWidth<=node.clientWidth,links:[...node.querySelectorAll("a")].map(link=>link.getBoundingClientRect().height)}));
 assert(layout.fits&&layout.links.length===2&&layout.links.every(height=>height>=44));
 await videos.click();
 await shell.getByRole("heading",{name:"视频库",exact:true}).waitFor();
 assert.match(shell.url(),/section=video$/);
 assert.equal(await shell.getByRole("group",{name:"模板类型",exact:true}).count(),0);
 assert.equal(await header.getByRole("button").count(),0,"no add button in subpage heading");
 await shell.getByRole("link",{name:new RegExp(videoTitle)}).waitFor();
 await shell.getByRole("button",{name:"新增视频",exact:true}).click();
 await shell.getByRole("dialog").getByRole("heading",{name:"新增视频",exact:true}).waitFor();
 await shell.keyboard.press("Escape");
 await shell.getByRole("dialog").waitFor({state:"detached"});
 await shell.getByRole("button",{name:"返回训练",exact:true}).click();
 await exercises.click();
 await shell.getByRole("heading",{name:"动作库",exact:true}).waitFor();
 assert.match(shell.url(),/section=exercise$/);
 assert.equal(await shell.getByRole("group",{name:"模板类型",exact:true}).count(),0);
 await shell.getByText("死虫式",{exact:true}).waitFor();
 await shell.getByRole("button",{name:"新增动作",exact:true}).click();
 await shell.getByRole("dialog").getByRole("heading",{name:"新增动作",exact:true}).waitFor();
 await shell.close();
 assert.deepEqual(errors,[]);
 console.log(JSON.stringify({pass:true,historyImport:true,search:true,temporaryTraining:true,plannedDay:true,copyIsolation:true,batchAcrossSearch:true,replacedCourses:true,videoShareAndBlank:true,zeroSilentType:true,output}));
 }
} catch(error) {
 console.error(error);
 process.exitCode=1;
} finally {
 await browser?.close();
 server.closeAllConnections();
 if(server.listening) await new Promise(resolve=>server.close(resolve));
}
