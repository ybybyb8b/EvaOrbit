// Real shared navigation + real Host TS adapter, synthetic local account API only.
// Requires installed Chrome; no browser package, real credentials, or cloud requests.
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import {spawn} from "node:child_process";
import {createServer} from "vite";
import {freeLocalPort} from "./local-navigation-browser.mjs";
const repo=process.cwd(),root=await fs.mkdtemp(path.join(os.tmpdir(),"eo-sidebar-polish-"));
const port=await freeLocalPort(),debugPort=await freeLocalPort(),saved=new Map(),calls=[];
let failSave=false;
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
await fs.writeFile(path.join(root,"index.html"),'<html><head><meta name="viewport" content="width=device-width,initial-scale=1"/></head><body><div id="root"></div><script type="module" src="/main.tsx"></script></body></html>');
await fs.writeFile(path.join(root,"main.tsx"),`
import React,{useState} from 'react';import{createRoot}from'react-dom/client';
import{LocaleController}from'@/components/locale-controller';
import{AppearanceSettings}from'@/components/appearance-settings';
import{HomeTasksSummary}from'@/components/home-tasks-summary';
import{HomePageView}from'@/components/home-page-view';
import{FormSheet}from'@/components/form-sheet';
import{MobileBottomNavigation}from'@/components/mobile-bottom-navigation';
import bottomStyles from '@/components/bottom-navigation.module.css';
import '@/app/fonts.css';
import{NavigationOrderProvider}from'@/components/navigation-order-provider';
import{AppSidebar,SpacesNavigation}from'@/components/app-navigation';
import{trackerPlatform}from'@/local-trackers/platform';
import '@/app/globals.css';
window.navigations=[];
const account={accountId:'fixture-a',email:'fixture@example.invalid'};
const native=new URLSearchParams(location.search).has('native');
if(native)window.EvaOrbitNative={version:1,async call(method,params={}){
 if(method==='host.getInfo')return{ok:true,result:{methods:['settings.configuration']}};
 if(method!=='settings.configuration'||params.accountId!==account.accountId)throw Error('Wrong bridge/account');
 const response=await fetch(params.path,{method:params.method,headers:{'Content-Type':'application/json','X-Fixture-Account':params.accountId},body:params.body?JSON.stringify(params.body):undefined});
 return{ok:true,result:{status:response.status,body:await response.json()}};
}};
const platform=native?trackerPlatform():null;
const request=native?(p,i)=>platform.settingsConfiguration(account,p,i):undefined;
const Link=({href,onClick,children,...rest})=><a {...rest} href={href} onClick={e=>{onClick?.(e);if(!e.defaultPrevented){e.preventDefault();window.navigations.push(href);}}}>{children}</a>;
function HomeFormExample(){const[open,setOpen]=useState(false);return <><button data-home-form-trigger onClick={()=>setOpen(true)}>打开表单 Preview</button>{open&&<FormSheet title="记录示例 Preview" formId="font-example" submitLabel="保存 Save" onClose={()=>setOpen(false)}><form id="font-example" onSubmit={e=>e.preventDefault()}><p data-form-body>表单正文示例 Body sample</p><label><span>名称 Name</span><input defaultValue="虚构示例 Sample"/></label><button type="button" data-form-button>确认 Confirm</button></form></FormSheet>}</>;}
function App(){const[id,setId]=useState('fixture-a');window.switchAccount=()=>{document.cookie='fixture-account=fixture-b; SameSite=Strict';setId('fixture-b');};return <LocaleController localOnly defaults={{uiLanguage:'zh-CN',appearanceMode:'light'}}><NavigationOrderProvider key={id} request={request}><div className={"app-shell "+bottomStyles.shell}><AppSidebar pathname="/" LinkComponent={Link} brandImage={<b>E</b>}/><SpacesNavigation pathname="/" LinkComponent={Link} allowedPaths={undefined}/><main className="main-content"><HomePageView language="zh-CN"><div className="home-day-grid"><HomeTasksSummary tasks={[
{id:101,title:"整理旅行清单 · Weekend plan",completed:false,dueDate:"2026-12-03",dueTime:"18:30"},
{id:102,title:"给窗边的小花浇水",completed:false,dueDate:"2026-12-03",dueTime:null},
{id:103,title:"读完一章 Night reading",completed:true,completedOn:"2026-12-03",dueDate:"2026-12-03"}
]} reminders={[]} date="2026-12-03" readOnly={false} english={false} LinkComponent={Link} onChanged={()=>{}}/><article className="home-day-pane home-sleep-pane" data-control-card><header><h3>其他卡片示例</h3></header><p>普通正文示例 · Calm evening</p></article><HomeFormExample/><form data-control-form aria-hidden="true" style={{position:"absolute",left:-10000}}><input tabIndex={-1} type="date"/></form></div></HomePageView><div style={{maxWidth:700,margin:"28px auto",padding:16}}><AppearanceSettings localOnly={native}/></div></main><MobileBottomNavigation pathname="/" LinkComponent={Link}/></div></NavigationOrderProvider></LocaleController>;}
document.cookie='fixture-account=fixture-a; SameSite=Strict';
createRoot(document.getElementById('root')).render(<App/>);
`);
const server=await createServer({configFile:false,define:{"process.env.EVAORBIT_TIME_ZONE":JSON.stringify("Asia/Shanghai")},root,publicDir:path.join(repo,"public"),resolve:{alias:{"@":path.join(repo,"src"),react:path.join(repo,"node_modules/react"),"react-dom":path.join(repo,"node_modules/react-dom"),"reicon-react":path.join(repo,"node_modules/reicon-react")}},esbuild:{jsx:"automatic"},server:{host:"127.0.0.1",port,strictPort:true,watch:{ignored:["**/chrome/**"]},fs:{allow:[repo,root]}},plugins:[{name:"synthetic-preferences",configureServer(s){s.middlewares.use(async(req,res,next)=>{
 if(!req.url?.startsWith("/api/"))return next();
 res.setHeader("Content-Type","application/json");
 if(req.url==="/api/preferences/appearance"){
  let body="";for await(const chunk of req)body+=chunk;
  return res.end(req.method==="PATCH"?body:"{}");
 }
 if(req.url!=="/api/preferences/navigation"){res.statusCode=404;return res.end("{}");}
 const account=req.headers["x-fixture-account"]??(/fixture-account=([^;]+)/.exec(req.headers.cookie??"")?.[1]??"fixture-a");
 calls.push({account,method:req.method});
 if(req.method==="PATCH"){let body="";for await(const chunk of req)body+=chunk;if(failSave){res.statusCode=503;return res.end('{"error":"Synthetic offline"}');}saved.set(account,JSON.parse(body).order);}
 res.end(JSON.stringify({order:saved.get(account)??[]}));
});}}]});
let chrome;const sockets=[];
async function until(fn,message){for(let i=0;i<80;i++){if(await fn())return;await delay(100);}throw Error(message);}
async function connect(url){const ws=new WebSocket(url);sockets.push(ws);await new Promise((resolve,reject)=>{ws.onopen=resolve;ws.onerror=reject;});let id=0;const pending=new Map(),events=[];
 ws.onmessage=e=>{const m=JSON.parse(e.data);if(!m.id)events.push(m);if(m.id){const p=pending.get(m.id);pending.delete(m.id);if(m.error)p?.reject(Error(JSON.stringify(m.error)));else p?.resolve(m.result);}};
 const send=(method,params={})=>new Promise((resolve,reject)=>{pending.set(++id,{resolve,reject});ws.send(JSON.stringify({id,method,params}));});
 send.events=events;return send;
}
async function page(native=false,mobile=false){
 const target=await(await fetch(`http://127.0.0.1:${debugPort}/json/new?about:blank`,{method:"PUT"})).json(),send=await connect(target.webSocketDebuggerUrl);
 await send("Runtime.enable");await send("Page.enable");
 const errors=[]; // Page errors also surface as failed conditions below.
 await send("Emulation.setDeviceMetricsOverride",{width:mobile?402:1280,height:874,deviceScaleFactor:1,mobile});
 if(mobile)await send("Emulation.setTouchEmulationEnabled",{enabled:true,maxTouchPoints:1});
 const evaluate=async expression=>{const r=await send("Runtime.evaluate",{expression,awaitPromise:true,returnByValue:true});if(r.exceptionDetails)throw Error(JSON.stringify(r.exceptionDetails));return r.result.value;};
 await send("Page.navigate",{url:`http://127.0.0.1:${port}/${native?'?native':''}`});
 try { await until(()=>evaluate('document.querySelectorAll(".main-nav [data-navigation-item]").length===15'),"navigation mounted"); } catch(e) { console.log(await evaluate("document.body.innerText"),JSON.stringify(send.events.filter(x=>x.method==="Runtime.exceptionThrown")));throw e; }
 const click=async selector=>{await send("Page.bringToFront");const p=await evaluate(`(()=>{const r=document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2}})()`);if(mobile){await send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[p]});await delay(40);await send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});}else{await send("Input.dispatchMouseEvent",{type:"mouseMoved",...p});await send("Input.dispatchMouseEvent",{type:"mousePressed",button:"left",clickCount:1,...p});await send("Input.dispatchMouseEvent",{type:"mouseReleased",button:"left",clickCount:1,...p});}};
 const hold=async selector=>{await send("Page.bringToFront");const p=await evaluate(`(()=>{const r=document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2}})()`);await send("Input.dispatchMouseEvent",{type:"mousePressed",button:"left",clickCount:1,...p});await delay(560);await send("Input.dispatchMouseEvent",{type:"mouseReleased",button:"left",clickCount:1,...p});};
 return{send,evaluate,click,hold,errors};
}

const before=process.argv.includes("--before"),shots=[];
async function screenshot(p,name,selector){
 await p.send("Page.bringToFront");
 let clip;
 if(selector)clip=await p.evaluate(`(()=>{const r=document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();return{x:r.x,y:r.y,width:r.width,height:r.height,scale:1}})()`);
 const shot=await p.send("Page.captureScreenshot",{format:"png",...(clip?{clip}:{})});
 const file=path.join(root,name);await fs.writeFile(file,Buffer.from(shot.data,"base64"));shots.push(file);
}
async function touchHold(p,selector){
 const point=await p.evaluate(`(()=>{const r=document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();return{x:r.x+45,y:r.y+r.height/2}})()`);
 await p.send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[point]});await delay(560);await p.send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});await delay(300);
}
try{
 await server.listen();
 chrome=spawn(process.env.EVAORBIT_CHROME??"C:/Program Files/Google/Chrome/Application/chrome.exe",[`--remote-debugging-port=${debugPort}`,`--user-data-dir=${path.join(root,'chrome')}`,"--headless=new","--no-first-run","--disable-extensions","--disable-background-networking","--disable-component-update","--disable-sync","--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1","about:blank"],{windowsHide:true,stdio:"ignore"});
 await until(async()=>{try{return(await fetch(`http://127.0.0.1:${debugPort}/json/version`)).ok;}catch{return false;}},"Chrome ready");
 if(process.argv.includes("--fonts")){
  const results=[];
  for(const nativeMode of [false,true]){
   const p=await page(nativeMode,true);await p.send("DOM.enable");await p.send("CSS.enable");
   const glyphs=async selector=>{
    const doc=await p.send("DOM.getDocument"),q=await p.send("DOM.querySelector",{nodeId:doc.root.nodeId,selector});
    assert(q.nodeId,"font target exists: "+selector);
    return(await p.send("CSS.getPlatformFontsForNode",{nodeId:q.nodeId})).fonts.filter(f=>f.glyphCount>0).map(f=>f.familyName);
   };
   const clickText=async text=>{
    const selector=await p.evaluate(`(()=>{const b=Array.from(document.querySelectorAll('.eo-disclosure-trigger')).find(b=>b.textContent.includes(${JSON.stringify(text)})||b.textContent.includes('Language & type'));b.scrollIntoView({block:'center',behavior:'instant'});return '[id="'+b.id+'"]'})()`);
    await delay(70);await p.click(selector);
   };
   await clickText("语言与字体");
   async function chooseFont(name,english=false){
    const selector='.font-sample-'+(english?'en':'zh')+'.font-'+name;
    await p.evaluate(`document.querySelector(${JSON.stringify(selector)}).scrollIntoView({block:'center',behavior:'instant'})`);
    await delay(70);await p.click(selector);await delay(150);await p.evaluate('document.fonts.ready');
   }
   await p.evaluate('document.querySelector(".language-options button:first-child").scrollIntoView({block:"center",behavior:"instant"})');await delay(70);
   await p.click(".language-options button:first-child");await delay(100);
   await chooseFont("nunito",true);
   for(const name of ["chiron","zhisong"]){
    await chooseFont(name);
    await p.evaluate('document.querySelector("[data-home-form-trigger]").scrollIntoView({block:"center",behavior:"instant"})');await delay(70);
    await p.click("[data-home-form-trigger]");await delay(400);await p.evaluate('document.fonts.ready');
    const body=await glyphs("[data-form-body]"),button=await glyphs("[data-form-button]"),submit=await glyphs(".form-sheet-footer button[type=submit]");
    const family=name==="chiron"?"Chiron":"ZhiSong";
    for(const fonts of [body,button,submit])assert(fonts.some(x=>x.includes(family)),"actual portal text and buttons use "+family);
    await p.click(".form-sheet-panel header button[aria-label]");await delay(400);
    const home=await glyphs("[data-control-card] p"),nav=await glyphs('.mobile-nav a[href="/"] span'),settings=await glyphs('.mobile-nav a[href="/settings"] span');
    for(const fonts of [home,nav,settings])assert(fonts.some(x=>x.includes(family)),"actual Home body and bottom nav use "+family);
    results.push({host:nativeMode?"mock Native Host":"Web",font:name,home,body,button,submit,nav,settings});
   }
   await chooseFont("ibm",true);
   const englishBody=await glyphs("[data-control-card] p");assert(englishBody.some(x=>x.includes("August"))&&englishBody.some(x=>x.includes("ZhiSong")));
   await p.evaluate('document.querySelector("[data-home-form-trigger]").scrollIntoView({block:"center",behavior:"instant"})');await delay(70);await p.click("[data-home-form-trigger]");await delay(400);
   for(const selector of ["[data-form-body]","[data-form-button]",".form-sheet-footer button[type=submit]"]){
    const fonts=await glyphs(selector);assert(fonts.some(x=>x.includes("August"))&&fonts.some(x=>x.includes("ZhiSong")),"portal English font is independent");
   }
   await p.click(".form-sheet-panel header button[aria-label]");await delay(400);
   await p.evaluate('Array.from(document.querySelectorAll(".language-options button")).find(b=>b.textContent.startsWith("English")).scrollIntoView({block:"center",behavior:"instant"})');await delay(70);
   await p.click(".language-options button:last-child");await delay(100);
   const englishNav=await glyphs('.mobile-nav a[href="/"] span');assert(englishNav.some(x=>x.includes("August")),"English bottom labels use selected English font");
   assert.equal(await p.evaluate('document.querySelectorAll(".settings-appearance .font-options button").length'),10);
   assert.equal(await p.evaluate('document.querySelectorAll(".settings-appearance .font-options b.font-sample").length'),10);
   assert.equal(await p.evaluate('document.querySelector("#show-floating-ball").getAttribute("aria-describedby")'),"floating-ball-description");
   assert.equal(await p.evaluate('document.documentElement.scrollWidth>innerWidth'),false);
  }
  console.log(JSON.stringify({verified:"402px Web and mock Host: rendered Home, portal body/buttons/footer, both bottom labels, independent English font",results}));
 }else{
 const web=await page(false,false);await web.evaluate('document.fonts.ready');await delay(250);
 await screenshot(web,before?"before-desktop-normal.png":"after-desktop-normal.png");
 const normal=await web.evaluate('document.querySelector(".sidebar").getBoundingClientRect().width');
 await web.hold('.main-nav a[href="/inbox"]');await delay(350);
 await screenshot(web,before?"before-desktop-active.png":"after-desktop-active.png");
 const active=await web.evaluate('document.querySelector(".sidebar").getBoundingClientRect().width');
 const native=await page(true,true);await delay(200);await native.click(".spaces-drawer-trigger");await delay(400);
 await screenshot(native,before?"before-touch-normal.png":"after-touch-normal.png");
 await touchHold(native,'.space-drawer a[href="/inbox"]');
 await screenshot(native,before?"before-touch-active.png":"after-touch-active.png");
 const point=await native.evaluate(`(()=>{const r=document.querySelector('.space-drawer [data-navigation-item="/inbox"] button').getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2}})()`);
 await native.send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[point]});
 await native.send("Input.dispatchTouchEvent",{type:"touchMove",touchPoints:[{...point,y:point.y+64}]});await delay(80);
 await screenshot(native,before?"before-touch-dragging.png":"after-touch-dragging.png");
 await native.send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});

 if(!before){
  assert(active>normal,"desktop expands only in edit mode");
  await web.send("Page.bringToFront");
  await web.evaluate('document.querySelector(".main-nav section").dispatchEvent(new KeyboardEvent("keydown",{key:"Escape",bubbles:true}))');await delay(240);
  assert.equal(await web.evaluate('document.querySelector(".sidebar").getBoundingClientRect().width'),normal,"desktop contracts on cancel");
  await web.hold('.main-nav a[href="/inbox"]');await delay(240);
  const from=await web.evaluate(`(()=>{const r=document.querySelector('.main-nav [data-navigation-item="/inbox"] button').getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2}})()`);
  await web.send("Input.dispatchMouseEvent",{type:"mousePressed",button:"left",clickCount:1,...from});
  await web.send("Input.dispatchMouseEvent",{type:"mouseMoved",button:"left",buttons:1,x:from.x,y:from.y+68});await delay(40);
  assert(await web.evaluate('!!document.querySelector("[data-navigation-drag-overlay]")'),"desktop follow-pointer preview");
  assert(await web.evaluate('Array.from(document.querySelectorAll(".main-nav [data-navigation-item]")).some(x=>x.getAnimations().length)'),"neighbours animate rather than jump");
  await screenshot(web,"after-desktop-dragging.png");
  await web.send("Input.dispatchMouseEvent",{type:"mouseReleased",button:"left",clickCount:1,x:from.x,y:from.y+68});
  await web.evaluate('document.querySelector(".main-nav section").dispatchEvent(new KeyboardEvent("keydown",{key:"Escape",bubbles:true}))');
  await delay(240);
  // Normal short navigation still works, including the Host drawer.
  await web.click('.main-nav a[href="/tasks"]');assert.deepEqual(await web.evaluate("window.navigations"),["/tasks"]);
  await native.send("Page.bringToFront");
  const order=await native.evaluate('Array.from(document.querySelectorAll(".space-drawer [data-navigation-item]")).map(x=>x.dataset.navigationItem)');
  const last=await native.evaluate(`(()=>{const el=document.querySelector('.space-drawer [data-navigation-item="/inbox"] button');const r=el.getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2}})()`);
  await native.send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[last]});
  await native.send("Input.dispatchTouchEvent",{type:"touchMove",touchPoints:[{...last,y:720}]});await delay(260);
  const bounds=await native.evaluate('(()=>{const overlay=document.querySelector("[data-navigation-drag-overlay]"),list=document.querySelector(".space-drawer [aria-label=导航项目]"),r=overlay.getBoundingClientRect(),b=list.getBoundingClientRect();return{top:r.top,bottom:r.bottom,left:r.left,right:r.right,listTop:b.top,listBottom:b.bottom,shadow:getComputedStyle(overlay).boxShadow,scroll:list.scrollTop}})()');
  assert(bounds.top>=bounds.listTop&&bounds.bottom<=bounds.listBottom,"all four preview edges stay inside visible list");
  assert(bounds.left>=0&&bounds.right<=402,"preview stays inside narrow viewport");
  assert(bounds.shadow.includes("inset"),"selection is drawn inside the complete floating row");
  assert(bounds.scroll>0,"edge auto-scroll continues while pointer is held");
  await native.send("Input.dispatchTouchEvent",{type:"touchCancel",touchPoints:[]});await delay(200);
  assert.deepEqual(await native.evaluate('Array.from(document.querySelectorAll(".space-drawer [data-navigation-item]")).map(x=>x.dataset.navigationItem)'),order,"cancelled drag restores its start order");
  await native.evaluate('document.querySelector(".space-drawer section").dispatchEvent(new KeyboardEvent("keydown",{key:"Escape",bubbles:true}))');await delay(240);
  assert.equal(await native.evaluate('document.querySelector(".space-drawer").getBoundingClientRect().width'),224);
  assert.equal(await native.evaluate('document.documentElement.scrollWidth>innerWidth'),false);
  // Actual browser glyph attribution, not only CSS variable names.
  await web.send("Page.bringToFront");await web.send("DOM.enable");await web.send("CSS.enable");
  const glyphs=async selector=>{
    const doc=await web.send("DOM.getDocument"),q=await web.send("DOM.querySelector",{nodeId:doc.root.nodeId,selector});
    return(await web.send("CSS.getPlatformFontsForNode",{nodeId:q.nodeId})).fonts.filter(x=>x.glyphCount>0).map(x=>({family:x.familyName,glyphs:x.glyphCount}));
  };
  await web.evaluate('Array.from(document.querySelectorAll(".eo-disclosure-trigger")).find(b=>b.textContent.includes("语言与字体")).click()');
  const initialType=await web.evaluate('(()=>{const el=document.querySelector(".vintage-task-title > strong"),h=document.querySelector(".home-tasks-pane h3");return{size:getComputedStyle(el).fontSize,weight:getComputedStyle(el).fontWeight,line:getComputedStyle(el).lineHeight,heading:getComputedStyle(h).fontSize}})()');
  const setFont=async(name,english=false)=>{
    await web.evaluate(`document.querySelector('.font-sample-${english?'en':'zh'}.font-${name}').scrollIntoView({block:'center',behavior:'instant'})`);
    await delay(80);await web.click('.font-sample-'+(english?'en':'zh')+'.font-'+name);
    await delay(120);await web.evaluate('document.fonts.ready');await web.evaluate('window.scrollTo({top:0,behavior:"instant"})');await delay(120);
    return {title:await glyphs(".vintage-task-title strong a"),meta:await glyphs(".vintage-task-meta span"),control:await glyphs("[data-control-card] p")};
  };
  const chiron=await setFont("chiron");await screenshot(web,"tasks-chiron.png",".home-tasks-pane");
  const zhisong=await setFont("zhisong");await screenshot(web,"tasks-zhisong.png",".home-tasks-pane");
  assert(chiron.title.some(x=>x.family.includes("Chiron")),"Tasks uses rendered Chiron glyphs");
  assert(zhisong.title.some(x=>x.family.includes("ZhiSong")),"Tasks uses rendered ZhiSong glyphs");
  assert(chiron.meta.some(x=>x.family.includes("Chiron"))&&zhisong.meta.some(x=>x.family.includes("ZhiSong")),"status labels follow the selection");
  assert(chiron.control.some(x=>x.family.includes("Chiron"))&&zhisong.control.some(x=>x.family.includes("ZhiSong")),"approved Home body text follows the selected Chinese font");
  const august=await setFont("ibm",true);
  assert(august.title.some(x=>x.family.includes("August")),"English font changes independently");
  assert(august.title.some(x=>x.family.includes("ZhiSong")),"English choice retains selected Chinese glyphs");
  assert(august.control.some(x=>x.family.includes("August"))&&august.control.some(x=>x.family.includes("ZhiSong")),"Home English text changes independently");
  const finalType=await web.evaluate('(()=>{const el=document.querySelector(".vintage-task-title > strong"),h=document.querySelector(".home-tasks-pane h3");return{size:getComputedStyle(el).fontSize,weight:getComputedStyle(el).fontWeight,line:getComputedStyle(el).lineHeight,heading:getComputedStyle(h).fontSize}})()');
  assert.deepEqual(finalType,initialType,"sizes, weights, line heights and heading role remain unchanged");
  await web.click('.vintage-task-list li[data-completed="true"] .vintage-more');
  const formFont=()=>web.evaluate('getComputedStyle(document.querySelector(".vintage-completion-form input")).fontFamily');
  const controlForm=()=>web.evaluate('getComputedStyle(document.querySelector("[data-control-form] input")).fontFamily');
  assert.equal(await formFont(),await controlForm(),"completion form retains the existing global form role");
  await setFont("chiron");assert.equal(await formFont(),await controlForm(),"font override does not alter form roles");
  await setFont("zhisong");assert.equal(await formFont(),await controlForm(),"font override does not enter forms");

  // Compact desktop rail and reduced motion keep the same interaction.
  await web.send("Emulation.setDeviceMetricsOverride",{width:800,height:874,deviceScaleFactor:1,mobile:false});await delay(250);
  assert.equal(await web.evaluate('document.querySelector(".sidebar").getBoundingClientRect().width'),76);
  await web.send("Emulation.setEmulatedMedia",{features:[{name:"prefers-reduced-motion",value:"reduce"}]});
  await web.evaluate(`document.querySelector('.main-nav a[href="/inbox"]').dispatchEvent(new KeyboardEvent("keydown",{key:"F10",shiftKey:true,bubbles:true}))`);
  await delay(50);assert.equal(await web.evaluate('document.querySelector(".sidebar").getBoundingClientRect().width'),116);
  assert.equal(await web.evaluate('parseFloat(getComputedStyle(document.querySelector(".sidebar")).transitionDuration)'),0,"reduced motion suppresses width transition");
  await web.evaluate(`document.querySelector('.main-nav [data-navigation-item="/inbox"] button').dispatchEvent(new KeyboardEvent("keydown",{key:"ArrowDown",bubbles:true}))`);await delay(30);
  assert.equal(await web.evaluate('Array.from(document.querySelectorAll(".main-nav [data-navigation-item]")).some(x=>x.getAnimations().length)'),false,"reduced motion suppresses reordering animation");
  console.log(JSON.stringify({verified:["expand/contract","mouse+touch drag","animated neighbours","auto-scroll","complete inset selection","pointer cancellation","short navigation","compact rail","reduced motion","real font glyphs","English independence","Home body follows selected fonts"],fonts:{chiron,zhisong,august},bounds}));
 }
 console.log(JSON.stringify({mode:before?"before":"after",widths:{normal,active},shots}));
 }
}finally{
 for(const socket of sockets)socket.close();
 if(chrome){chrome.kill();await delay(500);}
 await server.close();
 const profile=path.resolve(root,"chrome");
 if(profile.startsWith(path.resolve(os.tmpdir())+path.sep))await fs.rm(profile,{recursive:true,force:true}).catch(()=>{});
}
