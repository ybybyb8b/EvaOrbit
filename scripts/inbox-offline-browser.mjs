import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import {createServer,preview} from "vite";
import {navigateLocal,freeLocalPort} from "./local-navigation-browser.mjs";
const {chromium}=await import(process.env.EVAORBIT_PLAYWRIGHT_MODULE||"playwright");
const profile=await fs.mkdtemp(path.resolve("tmp/inbox-browser-")),account="10000000-0000-4000-8000-000000000001";
const entries=[{id:3,content:"Unsorted inbox canary\nSecond line kept",status:"inbox",source:"manual",processedAt:null,convertedType:null,convertedId:null,createdAt:"2026-10-20T02:00:00Z",updatedAt:"2026-10-20T02:00:00Z"},{id:2,content:"Processed inbox canary",status:"processed",source:"chatgpt",processedAt:"2026-10-20T01:00:00Z",convertedType:"memory",convertedId:999,createdAt:"2026-10-20T01:00:00Z",updatedAt:"2026-10-20T01:00:00Z"},{id:1,content:"Archived inbox canary",status:"archived",source:"import",processedAt:null,convertedType:null,convertedId:null,createdAt:"2026-10-20T00:00:00Z",updatedAt:"2026-10-20T00:00:00Z"}];
const old={schemaVersion:1,accountId:account,revision:1,records:[],outbox:[{mutationId:"inbox-frozen-canary"}]},writes=[],errors=[],direct=[];
let context,server,packaged,offline=false,wrong=false,invalid=false;
async function open(){
 context=await chromium.launchPersistentContext(profile,{channel:"chrome",headless:true,viewport:{width:402,height:874},isMobile:true,hasTouch:true});context.setDefaultTimeout(12000);
 await context.addInitScript(()=>{localStorage.setItem("evaorbit.uiLanguage","en");localStorage.setItem("evaorbit.englishFont","ibm");});
 await context.route("**/eo-api/**",async route=>{const r=route.request(),p=new URL(r.url()).pathname;
  if(r.method()!=="GET"){writes.push(r.url());return route.fulfill({status:403,body:"{}"});}if(offline)return route.abort();
  const json=value=>route.fulfill({contentType:"application/json",body:JSON.stringify(value)});
  if(p==="/eo-api/session")return json({authenticated:true,accountId:wrong?"20000000-0000-4000-8000-000000000002":account,email:"test@example.invalid"});
  if(p==="/eo-api/inbox")return json(invalid?[...entries,entries[0]]:entries);
  if(p==="/eo-api/trackers")return json([]);return route.fulfill({status:404,body:'{"error":"Fixture only"}'});
 });
 const page=context.pages()[0];page.on("pageerror",e=>errors.push(String(e)));page.on("request",r=>{if(!["GET","HEAD"].includes(r.method()))writes.push(r.url());if(new URL(r.url()).pathname.startsWith("/api/")||r.url().includes("example.invalid"))direct.push(r.url());});
 await page.goto(`http://127.0.0.1:${server.httpServer.address().port}`,{waitUntil:"networkidle"});return page;
}
async function cache(page,key){return page.evaluate(async key=>{const db=await new Promise(resolve=>{const r=indexedDB.open("eo-tracker-local-v1",1);r.onsuccess=()=>resolve(r.result);});return new Promise(resolve=>{const r=db.transaction("states").objectStore("states").get(key);r.onsuccess=()=>{resolve(r.result);db.close();};});},key);}
async function inbox(page){await navigateLocal(page,"Inbox");await page.locator(".inbox-row").first().waitFor();}
async function closeSheet(page){await page.locator(".form-sheet-header button").click();const discard=page.getByRole("button",{name:"Discard and close",exact:true});if(await discard.isVisible())await discard.click();await page.locator(".form-sheet-layer").waitFor({state:"detached"});}
async function force(page,id){assert(await page.locator(`button[form="${id}"]`).isDisabled());await page.locator(`#${id}`).evaluate(form=>form.dispatchEvent(new Event("submit",{bubbles:true,cancelable:true})));}
try{
 server=await createServer({configFile:path.resolve("vite.trackers.config.ts"),server:{host:"127.0.0.1",port:await freeLocalPort(),strictPort:true}});await server.listen();console.log(`Inbox preview listener ${server.httpServer.address().port}, PID ${process.pid}`);
 let page=await open();await page.evaluate(async({account,old})=>{const db=await new Promise(resolve=>{const r=indexedDB.open("eo-tracker-local-v1",1);r.onsuccess=()=>resolve(r.result);});await new Promise((resolve,reject)=>{const tx=db.transaction(["session","states"],"readwrite");tx.objectStore("session").put({accountId:account,email:"test@example.invalid"},"current");tx.objectStore("states").put(old,account);tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error);});db.close();},{account,old});
 await page.reload({waitUntil:"networkidle"});await inbox(page);await page.getByText("Unsorted inbox canary",{exact:false}).waitFor();
 // Download while connected, then exercise the read-only snapshot with the browser offline.
 await context.setOffline(true);
 await page.waitForFunction(()=>!navigator.onLine && document.querySelector(".inbox-capture button[type=submit]")?.disabled);
 assert.equal(await page.locator(".inbox-row").count(),1);assert(await page.getByRole("button",{name:"Capture here",exact:true}).isDisabled());
 const inline=page.locator(".inbox-page form");await inline.locator("textarea").fill("Temporary unsaved inline draft");await inline.evaluate(form=>form.dispatchEvent(new Event("submit",{bubbles:true,cancelable:true})));
 for(const label of ["Mark processed","Archive","Delete Inbox item"]){const button=page.getByRole("button",{name:label,exact:true});assert(await button.isDisabled());await button.evaluate(button=>button.dispatchEvent(new MouseEvent("click",{bubbles:true})));}
 for(const [label,count,content] of [["Processed",1,"Processed inbox canary"],["Archived",1,"Archived inbox canary"],["All",3,"Archived inbox canary"],["Unsorted",1,"Unsorted inbox canary"]]){await page.locator(".inbox-toolbar").getByRole("button",{name:label,exact:true}).click();await page.waitForFunction(n=>document.querySelectorAll(".inbox-row").length===n,count);await page.getByText(content,{exact:false}).waitFor();}
 await page.locator(".home-quick-log-trigger").click();await page.locator("#local-inbox-capture").waitFor();await page.locator("#local-inbox-capture textarea").fill("Temporary sheet draft");await force(page,"local-inbox-capture");await closeSheet(page);
 for(const width of [320,375,402,430,431,900,1280]){
  await page.setViewportSize({width,height:874});
  await page.evaluate(()=>document.fonts.ready);
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  const aligned=await page.locator(".inbox-row-footer").first().evaluate(footer=>{
   const meta=footer.querySelector(".inbox-meta").getBoundingClientRect();
   const actions=footer.querySelector(".row-actions").getBoundingClientRect();
   const buttons=[...footer.querySelectorAll("button")].map(button=>button.getBoundingClientRect());
   const center=rect=>rect.top+rect.height/2;
   const sameRow=Math.abs(center(meta)-center(actions))<1 && meta.right<=actions.left;
   return (sameRow || meta.bottom<=actions.top) && buttons.every(rect=>
    rect.width>=44 && rect.height>=44 && Math.abs(center(rect)-center(actions))<1
   );
  });
  assert(aligned,`Inbox footer at ${width}px`);
  await page.screenshot({path:`tmp/inbox-shared-${width}.png`,fullPage:true});
 }
 await page.locator(".inbox-toolbar").getByRole("button",{name:"Processed",exact:true}).click();await page.getByText("Converted from legacy memory",{exact:false}).waitFor();assert(await page.getByRole("button",{name:"Move to unsorted",exact:true}).isDisabled());
 const snapshot=await cache(page,"inbox-readonly:"+account);assert.deepEqual(snapshot.items,entries);assert.deepEqual(await cache(page,account),old);
 await context.close();context=null;offline=true;page=await open();await inbox(page);await page.locator(".inbox-toolbar").getByRole("button",{name:"Processed",exact:true}).click();await page.getByText("Processed inbox canary",{exact:true}).waitFor();
 offline=false;wrong=true;await navigateLocal(page,"Trackers");await inbox(page);await page.getByText("Inbox account changed",{exact:false}).first().waitFor();assert.deepEqual(await cache(page,"inbox-readonly:"+account),snapshot);
 wrong=false;invalid=true;for(const close of await page.locator(".error-banner-close").all())await close.click();await page.getByRole("button",{name:/Inbox:/}).click();await page.getByRole("button",{name:"Refresh",exact:true}).click();await page.getByText("Invalid or incomplete Inbox snapshot",{exact:false}).first().waitFor();assert.deepEqual(await cache(page,"inbox-readonly:"+account),snapshot);assert.deepEqual(await cache(page,account),old);
 assert.deepEqual(writes,[]);assert.deepEqual(direct,[]);assert.deepEqual(errors,[]);await context.close();context=null;
 packaged=await preview({configFile:path.resolve("vite.trackers.config.ts"),preview:{host:"127.0.0.1",port:await freeLocalPort(),strictPort:true}});
 context=await chromium.launchPersistentContext(path.join(profile,"packaged"),{channel:"chrome",headless:true,viewport:{width:402,height:874}});
 await context.addInitScript(({account,snapshot})=>{window.mockWrites=[];window.EvaOrbitNative={version:1,call:async(method)=>{let result;if(method==="host.getInfo")result={methods:["trackers.readOnlySnapshot","trackers.acceptanceStatus","inbox.readOnlySnapshot"]};else if(method==="trackers.getSession")result={accountId:account,email:"test@example.invalid"};else if(method==="inbox.readOnlySnapshot")result=snapshot;else if(method==="trackers.acceptanceStatus")result={pending:2,frozen:1,sqliteVerified:true};else if(method==="trackers.readOnlySnapshot"||method==="appearance.setPreference")result=null;else{window.mockWrites.push(method);throw Error(method);}return {ok:true,result};}};},{account,snapshot});
 page=context.pages()[0];const api=[];page.on("request",r=>{if(/\/(eo-api|api)\//.test(r.url()))api.push(r.url());});page.on("pageerror",e=>errors.push(String(e)));
 await page.goto(`http://127.0.0.1:${packaged.httpServer.address().port}`);await inbox(page);await page.getByText("Unsorted inbox canary",{exact:false}).waitFor();await context.setOffline(true);await page.waitForFunction(()=>!navigator.onLine);await page.locator(".home-quick-log-trigger").click();await page.locator("#local-inbox-capture").waitFor();await force(page,"local-inbox-capture");await closeSheet(page);await navigateLocal(page,"Home");await page.locator(".home-quick-log-trigger").click();await page.locator(".home-quick-log-grid").getByRole("button",{name:"Inbox",exact:true}).click();await page.locator("#local-inbox-capture").waitFor();await force(page,"local-inbox-capture");assert.deepEqual(await page.evaluate(()=>window.mockWrites),[]);assert.deepEqual(api,[]);assert.deepEqual(errors,[]);
 console.log(JSON.stringify({result:"PASS",businessWrites:0,checks:["shared Inbox list and all status filters","inline capture and universal Log reuse the same form","capture/mark/archive/restore/delete remain read-only","literal content and legacy conversion preserved","320–1280 layout, aligned footer and touch targets","persistent profile offline restart","account/invalid refresh preserve cache and old queue","packaged CSP/native bridge with no API requests"],deviceVerified:false}));
}catch(error){if(context){const p=context.pages()[0];await p.screenshot({path:"tmp/inbox-browser-failure.png",fullPage:true});await fs.writeFile("tmp/inbox-browser-failure.html",await p.content());}throw error;}finally{if(context)await context.close();if(server)await server.close();if(packaged)await new Promise(resolve=>packaged.httpServer.close(resolve));}
