import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import {createServer,preview} from "vite";
import {navigateLocal,freeLocalPort} from "./local-navigation-browser.mjs";
const {chromium}=await import(process.env.EVAORBIT_PLAYWRIGHT_MODULE||"playwright");
const profile=await fs.mkdtemp(path.resolve("tmp/chronicle-browser-")),account="10000000-0000-4000-8000-000000000001";
const body="# Small discoveries\n\n"+"A little room to think, and a little time to notice. ".repeat(24)+"\n\n| Moment | Note |\n| --- | --- |\n| Morning | Coffee |\n\n```js\nconst memory = 'keep this';\n```\n\n![Private image](https://example.invalid/private.png)\n\n[External link](https://example.invalid)\n\n<script>alert(1)</script>";
const entries=[{id:1,date:"2026-10-20",title:"An ordinary day, worth remembering",contentMd:body,source:"manual",createdAt:"2026-10-20T00:00:00Z",updatedAt:"2026-10-20T00:00:00Z"},{id:2,date:"2026-10-19",title:"Notes from a conversation about building a life that feels like your own",contentMd:"A thought to return to. 九月的雨。",source:"chatgpt",createdAt:"2026-10-19T00:00:00Z",updatedAt:"2026-10-19T00:00:00Z"}];
entries.push(...Array.from({length:75},(_,index)=>({...entries[0],id:77-index,date:"2026-09-30",title:"September archive "+index,contentMd:"A page of history"})));
const old={schemaVersion:1,accountId:account,revision:1,records:[],outbox:[{mutationId:"chronicle-frozen-canary"}]},writes=[],errors=[],direct=[];
let context,server,packaged,offline=false,wrong=false,invalid=false;
async function open(){
 context=await chromium.launchPersistentContext(profile,{channel:"chrome",headless:true,viewport:{width:402,height:874},isMobile:true,hasTouch:true});context.setDefaultTimeout(12000);
 await context.addInitScript(()=>{localStorage.setItem("evaorbit.uiLanguage","en");localStorage.setItem("evaorbit.englishFont","ibm");});
 await context.route("**/eo-api/**",async route=>{const r=route.request(),p=new URL(r.url()).pathname;
  if(r.method()!=="GET"){writes.push(r.url());return route.fulfill({status:403,body:"{}"});}if(offline)return route.abort();
  const json=value=>route.fulfill({contentType:"application/json",body:JSON.stringify(value)});
  if(p==="/eo-api/session")return json({authenticated:true,accountId:wrong?"20000000-0000-4000-8000-000000000002":account,email:"test@example.invalid"});
  if(p==="/eo-api/chronicle")return json(invalid?[...entries,entries[0]]:entries);
  if(p==="/eo-api/trackers")return json([]);return route.fulfill({status:404,body:'{"error":"Fixture only"}'});
 });
 const page=context.pages()[0];page.on("pageerror",e=>errors.push(String(e)));page.on("request",r=>{if(!["GET","HEAD"].includes(r.method()))writes.push(r.url());if(new URL(r.url()).pathname.startsWith("/api/")||r.url().includes("example.invalid"))direct.push(r.url());});
 await page.goto(`http://127.0.0.1:${server.httpServer.address().port}`,{waitUntil:"networkidle"});return page;
}
async function cache(page,key){return page.evaluate(async key=>{const db=await new Promise(resolve=>{const r=indexedDB.open("eo-tracker-local-v1",1);r.onsuccess=()=>resolve(r.result);});return new Promise(resolve=>{const r=db.transaction("states").objectStore("states").get(key);r.onsuccess=()=>{resolve(r.result);db.close();};});},key);}
async function chronicle(page){await navigateLocal(page,"Chronicle");await page.locator(".chronicle-row").first().waitFor();}
async function closeSheet(page){await page.locator(".form-sheet-header button").click();const discard=page.getByRole("button",{name:"Discard and close",exact:true});if(await discard.isVisible())await discard.click();await page.locator(".form-sheet-layer").waitFor({state:"detached"});}
try{
 server=await createServer({configFile:path.resolve("vite.trackers.config.ts"),server:{host:"127.0.0.1",port:await freeLocalPort(),strictPort:true}});await server.listen();console.log(`Chronicle preview listener ${server.httpServer.address().port}, PID ${process.pid}`);
 let page=await open();await page.evaluate(async({account,old})=>{const db=await new Promise(resolve=>{const r=indexedDB.open("eo-tracker-local-v1",1);r.onsuccess=()=>resolve(r.result);});await new Promise((resolve,reject)=>{const tx=db.transaction(["session","states"],"readwrite");tx.objectStore("session").put({accountId:account,email:"test@example.invalid"},"current");tx.objectStore("states").put(old,account);tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error);});db.close();},{account,old});
 await page.reload({waitUntil:"networkidle"});await chronicle(page);
 for(const width of [320,402,900,1280]){await page.setViewportSize({width,height:874});assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));assert.equal(await page.locator(".chronicle-row-heading strong").first().evaluate(e=>getComputedStyle(e).whiteSpace),"normal");}
 for (const width of [1280,320,402]) {
   await page.setViewportSize({width,height:874});
   await page.waitForTimeout(400);
   assert.equal(await page.locator('.chronicle-page .search-box input[type="month"]').count(),1);
   const fontSize=await page.locator(".chronicle-page .search-box > input").evaluate(input=>parseFloat(getComputedStyle(input).fontSize));
   assert(fontSize >= (width===1280 ? 14 : 16));
   await page.screenshot({path:`tmp/chronicle-list-${width}.png`});
 }
 const search=page.getByRole("textbox",{name:"Search Chronicle titles, content, or date"});
 await search.fill("September archive");
 await page.waitForFunction(()=>document.querySelector(".chronicle-row")?.textContent.includes("September archive 0"));
 const older=page.getByRole("button",{name:"Load older entries",exact:true});
 await older.scrollIntoViewIfNeeded();
 assert.equal(await page.locator(".chronicle-row").count(),50);
 const start=await page.evaluate(()=>scrollY);
 await older.click();
 await page.waitForFunction(()=>document.querySelectorAll(".chronicle-row").length===75);
 assert(Math.abs(await page.evaluate(()=>scrollY)-start)<12);
 assert.equal(await older.count(),0);
 const deep=page.locator(".chronicle-row").nth(66);
 await deep.evaluate(el=>el.scrollIntoView({block:"center"}));
 await page.waitForTimeout(250);
 const scroll=await page.evaluate(()=>scrollY);
 assert(scroll>300);
 await deep.click();
 await page.locator(".chronicle-article").waitFor();
 await page.getByRole("button",{name:"Back to previous page"}).click();
 await page.waitForFunction(top=>document.querySelectorAll(".chronicle-row").length===75&&Math.abs(scrollY-top)<12,scroll);
 assert.equal(await search.inputValue(),"September archive");
 assert.match(await deep.innerText(),/September archive 66/);
 await page.evaluate(()=>window.scrollTo(0,0));
 await search.fill("conversation");await page.waitForFunction(()=>document.querySelectorAll(".chronicle-row").length===1);
 await search.fill("2026-10-20");await page.getByRole("link",{name:/An ordinary day/}).waitFor();assert.equal(await page.locator(".chronicle-row").count(),1);
 await search.fill("2026-10");await page.locator(".chronicle-row").nth(1).waitFor();
 await search.fill("notfound");await page.getByRole("heading",{name:"No matching entries"}).waitFor();await search.fill("");await page.locator(".chronicle-row").nth(1).waitFor();
 await page.locator(".home-quick-log-trigger").click();await page.locator("#chronicle-create-form").waitFor();await page.getByLabel("Title",{exact:true}).fill("Temporary draft");await page.getByLabel("Markdown",{exact:true}).fill("# Preview canary");await page.getByRole("button",{name:"Preview",exact:true}).click();await page.getByRole("heading",{name:"Preview canary"}).waitFor();await closeSheet(page);
 await page.locator(".chronicle-row").first().click();await page.locator(".chronicle-article").waitFor();assert.equal(await page.locator(".chronicle-article img").count(),0);assert.equal(await page.locator(".chronicle-article a").count(),0);assert.equal(await page.locator(".chronicle-article script").count(),0);
 for(const width of [402,1280]){await page.setViewportSize({width,height:874});assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));assert.equal(await page.locator(".chronicle-article").evaluate(e=>getComputedStyle(e).fontSize),"17px");assert(Number.parseFloat(await page.locator("h1.compact-page-title:visible").evaluate(e=>getComputedStyle(e).fontSize))<=36);await page.screenshot({path:`tmp/chronicle-detail-${width}.png`,fullPage:true});}
 await page.getByRole("button",{name:"Edit",exact:true}).click();await page.locator("#chronicle-edit-form").waitFor();assert.equal(await page.getByLabel("Markdown",{exact:true}).inputValue(),body);assert.equal(await page.getByLabel("Date",{exact:true}).inputValue(),"2026-10-20");await closeSheet(page);assert(await page.getByRole("button",{name:"Delete",exact:true}).isEnabled());
 const snapshot=await cache(page,"chronicle-readonly:"+account);assert.deepEqual(snapshot.items,entries);assert.deepEqual(await cache(page,account),old);
 await context.close();context=null;offline=true;page=await open();await chronicle(page);await page.locator(".chronicle-row").first().click();await page.locator(".chronicle-article").waitFor();assert.match(await page.locator(".chronicle-article").innerText(),/Small discoveries/);
 offline=false;wrong=true;await navigateLocal(page,"Trackers");await chronicle(page);await page.getByText("Chronicle account changed",{exact:false}).first().waitFor();assert.deepEqual(await cache(page,"chronicle-readonly:"+account),snapshot);
 wrong=false;invalid=true;for(const close of await page.locator(".error-banner-close").all())await close.click();await page.getByRole("button",{name:/Chronicle:/}).click();await page.getByRole("button",{name:"Refresh",exact:true}).click();await page.getByText("Invalid or incomplete Chronicle snapshot",{exact:false}).first().waitFor();assert.deepEqual(await cache(page,"chronicle-readonly:"+account),snapshot);assert.deepEqual(await cache(page,account),old);
 assert.deepEqual(writes,[]);assert.deepEqual(direct,[]);assert.deepEqual(errors,[]);await context.close();context=null;
 packaged=await preview({configFile:path.resolve("vite.trackers.config.ts"),preview:{host:"127.0.0.1",port:await freeLocalPort(),strictPort:true}});
 context=await chromium.launchPersistentContext(path.join(profile,"packaged"),{channel:"chrome",headless:true,viewport:{width:402,height:874}});
 await context.addInitScript(({account,snapshot})=>{window.mockWrites=[];window.EvaOrbitNative={version:1,call:async(method)=>{let result;if(method==="host.getInfo")result={methods:["trackers.readOnlySnapshot","trackers.acceptanceStatus","chronicle.readOnlySnapshot"]};else if(method==="trackers.getSession")result={accountId:account,email:"test@example.invalid"};else if(method==="chronicle.readOnlySnapshot")result=snapshot;else if(method==="trackers.acceptanceStatus")result={pending:2,frozen:1,sqliteVerified:true};else if(method==="trackers.readOnlySnapshot"||method==="appearance.setPreference")result=null;else{window.mockWrites.push(method);throw Error(method);}return {ok:true,result};}};},{account,snapshot});
 page=context.pages()[0];const api=[];page.on("request",r=>{if(/\/(eo-api|api)\//.test(r.url()))api.push(r.url());});page.on("pageerror",e=>errors.push(String(e)));
 await page.goto(`http://127.0.0.1:${packaged.httpServer.address().port}`);await chronicle(page);await page.locator(".chronicle-row").first().click();await page.getByRole("button",{name:"Edit",exact:true}).click();await page.locator("#chronicle-edit-form").waitFor();assert.deepEqual(await page.evaluate(()=>window.mockWrites),[]);assert.deepEqual(api,[]);assert.deepEqual(errors,[]);
 console.log(JSON.stringify({result:"PASS",businessWrites:0,checks:["shared list/detail/editor and search","appended entries and scroll restored offline","320/402/900/1280 layout","create/edit drafts without saving","date-only and verbatim Markdown","remote Markdown requests blocked","persistent profile offline restart","wrong-account/invalid refresh retains cache and old queue","packaged CSP/native bridge without API fetches"],deviceVerified:false}));
}catch(error){if(context){const p=context.pages()[0];await p.screenshot({path:"tmp/chronicle-browser-failure.png",fullPage:true});await fs.writeFile("tmp/chronicle-browser-failure.html",await p.content());}throw error;}finally{if(context)await context.close();if(server)await server.close();if(packaged)await new Promise(resolve=>packaged.httpServer.close(resolve));}
