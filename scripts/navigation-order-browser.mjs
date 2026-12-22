// Real shared navigation + real Host TS adapter, synthetic local account API only.
// Requires installed Chrome; no browser package, real credentials, or cloud requests.
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import {spawn} from "node:child_process";
import {createServer} from "vite";
import {freeLocalPort} from "./local-navigation-browser.mjs";
const repo=process.cwd(),root=await fs.mkdtemp(path.join(os.tmpdir(),"eo-navigation-browser-"));
const port=await freeLocalPort(),debugPort=await freeLocalPort(),saved=new Map(),calls=[];
let failSave=false;
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
await fs.writeFile(path.join(root,"index.html"),'<html><head><meta name="viewport" content="width=device-width,initial-scale=1"/></head><body><div id="root"></div><script type="module" src="/main.tsx"></script></body></html>');
await fs.writeFile(path.join(root,"main.tsx"),`
import React,{useState} from 'react';import{createRoot}from'react-dom/client';
import{LocaleController}from'@/components/locale-controller';
import{AppearanceSettings}from'@/components/appearance-settings';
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
function App(){const[id,setId]=useState('fixture-a');window.switchAccount=()=>{document.cookie='fixture-account=fixture-b; SameSite=Strict';setId('fixture-b');};return <LocaleController localOnly defaults={{uiLanguage:'zh-CN'}}><NavigationOrderProvider key={id} request={request}><div className="app-shell"><AppSidebar pathname="/" LinkComponent={Link} brandImage={<b>E</b>}/><SpacesNavigation pathname="/" LinkComponent={Link} allowedPaths={native?new Set(['/inbox','/tasks','/trackers','/media']):undefined}/><main className="main-content"><AppearanceSettings localOnly/></main></div></NavigationOrderProvider></LocaleController>;}
document.cookie='fixture-account=fixture-a; SameSite=Strict';
createRoot(document.getElementById('root')).render(<App/>);
`);
const server=await createServer({configFile:false,define:{"process.env.EVAORBIT_TIME_ZONE":JSON.stringify("Asia/Shanghai")},root,publicDir:path.join(repo,"public"),resolve:{alias:{"@":path.join(repo,"src"),react:path.join(repo,"node_modules/react"),"react-dom":path.join(repo,"node_modules/react-dom"),"reicon-react":path.join(repo,"node_modules/reicon-react")}},esbuild:{jsx:"automatic"},server:{host:"127.0.0.1",port,strictPort:true,watch:{ignored:["**/chrome/**"]},fs:{allow:[repo,root]}},plugins:[{name:"synthetic-preferences",configureServer(s){s.middlewares.use(async(req,res,next)=>{
 if(!req.url?.startsWith("/api/"))return next();
 res.setHeader("Content-Type","application/json");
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
try{
 await server.listen();
 const executable=process.env.EVAORBIT_CHROME??"C:/Program Files/Google/Chrome/Application/chrome.exe";
 chrome=spawn(executable,[`--remote-debugging-port=${debugPort}`,`--user-data-dir=${path.join(root,'chrome')}`,"--headless=new","--no-first-run","--disable-extensions","--disable-background-networking","--disable-component-update","--disable-sync","--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1","about:blank"],{windowsHide:true,stdio:"ignore"});
 await until(async()=>{try{return(await fetch(`http://127.0.0.1:${debugPort}/json/version`)).ok;}catch{return false;}},"Chrome debug port");
 const web=await page();
 await until(()=>web.evaluate('document.querySelector(".main-nav").textContent.includes("长按")'),"navigation rendered");
 assert.equal(await web.evaluate('document.querySelectorAll(".main-nav .nav-group-label").length'),0);
 await web.click('.main-nav a[href="/inbox"]');assert.deepEqual(await web.evaluate('window.navigations'),["/inbox"]);
 await web.hold('.main-nav a[href="/inbox"]');await until(()=>web.evaluate('!!document.querySelector(".main-nav [data-reordering]")'),"mouse long press");
 assert.deepEqual(await web.evaluate('window.navigations'),["/inbox"],"long press must not navigate");
 // Actual pointer drag handle, moving Inbox ahead of Home.
 const box=selector=>web.evaluate(`(()=>{const r=document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2}})()`);
 const from=await box('.main-nav [data-navigation-item="/inbox"] button'),to=await box('.main-nav [data-navigation-item="/"]');
 await web.send("Input.dispatchMouseEvent",{type:"mousePressed",button:"left",clickCount:1,...from});
 await web.send("Input.dispatchMouseEvent",{type:"mouseMoved",button:"left",buttons:1,...to});
 await web.send("Input.dispatchMouseEvent",{type:"mouseReleased",button:"left",clickCount:1,...to});
 await until(()=>web.evaluate('document.querySelector(".main-nav [data-navigation-item]").dataset.navigationItem==="/inbox"'),"pointer drag order");
 await web.evaluate('Array.from(document.querySelectorAll(".main-nav button")).find(b=>b.textContent==="保存顺序").click()');
 await until(()=>web.evaluate('document.querySelector(".main-nav").textContent.includes("顺序已保存到账号")'),"account save confirmation");
 assert.equal(saved.get("fixture-a")[0],"/inbox");
 const native=await page(true,true);
 await delay(200);

 await native.click(".spaces-drawer-trigger");await until(()=>native.evaluate('!!document.querySelector(".space-drawer")'),"native drawer");
 await until(()=>native.evaluate('document.querySelector(".space-drawer [data-navigation-item]")?.dataset.navigationItem==="/inbox"'),"native reads Web save");
 assert.equal(await native.evaluate('document.querySelectorAll(".space-drawer [data-navigation-item]").length'),4);
 await delay(300);
 // Touch long press; no accidental navigation. Scrolling before the hold cancels it.
 const tp=await native.evaluate(`(()=>{const r=document.querySelector('.space-drawer a[href="/tasks"]').getBoundingClientRect();return{x:r.x+50,y:r.y+r.height/2}})()`);
 await native.send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[tp]});await delay(560);await native.send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
 await until(()=>native.evaluate('!!document.querySelector(".space-drawer [data-reordering]")'),"touch long press");
 assert.deepEqual(await native.evaluate("window.navigations"),[]);
 const touchBox=selector=>native.evaluate(`(()=>{const r=document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2}})()`);
 const touchFrom=await touchBox('.space-drawer [data-navigation-item="/media"] button'),touchTo=await touchBox('.space-drawer [data-navigation-item="/tasks"]');
 await native.send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[touchFrom]});
 await native.send("Input.dispatchTouchEvent",{type:"touchMove",touchPoints:[touchTo]});
 await native.send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
 await until(()=>native.evaluate('Array.from(document.querySelectorAll(".space-drawer [data-navigation-item]"))[1].dataset.navigationItem==="/media"'),"touch drag handle");

 await native.evaluate(`(()=>{const b=document.querySelector('.space-drawer [data-navigation-item="/media"] button');b.focus();b.dispatchEvent(new KeyboardEvent("keydown",{key:"ArrowUp",bubbles:true}));})()`);
 await native.evaluate('Array.from(document.querySelectorAll(".space-drawer button")).find(b=>b.textContent==="保存顺序").click()');
 await until(()=>native.evaluate('document.querySelector(".space-drawer").textContent.includes("顺序已保存到账号")'),"native save");
 const expected=[...saved.get("fixture-a")];
 await web.send("Page.bringToFront");
 await web.evaluate('window.dispatchEvent(new Event("focus"))');
 await until(()=>web.evaluate(`JSON.stringify(Array.from(document.querySelectorAll(".main-nav [data-navigation-item]")).map(x=>x.dataset.navigationItem))===${JSON.stringify(JSON.stringify(expected))}`),"Web reads native save on focus");
 assert(expected.includes("/future")===false);assert.equal(expected.length,15,"hidden modules retained");
 // A moving touch cancels long-press activation, preserving normal scroll gestures.
 await native.send("Page.bringToFront");
 const swipe=await native.evaluate(`(()=>{const r=document.querySelector('.space-drawer a[href="/tasks"]').getBoundingClientRect();return{x:r.x+45,y:r.y+r.height/2}})()`);
 await native.send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[swipe]});
 await native.send("Input.dispatchTouchEvent",{type:"touchMove",touchPoints:[{...swipe,y:swipe.y-35}]});
 await native.send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
 await delay(550);assert.equal(await native.evaluate('!!document.querySelector(".space-drawer [data-reordering]")'),false);
 await native.click('.space-drawer a[href="/tasks"]');
 assert.deepEqual(await native.evaluate('window.navigations'),["/tasks"],"Native short tap navigates");
 await web.send("Page.bringToFront");
 // Failed save remains editable, does not update the other client.
 failSave=true;
 await web.hold('.main-nav a[href="/inbox"]');
 await web.evaluate(`document.querySelector('.main-nav [data-navigation-item="/inbox"] button').dispatchEvent(new KeyboardEvent("keydown",{key:"ArrowDown",bubbles:true}))`);
 await web.evaluate('Array.from(document.querySelectorAll(".main-nav button")).find(b=>b.textContent==="保存顺序").click()');
 await until(()=>web.evaluate('document.querySelector(".main-nav").textContent.includes("未能保存")'),"failed save feedback");
 assert.deepEqual(saved.get("fixture-a"),expected);
 await web.evaluate('document.querySelector(".main-nav section").dispatchEvent(new KeyboardEvent("keydown",{key:"Escape",bubbles:true}))');
 await until(()=>web.evaluate('!document.querySelector(".main-nav [data-reordering]")'),"Escape cancels");
 // Account change remounts state and reads that account instead of retaining A.
 await web.evaluate("window.switchAccount()");
 await until(()=>web.evaluate('document.querySelector(".main-nav [data-navigation-item]").dataset.navigationItem==="/"'),"account isolation");
 await until(()=>calls.some(c=>c.account==="fixture-b"&&c.method==="GET"),"new account API read");
 assert(calls.some(c=>c.account==="fixture-a"&&c.method==="PATCH"));
 await web.evaluate(`document.querySelector('.main-nav a[href="/inbox"]').dispatchEvent(new KeyboardEvent("keydown",{key:"F10",shiftKey:true,bubbles:true}))`);
 await until(()=>web.evaluate('!!document.querySelector(".main-nav [data-reordering]")'),"keyboard enter reorder");
 await web.evaluate('document.querySelector(".main-nav section").dispatchEvent(new KeyboardEvent("keydown",{key:"Escape",bubbles:true}))');

 // Desktop and mobile edit screenshots from the actual shared list.
 await web.send("Page.bringToFront");
 await web.hold('.main-nav a[href="/inbox"]');
 const desktopShot=await web.send("Page.captureScreenshot",{format:"png"});
 await fs.writeFile(path.join(root,"desktop-edit.png"),Buffer.from(desktopShot.data,"base64"));
 // Mobile overflow / screenshot for visual inspection.
 assert(await native.evaluate("document.documentElement.scrollWidth<=innerWidth"));
 await native.send("Page.bringToFront");await native.click(".spaces-drawer-trigger");await until(()=>native.evaluate('document.querySelector(".space-drawer-layer")?.dataset.state==="open"'),"reopened screenshot drawer");await delay(300);
 await native.send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[await touchBox('.space-drawer a[href="/tasks"]')]});
 await delay(560);await native.send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
 await until(()=>native.evaluate('!!document.querySelector(".space-drawer [data-reordering]")'),"mobile editing screenshot");
 const shot=await native.send("Page.captureScreenshot",{format:"png"});await fs.writeFile(path.join(root,"navigation.png"),Buffer.from(shot.data,"base64"));
 await web.send("Page.bringToFront");
 await web.evaluate('Array.from(document.querySelectorAll(".eo-disclosure-trigger")).find(b=>b.textContent.includes("字体许可与 IPA 原始字体")).click()');
 assert.deepEqual(await web.evaluate(`Array.from(document.querySelectorAll('.settings-appearance a[href^="/licenses/"]'),a=>a.getAttribute('href')).sort()`),[
  "/licenses/chiron-goround-OFL.txt", "/licenses/lxgw-neo-zhisong-IPA.txt", "/licenses/nunito-OFL.txt"
 ]);
 assert(await web.evaluate('document.querySelector(".settings-appearance").textContent.includes("无需清空记录或偏好")'));
 console.log(JSON.stringify({passed:["short click","mouse long press without navigation","pointer drag and save","Native TS bridge reads Web preference","touch long press","touch drag handle","touch movement cancels hold","Native short tap","keyboard reorder","Web refresh reads Native preference","hidden entry preservation","save failure feedback","Escape cancel","account isolation","402px overflow","appearance license and IPA recovery disclosure"],screenshot:path.join(root,"navigation.png"),desktopScreenshot:path.join(root,"desktop-edit.png"),requests:calls.length}));
}finally{
 for(const socket of sockets)socket.close();
 if(chrome){chrome.kill();await delay(500);}
 await server.close();
 // Keep only the screenshot; the ephemeral browser profile is removed after shutdown.
 await fs.rm(path.join(root,"chrome"),{recursive:true,force:true}).catch(()=>{});
}
