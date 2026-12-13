import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import {build,createServer,preview} from "vite";
import {navigateLocal,freeLocalPort} from "./local-navigation-browser.mjs";
const {chromium}=await import(process.env.EVAORBIT_PLAYWRIGHT_MODULE||"playwright");
const profile=await fs.mkdtemp(path.resolve("tmp/memo-browser-")),account="10000000-0000-4000-8000-000000000001";
const body="# Small discoveries\n\n"+"A little room to think, and a little time to notice. ".repeat(24)+"\n\n| Moment | Note |\n| --- | --- |\n| Morning | Coffee |\n\n```js\nconst memory = 'keep this';\n```\n\n![Private image](https://example.invalid/private.png)\n\n[External link](https://example.invalid)\n\n<script>alert(1)</script>";
const entries=[{id:1,date:"2026-10-20",title:"An ordinary day, worth remembering",content:body,type:"note",status:"active",tags:["offline"],eventDate:null,confirmedAt:null,mergedIntoId:null,createdAt:"2026-10-20T00:00:00Z",updatedAt:"2026-10-20T00:00:00Z"},{id:2,date:"2026-10-19",title:"Notes from a conversation about building a life that feels like your own",content:"A thought to return to. 九月的雨。",type:"event",status:"historical",tags:["history"],eventDate:"2026-10-19",confirmedAt:"2026-10-20T01:00:00Z",mergedIntoId:999,createdAt:"2026-10-19T00:00:00Z",updatedAt:"2026-10-19T00:00:00Z"}];
const old={schemaVersion:1,accountId:account,revision:1,records:[],outbox:[{mutationId:"memo-frozen-canary"}]},writes=[],errors=[],direct=[];
let context,server,packaged,offline=false,wrong=false,invalid=false;
async function open(){
 context=await chromium.launchPersistentContext(profile,{channel:"chrome",headless:true,viewport:{width:402,height:874},isMobile:true,hasTouch:true});context.setDefaultTimeout(12000);
 await context.addInitScript(offline=>{localStorage.setItem("evaorbit.uiLanguage","en");localStorage.setItem("evaorbit.englishFont","ibm");if(offline)Object.defineProperty(navigator,"onLine",{configurable:true,value:false});},offline);
 await context.route("**/eo-api/**",async route=>{const r=route.request(),p=new URL(r.url()).pathname;
  if(r.method()!=="GET"){writes.push(r.url());return route.fulfill({status:403,body:"{}"});}if(offline)return route.abort();
  const json=value=>route.fulfill({contentType:"application/json",body:JSON.stringify(value)});
  if(p==="/eo-api/session")return json({authenticated:true,accountId:wrong?"20000000-0000-4000-8000-000000000002":account,email:"test@example.invalid"});
  if(p==="/eo-api/memos")return json(invalid?[...entries,entries[0]]:entries);
  if(p==="/eo-api/trackers")return json([]);return route.fulfill({status:404,body:'{"error":"Fixture only"}'});
 });
 const page=context.pages()[0];page.on("pageerror",e=>errors.push(String(e)));page.on("request",r=>{if(!["GET","HEAD"].includes(r.method()))writes.push(r.url());if(new URL(r.url()).pathname.startsWith("/api/")||r.url().includes("example.invalid"))direct.push(r.url());});
 await page.goto(`http://127.0.0.1:${server.httpServer.address().port}`,{waitUntil:"networkidle"});return page;
}
async function cache(page,key){return page.evaluate(async key=>{const db=await new Promise(resolve=>{const r=indexedDB.open("eo-tracker-local-v1",1);r.onsuccess=()=>resolve(r.result);});return new Promise(resolve=>{const r=db.transaction("states").objectStore("states").get(key);r.onsuccess=()=>{resolve(r.result);db.close();};});},key);}
async function memo(page){
  await navigateLocal(page,"Echo");
  await page.getByRole("heading",{name:"Echo",exact:true}).waitFor();
  const graph=page.getByRole("link",{name:/^Graph/});
  assert.equal(await graph.getAttribute("href"),"/memo/graph");
  await page.getByRole("link",{name:/^Memos/}).click();
  await page.locator(".memo-row").first().waitFor();
}
async function closeSheet(page){await page.locator(".form-sheet-header button").click();const discard=page.getByRole("button",{name:"Discard and close",exact:true});if(await discard.isVisible())await discard.click();await page.locator(".form-sheet-layer").waitFor({state:"detached"});}
async function setOffline(page,offline){
 await page.evaluate(offline=>{Object.defineProperty(navigator,"onLine",{configurable:true,value:!offline});window.dispatchEvent(new Event(offline?"offline":"online"));},offline);
}
async function force(page,id){assert(await page.locator(`button[form="${id}"]`).isDisabled());await page.locator(`#${id}`).evaluate(form=>form.dispatchEvent(new Event("submit",{bubbles:true,cancelable:true})));}
try{
 server=await createServer({configFile:path.resolve("vite.trackers.config.ts"),server:{host:"127.0.0.1",port:await freeLocalPort(),strictPort:true}});await server.listen();console.log(`Memo preview listener ${server.httpServer.address().port}, PID ${process.pid}`);
 let page=await open();await page.evaluate(async({account,old})=>{const db=await new Promise(resolve=>{const r=indexedDB.open("eo-tracker-local-v1",1);r.onsuccess=()=>resolve(r.result);});await new Promise((resolve,reject)=>{const tx=db.transaction(["session","states"],"readwrite");tx.objectStore("session").put({accountId:account,email:"test@example.invalid"},"current");tx.objectStore("states").put(old,account);tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error);});db.close();},{account,old});
 await page.reload({waitUntil:"networkidle"});assert.equal(await page.locator(".local-account-menu").count(),0);
 await navigateLocal(page,"Settings");await page.getByRole("heading",{name:"Settings",exact:true}).waitFor();await page.getByRole("button",{name:/^Account & Backup/}).click();await page.getByRole("heading",{name:"Account & Backup",exact:true}).waitFor();await page.getByText("test@example.invalid",{exact:true}).waitFor();assert(await page.getByRole("button",{name:"Switch account",exact:true}).isVisible());assert(await page.getByRole("button",{name:"Sign out",exact:true}).isVisible());
 await memo(page);
 const rects=await page.locator(".mobile-global-header").evaluate(h=>{const b=h.querySelector(".page-back-button").getBoundingClientRect(),m=h.querySelector(".spaces-drawer-trigger").getBoundingClientRect();return {left:b.right,right:m.left};});assert(rects.left<rects.right);

 for(const width of [402,900,1280]){await page.setViewportSize({width,height:874});assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));}
 await page.screenshot({path:"tmp/memo-list-desktop.png",fullPage:true});await page.setViewportSize({width:402,height:874});await page.screenshot({path:"tmp/memo-list-mobile.png",fullPage:true});
 const search=page.getByRole("searchbox",{name:"Search Memo"});await search.fill("conversation");await page.waitForFunction(()=>document.querySelectorAll(".memo-row").length===1);await search.fill("notfound");await page.getByRole("heading",{name:"No matching Memo"}).waitFor();await search.fill("");await page.locator(".memo-row").nth(1).waitFor();
 await setOffline(page,true);
 await page.locator(".home-quick-log-trigger").click();await page.locator("#memo-create-form").waitFor();await page.getByLabel("Title",{exact:true}).fill("Temporary draft");await page.getByLabel("Content",{exact:true}).fill("# Preview canary");await force(page,"memo-create-form");await closeSheet(page);
 await page.locator(".memo-row").first().click();await page.locator(".long-term-prose").waitFor();await page.getByRole("button",{name:"Back to previous page",exact:true}).click();await page.locator(".memo-row").first().waitFor();await page.locator(".memo-row").first().click();await page.locator(".long-term-prose").waitFor();assert.equal(await page.locator(".long-term-prose img").count(),0);assert.equal(await page.locator(".long-term-prose a").count(),0);assert.equal(await page.locator(".long-term-prose script").count(),0);
 for(const width of [402,1280]){await page.setViewportSize({width,height:874});assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));await page.screenshot({path:`tmp/memo-detail-${width}.png`,fullPage:true});}
 await page.getByRole("button",{name:"Edit",exact:true}).click();await page.locator("#memo-edit-form").waitFor();assert.equal(await page.getByLabel("Content",{exact:true}).inputValue(),body);assert.equal(await page.getByLabel("Event date",{exact:false}).inputValue(),"");await force(page,"memo-edit-form");await closeSheet(page);assert(await page.getByRole("button",{name:"Delete",exact:true}).isDisabled());
 await setOffline(page,false);
 const snapshot=await cache(page,"memo-readonly:"+account);assert.deepEqual(snapshot.items,entries);assert.deepEqual(await cache(page,account),old);
 await context.close();context=null;offline=true;page=await open();await memo(page);await page.locator(".memo-row").first().click();await page.locator(".long-term-prose").waitFor();assert.match(await page.locator(".long-term-prose").innerText(),/Small discoveries/);
 offline=false;wrong=true;await setOffline(page,false);await navigateLocal(page,"Trackers");await memo(page);await page.getByText("Memo account changed",{exact:false}).first().waitFor();assert.deepEqual(await cache(page,"memo-readonly:"+account),snapshot);
 wrong=false;invalid=true;for(const close of await page.locator(".error-banner-close").all())await close.click();await page.getByRole("button",{name:/^Memo: /}).click();await page.getByRole("dialog",{name:"Data status"}).getByRole("button",{name:"Refresh",exact:true}).click();await page.getByText("Invalid or incomplete Memo snapshot",{exact:false}).first().waitFor();assert.deepEqual(await cache(page,"memo-readonly:"+account),snapshot);assert.deepEqual(await cache(page,account),old);
 assert.deepEqual(writes,[]);assert.deepEqual(direct,[]);assert.deepEqual(errors,[]);await context.close();context=null;
 const buildConfig={configFile:path.resolve('vite.trackers.config.ts'),build:{outDir:path.join(profile,'packaged-web')}};
 await build(buildConfig);
 packaged=await preview({...buildConfig,preview:{host:"127.0.0.1",port:await freeLocalPort(),strictPort:true}});
 context=await chromium.launchPersistentContext(path.join(profile,"packaged"),{channel:"chrome",headless:true,viewport:{width:402,height:874}});
 await context.addInitScript(({account,snapshot})=>{Object.defineProperty(navigator,"onLine",{configurable:true,value:false});window.mockWrites=[];window.EvaOrbitNative={version:1,call:async(method)=>{let result;if(method==="host.getInfo")result={methods:["trackers.readOnlySnapshot","trackers.acceptanceStatus","memo.readOnlySnapshot"]};else if(method==="trackers.getSession")result={accountId:account,email:"test@example.invalid"};else if(method==="memo.readOnlySnapshot")result=snapshot;else if(method==="trackers.acceptanceStatus")result={pending:2,frozen:1,sqliteVerified:true};else if(method==="trackers.readOnlySnapshot"||method==="appearance.setPreference")result=null;else{window.mockWrites.push(method);throw Error(method);}return {ok:true,result};}};},{account,snapshot});
 page=context.pages()[0];const api=[];page.on("request",r=>{if(/\/(eo-api|api)\//.test(r.url()))api.push(r.url());});page.on("pageerror",e=>errors.push(String(e)));
 await page.goto(`http://127.0.0.1:${packaged.httpServer.address().port}`);await memo(page);await page.locator(".memo-row").first().click();await page.getByRole("button",{name:"Edit",exact:true}).click();await page.locator("#memo-edit-form").waitFor();await force(page,"memo-edit-form");assert.deepEqual(await page.evaluate(()=>window.mockWrites),[]);assert.deepEqual(api,[]);assert.deepEqual(errors,[]);
 console.log(JSON.stringify({result:"PASS",businessWrites:0,checks:["shared list/detail/editor and search","402/900/1280 layout","create/edit forced-submit guards","date-only/nullable dates and literal Memo content","Settings owns account/export actions; header controls separated","global detail back uses one visible control","persistent profile offline restart","wrong-account/invalid refresh retains cache and old queue","packaged CSP/native bridge without API fetches"],deviceVerified:false}));
}catch(error){if(context){const p=context.pages()[0];await p.screenshot({path:"tmp/memo-browser-failure.png",fullPage:true});await fs.writeFile("tmp/memo-browser-failure.html",await p.content());}throw error;}finally{if(context)await context.close();if(server)await server.close();if(packaged)await new Promise(resolve=>packaged.httpServer.close(resolve));}
