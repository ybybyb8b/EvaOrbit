import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import {createServer} from "node:http";
import {createRequire} from "node:module";
import {chromium} from "playwright";
import sharp from "sharp";
const {build}=createRequire(createRequire(import.meta.url).resolve("vite/package.json"))("esbuild");
await fs.mkdir("tmp",{recursive:true});
const dir=await fs.mkdtemp(path.resolve("tmp/journal-mood-healthkit-"));
await fs.writeFile(path.join(dir,"fixture.tsx"),`
import React from "react";
import {createRoot} from "react-dom/client";
import {LocaleController} from "../../src/components/locale-controller";
import {JournalView} from "../../src/app/journal/journal-view";
import {ActionToastViewport} from "../../src/components/action-toast";
import {MarkdownMessage} from "../../src/components/markdown-message";
import {cachedClientFetch,configureClientCache,invalidateClientData} from "../../src/lib/client-data-cache";
import {BusinessRequestContext} from "../../src/components/business-request-context";
import {trackerPlatform} from "../../src/local-trackers/platform";
import {journalAuxiliaryRequest} from "../../src/lib/business-request-policy";
import "../../src/app/globals.css";
const fixtureScope=localStorage.getItem("eoJournalTestScope");
const nativeScope=localStorage.getItem("eoJournalFixtureNativeScope");
const platform=nativeScope&&trackerPlatform();
const nativeRequest=platform&&nativeScope?(path,options)=>platform.businessRequest({accountId:nativeScope,email:"fixture@example.invalid"},path,options):null;
if(nativeScope)Object.defineProperty(navigator,"onLine",{get:()=>localStorage.getItem("eoJournalTestOffline")!=="yes"});
if(fixtureScope){
 configureClientCache(fixtureScope);
 Object.defineProperty(navigator,"onLine",{get:()=>localStorage.getItem("eoJournalTestOffline")!=="yes"});
 const original=window.fetch.bind(window);
 window.fetch=async(input,options)=>{
  const result=await cachedClientFetch(input,options,original,location.origin);
  const method=options?.method??"GET";
  if(result.ok&&String(input).split("?")[0]==="/api/journal"&&["POST","PATCH","DELETE"].includes(method)&&!journalAuxiliaryRequest(String(input),method))invalidateClientData(["journal"]);
  return result;
 };
}
const detail = location.pathname.split("/")[2];
createRoot(document.getElementById("app")!).render(<BusinessRequestContext.Provider value={nativeRequest}><LocaleController localOnly>{location.search.includes("commonmark") ? <MarkdownMessage content={"first\\nsecond"}/> : <JournalView initialId={detail?Number(detail):undefined} initialWrite={location.pathname==="/"} />}<ActionToastViewport/></LocaleController></BusinessRequestContext.Provider>);
`);
await build({entryPoints:[path.join(dir,"fixture.tsx")],outfile:path.join(dir,"fixture.js"),bundle:true,format:"iife",platform:"browser",jsx:"automatic",alias:{"@":path.resolve("src")},banner:{js:"var process={env:{},nextTick:queueMicrotask};"},define:{"process.env.NODE_ENV":'"production"'},external:["/_next/*","/fonts/*","/theme-textures/*","/brand/*","/textures/*","/eva-home-cat.png"]});
const artworkData="data:image/jpeg;base64,"+(await sharp({create:{width:10,height:10,channels:3,background:"#eee"}}).jpeg().toBuffer()).toString("base64");
const server=createServer(async(req,res)=>{
 const url=req.url.split("?",1)[0];
 if(url==="/"||/^\/journal(?:\/\d+)?$/.test(url)){
  if(req.url.includes("nativecsp"))res.setHeader("Content-Security-Policy","img-src 'self' data: blob: https://i0.hdslb.com/bfs/archive/ https://i1.hdslb.com/bfs/archive/ https://i2.hdslb.com/bfs/archive/");
  res.setHeader("Content-Type","text/html; charset=utf-8");res.end('<!doctype html><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/fixture.css"><div id="app"></div><script defer src="/fixture.js"></script>');return;}
 if(["/fixture.js","/fixture.css"].includes(url)){res.setHeader("Content-Type",url.endsWith("js")?"text/javascript":"text/css");res.end(await fs.readFile(path.join(dir,url.slice(1))));return;}
 res.writeHead(404).end();
});
let browser;
try{
 await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
 const url="http://127.0.0.1:"+server.address().port;
 browser=await chromium.launch({executablePath:process.env.EVAORBIT_CHROMIUM_BIN,headless:true,args:["--no-sandbox"]});
 const context=await browser.newContext({viewport:{width:402,height:874},isMobile:true,hasTouch:true});
 const expiredOriginal="https://0123456789abcdef0123456789abcdef.r2.cloudflarestorage.com/private-fixture/original.jpg?X-Amz-Expires=120&X-Amz-Signature=expired-fixture";
 const thumbnailAsset="r2-day:"+"a".repeat(64)+".jpg";
 const thumbnail={kind:"photo",photo:{image:artworkData,asset:thumbnailAsset,taken:null},caption:"Synthetic thumbnail"};
 let originalFetches=0, signingCalls=0, nativeSnapshot=null;
 const nativeReads=[],nativeCopies=new Map();
 await context.route(expiredOriginal, route=>{originalFetches++;return route.fulfill({status:403,body:"Expired synthetic original"});});
 await context.exposeFunction("readNativeJournalFixture",async params=>{
  const {accountId,path,method,offline}=params,key=accountId+":"+path;
  if(path.split("?")[0]!=="/api/journal")throw new Error("Unexpected fixture route");
  if(method==="POST"&&path.includes("photo=1")){signingCalls++;return {status:200,body:{url:expiredOriginal}};}
  if(method==="DELETE"){
   nativeSnapshot=null;
   for(const key of nativeCopies.keys())if(key.startsWith(accountId+":"))nativeCopies.delete(key);
   return {status:200,body:{ok:true}};
  }
  assert.equal(method,"GET");
  nativeReads.push({accountId,path,offline});
  if(offline)return nativeCopies.get(key)??null;
  const entry=path.includes("?id=");
  if(!nativeSnapshot&&entry)return {status:404,body:{error:"Removed"}};
  const response={status:200,body:entry?nativeSnapshot:{items:nativeSnapshot?[nativeSnapshot]:[],next:null}};
  nativeCopies.set(key,response);
  return response;
 });
 await context.addInitScript(()=>{
  if(location.protocol==="about:")return;
  localStorage.setItem("evaorbit.uiLanguage","zh");
  window.operations=[];
  if(location.search.includes("web"))return;
  window.EvaOrbitNative={version:1,async call(method,params){
    if(method==="host.getInfo")return{ok:true,result:{methods:["business.request","healthkit.readJournalMood",...(!location.search.includes("legacy")?["healthkit.syncJournalMood"]:[])]}};
    if(method==="healthkit.readJournalMood"){window.operations.push({method,params});return{ok:true,result:[{sampleId:"21111111-2222-4333-8444-555555555555",score:.2,moodKind:"dailyMood",labels:["calm"],associations:[]}]};}
    if(method==="business.request")return{ok:true,result:await window.readNativeJournalFixture(params)};
    if(method==="navigation.openExternal"){window.operations.push({method,params});return{ok:true,result:{opened:true}};}
    if(method==="healthkit.syncJournalMood"){window.operations.push({method,params});return{ok:true,result:{status:"needsAccess",written:0,pending:0}};}
    return{ok:false,error:{code:"unsupported",message:"Unavailable in fixture"}};
  }};
 });
 const page=await context.newPage();page.setDefaultTimeout(7000);const errors=[];
 page.on("pageerror",err=>errors.push(err.message));
 let saved, forceFailure=true, showSavedPreview=false, pauseSave, dropSaveResponse=false, cacheFixture=false, cacheFailure=false;
 let second,holdCacheRead, usePagination=true, journalGets=0;
 const artworkCalls=[];
 await page.route("**/api/**",async route=>{
   const req=route.request(),pathname=new URL(req.url()).pathname;
   if(pathname==="/api/daily-journal")return route.fulfill({json:[]});
   if(pathname!=="/api/journal")return route.fulfill({json:{}});
   if(cacheFixture&&new URL(req.url()).searchParams.has("photo")){
    assert.deepEqual(req.postDataJSON(),{action:"view",id:1,index:1});
    signingCalls++;
    return route.fulfill({json:{url:expiredOriginal}});
   }
   if(new URL(req.url()).searchParams.has("music")){
    const {action,url}=req.postDataJSON();
    assert.equal(action,"artwork");
    artworkCalls.push(url);
    return route.fulfill({json:{image:url.endsWith("/missing")?null:artworkData}});
   }
   if(req.method()==="GET"){
    const params=new URL(req.url()).searchParams;
    if(cacheFixture){
      journalGets++;if(holdCacheRead)await holdCacheRead;
      if(cacheFailure)return route.fulfill({status:503,json:{error:"Synthetic offline recovery"}});
      if(params.has("id")){
        const visit=params.get("id")==="2"?second:saved;
        return visit?route.fulfill({json:visit}):route.fulfill({status:404,json:{error:"Removed"}});
      }
      return route.fulfill({json:params.has("offset")?{items:second?[second]:[],next:null}:{items:saved?[saved]:[],next:usePagination?20:null}});
    }
    return route.fulfill({json:params.has("id")?saved:{items:showSavedPreview?[saved]:[],next:null}});
   }
   const method=req.method();
   await page.evaluate(method=>window.operations.push({method}),method);
   if(pauseSave)await pauseSave;
   if(dropSaveResponse)return route.abort();
   if(forceFailure)return route.fulfill({status:503,json:{error:"Synthetic journal save failure"}});
   if(method==="DELETE"){
    if(cacheFixture)saved=null;
    return route.fulfill({json:{ok:true}});
   }
   saved={...req.postDataJSON(),id:1,createdAt:"2026-12-22T00:00:00Z",updatedAt:"2026-12-22T00:00:00Z"};
   return route.fulfill({json:saved});
 });
 const button=name=>page.getByRole("button",{name,exact:true});
 const openMood=()=>button("插入心情").click();
 const chooseMood=async()=>{await button("全天").click();await page.getByRole("group",{name:/心情坐标/}).click({position:{x:270,y:46}});};
 await page.goto(url+"?web");await openMood();
 assert.equal(await page.getByRole("checkbox",{name:"同时写入 Apple 健康"}).count(),0);
 assert.equal(await button("Apple 健康").count(),0);
 await page.goto(url+"?legacy");await openMood();
 await button("Apple 健康").waitFor();
 assert.equal(await page.getByRole("checkbox",{name:"同时写入 Apple 健康"}).count(),0);
 await page.goto(url);await openMood();
 const share=page.getByRole("checkbox",{name:"同时写入 Apple 健康"});
 await share.waitFor();assert.equal(await share.isChecked(),false);
 await chooseMood();await share.check();await button("插入").click();
 assert.deepEqual(await page.evaluate(()=>window.operations),[]);
 let unblockSave;
 pauseSave=new Promise(resolve=>{unblockSave=resolve;});
 await button("保存").click();
 await page.locator("#journal-editor[inert][aria-busy='true']").waitFor({state:"attached"});
 assert.equal(await page.locator("#journal-editor button[type='submit']").isDisabled(),true);
 unblockSave();pauseSave=null;
 await page.getByRole("alert").waitFor();
 assert.equal(await page.locator("#journal-editor[inert]").count(),0);
 assert.deepEqual(await page.evaluate(()=>window.operations.map(x=>x.method)),["POST"]);
 forceFailure=false;
 await button("保存").click();
 await page.waitForFunction(()=>window.operations.some(x=>x.method==="healthkit.syncJournalMood"));
 const [mirror]=saved.blocks;assert.equal(mirror.source,"manual");assert.equal(mirror.moodKind,"dailyMood");assert.ok(mirror.healthKitMirrorId);assert.equal(mirror.time,undefined);
 assert.deepEqual(await page.evaluate(()=>window.operations),[{method:"POST"},{method:"POST"},{method:"healthkit.syncJournalMood",params:{}}]);
 await button("编辑").click();
 await page.getByRole("button",{name:"选择卡片"}).click();
 await button("更多工具").click();await button("编辑心情").click();assert.equal(await share.isChecked(),true);
 await page.getByRole("group",{name:/心情坐标/}).click({position:{x:46,y:46}});await button("应用").click();
 await button("保存").click();await page.waitForFunction(()=>window.operations.filter(x=>x.method==="healthkit.syncJournalMood").length===2);
 assert.equal(saved.blocks[0].healthKitMirrorId,mirror.healthKitMirrorId);assert.notEqual(saved.blocks[0].score,mirror.score);
 await button("编辑").click();await openMood();await button("Apple 健康").click();
 await button("平静 全天心情").click();
 await openMood();await button("Apple 健康").click();
 const added=page.getByRole("button",{name:/平静.*已加入/});await added.waitFor();assert.equal(await added.isDisabled(),true);
 await page.keyboard.press("Escape");
 await button("保存").click();await page.waitForFunction(()=>window.operations.filter(x=>x.method==="healthkit.syncJournalMood").length===3);
 const imported=saved.blocks.find(x=>x.source==="apple_health");
 assert.ok(imported?.healthKitSampleId);assert.equal(imported.healthKitMirrorId,undefined);assert.equal(imported.energy,undefined);
 await button("更多").click();await button("删除").click();await button("删除").click();
 await page.waitForFunction(()=>window.operations.filter(x=>x.method==="healthkit.syncJournalMood").length===4);
 // Real shared Journal editor: simulate a mobile viewport resizing and the
 // WebView moving to the document end while its keyboard dismisses.
 for(const width of [402,320]){
  await page.setViewportSize({width,height:874});
  await page.goto(url+"?web");
  await page.evaluate(theme=>{document.documentElement.dataset.theme=theme;},width===402?"vintage":"spectrum");
  const body=page.getByRole("textbox",{name:"Markdown 正文"});
  const before="Before insertion\n\n",after=Array.from({length:50},(_,i)=>"Long paragraph "+i+" with enough words to wrap on mobile.").join("\n\n");
  await body.fill(before+after);
  await body.evaluate((el,offset)=>{el.setSelectionRange(offset,offset);el.dispatchEvent(new Event("select",{bubbles:true}));},before.length);
  await button("插入音乐").click();
  await page.getByLabel("分享链接").fill("https://open.spotify.com/track/synthetic");
  await page.getByLabel("歌曲／专辑").fill("Insertion regression");
  await page.setViewportSize({width,height:510});
  await button("插入").click();
  const inserted=page.locator("[data-journal-block]").filter({hasText:"Insertion regression"});
  await inserted.waitFor();
  const hidden=await page.evaluate(()=>{window.scrollTo(0,document.documentElement.scrollHeight);return document.querySelector("[data-journal-block='1']").getBoundingClientRect().bottom<0;});
  assert.equal(hidden,true,"fixture must reproduce the card hidden above the viewport");
  await page.setViewportSize({width,height:874});
  await page.waitForFunction(()=>{const card=[...document.querySelectorAll("[data-journal-block]")].find(el=>el.textContent.includes("Insertion regression"));const bar=document.querySelector("[data-journal-writing-toolbar]");if(!card||!bar)return false;const rect=card.getBoundingClientRect();return rect.top>=0&&rect.bottom<=bar.getBoundingClientRect().top;});
  assert.equal(await page.locator("[data-journal-block='0']").innerText(),"Before insertion");
  assert.ok((await page.locator("[data-journal-block='2']").innerText()).startsWith("Long paragraph 0"));
  assert.equal(await page.evaluate(()=>document.activeElement?.tagName==="TEXTAREA"),false);
  await page.waitForTimeout(850);
  assert.equal(await page.evaluate(()=>{const card=[...document.querySelectorAll("[data-journal-block]")].find(el=>el.textContent.includes("Insertion regression"));return card.getBoundingClientRect().bottom<=document.querySelector("[data-journal-writing-toolbar]").getBoundingClientRect().top;}),true);
 }
 await page.setViewportSize({width:402,height:874});
 console.log("PASS Journal insertion: middle-of-document card stays visible after simulated keyboard resize and bottom jump in Vintage 402px / Spectrum 320px; text remains intact and keyboard is not focused.");
 // Journal keeps raw Markdown but displays soft breaks and deliberate larger paragraph spacing.
 await page.goto(url+"?web");
 const markdown="第一行\n第二行 **加粗** 和 [链接](https://example.org/)\n\n\n\n下一段\n\n- 列表甲\n- 列表乙\n\n> 引用甲\n> 引用乙\n\n```txt\nkeep\n\n  code\n```";
 const input=page.getByRole("textbox",{name:"Markdown 正文"});
 await input.fill(markdown);
 await button("收起键盘").click();
 async function assertReadLayout(container){
   const first=container.locator(".markdown-content > p").first();
   await first.locator("br").waitFor({state:"attached"});
   assert.equal(await first.locator("strong").innerText(),"加粗");
   assert.equal(await first.locator("a").getAttribute("href"),"https://example.org/");
   assert.equal(await container.locator("[data-journal-blank-lines='2']").count(),1);
   assert.equal(await container.locator(".markdown-content > ul > li").count(),2);
   assert.equal(await container.locator(".markdown-content > blockquote br").count(),1);
   const pre=container.locator(".markdown-content pre");
   assert.equal(await pre.textContent(),"keep\n\n  code");
   assert.equal(await pre.locator("br").count(),0);
   const wrapped=await first.evaluate(el=>{
    const a=document.createRange(),b=document.createRange(),line1=el.firstChild,line2=el.querySelector("strong");
    a.selectNodeContents(line1);b.selectNodeContents(line2);
    return b.getBoundingClientRect().top>a.getBoundingClientRect().top;
   });
   assert.equal(wrapped,true);
 }
 await assertReadLayout(button("编辑正文"));
 await button("保存").click();
 await button("编辑").waitFor();
 assert.equal(saved.blocks[0].markdown,markdown);
 await page.reload();
 await button("编辑").waitFor();
 await assertReadLayout(page);
 await button("编辑").click();await button("编辑正文").click();
 assert.equal(await input.inputValue(),markdown);
 showSavedPreview=true;
 await page.goto(url+"/journal?web");
 await page.locator("article").first().locator(".markdown-content > p br").first().waitFor({state:"attached"});
 await page.goto(url+"/?commonmark");
 const defaultBody=page.locator(".markdown-content > p");
 await defaultBody.waitFor();
 assert.equal(await defaultBody.locator("br").count(),0);
 assert.equal((await defaultBody.innerText()).trim(),"first second");
 console.log("PASS Journal Markdown: visible Return, blank-line spacing, format and code intact, unchanged stored text, touch viewport blur/preview/reload, normal Markdown unchanged.");
 // The real Journal view must load art through the authenticated transport with
 // the installed Host's restrictive img-src, never use remote artwork in DOM.
 const spotify="https://i.scdn.co/image/shared-cover",missing="https://i.scdn.co/image/missing",apple="https://is1-ssl.mzstatic.com/image/thumb/test.jpg";
 const song=(title,url,artwork)=>({kind:"music",title,url,artist:"Synthetic",artwork});
 const track="https://open.spotify.com/track/synthetic";
 saved={...saved,blocks:[song("Track one",track,spotify),song("Track two",track,spotify),song("Missing cover",track,missing),song("Apple cover","https://music.apple.com/us/song/synthetic/1",apple)]};
 await page.goto(url+"/journal/1?nativecsp");
 for(const title of ["Track one","Track two","Apple cover"]){
  const art=button(title).locator("img");
  await art.waitFor();
  await art.evaluate(el=>el.decode());
  assert.equal(await art.getAttribute("src"),artworkData);
 }
 await page.waitForFunction(()=>document.querySelector('button[aria-label="Missing cover"] svg')!==null);
 assert.equal(await button("Missing cover").locator("img").count(),0);
 assert.deepEqual(artworkCalls.sort(),[apple,missing,spotify].sort());
 await button("Track one").click();
 assert.deepEqual((await page.evaluate(()=>window.operations.find(op=>op.method==="navigation.openExternal"))).params,{url:track});
 console.log("PASS Journal artwork: restrictive native image CSP, cached shared covers, fallback icon and link still usable.");
 await page.goto(url+"?web");
 await input.fill("Unconfirmed save draft");
 dropSaveResponse=true;
 await button("保存").click();
 await page.getByText(/先在另一个窗口检查 Journal/).waitFor();
 assert.equal(await page.evaluate(()=>window.operations.filter(op=>op.method==="POST").length),1);
 await button("编辑正文").click();
 assert.equal(await input.inputValue(),"Unconfirmed save draft");
 console.log("PASS uncertain save keeps the draft and directs the user to verify without auto retry.");
 cacheFixture=true;dropSaveResponse=false;forceFailure=false;
 const fakeNote=(id,title)=>({id,title,date:"2026-12-23",time:null,endDate:null,createdAt:"now",updatedAt:"now",blocks:[{kind:"text",markdown:title+" body"}]});
 saved=fakeNote(1,"Cache entry one");saved.blocks.push(thumbnail);second=fakeNote(2,"Cache entry two");
 await page.evaluate(()=>localStorage.setItem("eoJournalTestScope","owner-a"));
 await page.goto(url+"/journal?web");
 await page.getByRole("link",{name:/Cache entry one/}).waitFor();
 await button("加载更多").click();
 await page.getByRole("link",{name:/Cache entry two/}).waitFor();
 await page.getByRole("link",{name:/Cache entry one/}).click();
 await page.getByText("Cache entry one body",{exact:true}).waitFor();
 const readThumbnail=async(page,where)=>{
  const copy=where.getByAltText("Synthetic thumbnail",{exact:true});
  await copy.waitFor();
  assert.equal(await copy.getAttribute("src"),artworkData);
  await copy.evaluate(image=>image.decode());
 };
 await readThumbnail(page,page.locator("article"));
 const expiry=page.waitForResponse(expiredOriginal);
 await button("查看照片").click();
 await expiry;
 await page.getByRole("dialog").waitFor();
 await page.waitForFunction(()=>!document.querySelector('[role="dialog"] img[src*="expired-fixture"]'));
 await readThumbnail(page,page.getByRole("dialog"));
 assert.equal(originalFetches,1,"an expired original has been requested and the thumbnail remains");
 await page.keyboard.press("Escape");
 await page.evaluate(()=>localStorage.setItem("eoJournalTestOffline","yes"));
 const beforeOffline=journalGets;
 await page.goto("about:blank");
 const reopened=await context.newPage();
 await reopened.goto(url+"/journal/1?web");
 await reopened.getByText("Cache entry one body",{exact:true}).waitFor();
 await readThumbnail(reopened,reopened.locator("article"));
 const persistedWeb=await reopened.evaluate(()=>new Promise((resolve,reject)=>{
  const db=indexedDB.open("eo-home-v1",1);
  db.onerror=()=>reject(db.error);db.onsuccess=()=>{
    const handle=db.result;
    const get=handle.transaction("snapshots").objectStore("snapshots").getAll();
    get.onsuccess=()=>{resolve(JSON.stringify(get.result));handle.close();};
    get.onerror=()=>{reject(get.error);handle.close();};
  };
 }));
 assert(persistedWeb.includes(artworkData));
 assert(!persistedWeb.includes("expired-fixture"));
 await reopened.close();
 await page.goto(url+"/journal?web");
 await page.getByRole("link",{name:/Cache entry one/}).waitFor();
 await readThumbnail(page,page.locator("article").first());
 await button("加载更多").click();
 await page.getByRole("link",{name:/Cache entry two/}).waitFor();
 assert.equal(journalGets,beforeOffline);
 await page.evaluate(()=>localStorage.setItem("eoJournalTestScope","owner-b"));
 await page.reload();
 await page.getByRole("alert").waitFor();
 assert.equal(await page.getByRole("link",{name:/Cache entry one/}).count(),0);
 await page.evaluate(()=>{localStorage.setItem("eoJournalTestScope","owner-a");localStorage.removeItem("eoJournalTestOffline");});
 let releaseRead;
 holdCacheRead=new Promise(resolve=>{releaseRead=resolve});
 saved=fakeNote(1,"Updated journal");
 await page.goto(url+"/journal/1?web");
 await page.getByText("Cache entry one body",{exact:true}).waitFor();
 releaseRead();holdCacheRead=null;
 await page.getByText("Updated journal body",{exact:true}).waitFor();
 cacheFailure=true;
 await page.reload();
 await page.getByText("Updated journal body",{exact:true}).waitFor();
 cacheFailure=false;usePagination=false;
 await button("更多").click();await button("删除").click();await button("删除").click();
 await page.waitForURL("**/journal");
 await page.getByText("暂无日记",{exact:true}).waitFor();
 await page.evaluate(()=>localStorage.setItem("eoJournalTestOffline","yes"));
 await page.goto(url+"/journal/1?web");
 await page.getByRole("alert").waitFor();
 assert.equal(await page.getByText("Updated journal body",{exact:true}).count(),0);
 assert.equal(await page.getByAltText("Synthetic thumbnail").count(),0);
 console.log("PASS Journal cache: persisted list, detail and next page across reload, cache-first pending network, failed-refresh fallback, account isolation and deleted detail not reopened offline.");
 const nativeNote=fakeNote(1,"Native synthetic photo");
 nativeNote.blocks.push(thumbnail);nativeSnapshot=nativeNote;
 await page.evaluate(()=>{
  localStorage.removeItem("eoJournalTestScope");
  localStorage.removeItem("eoJournalTestOffline");
  localStorage.setItem("eoJournalFixtureNativeScope","native-owner-a");
 });
 await page.goto(url+"/journal/1");
 await page.getByText("Native synthetic photo body",{exact:true}).waitFor();
 await readThumbnail(page,page.locator("article"));
 await page.goto(url+"/journal");
 await page.getByRole("link",{name:/Native synthetic photo/}).waitFor();
 await readThumbnail(page,page.locator("article"));
 await page.evaluate(()=>localStorage.setItem("eoJournalTestOffline","yes"));
 await page.goto("about:blank");
 const nativeReopened=await context.newPage();
 await nativeReopened.goto(url+"/journal/1");
 await readThumbnail(nativeReopened,nativeReopened.locator("article"));
 assert(nativeReads.some(call=>call.offline&&call.path==="/api/journal?id=1"));
 const signedBefore=signingCalls;
 await nativeReopened.getByRole("button",{name:"查看照片",exact:true}).click();
 await readThumbnail(nativeReopened,nativeReopened.getByRole("dialog"));
 assert.equal(signingCalls,signedBefore,"offline original never calls the bridge for signing");
 assert(JSON.stringify([...nativeCopies.values()]).includes(artworkData));
 assert(!JSON.stringify([...nativeCopies.values()]).includes("expired-fixture"));
 await nativeReopened.evaluate(()=>localStorage.setItem("eoJournalFixtureNativeScope","native-owner-b"));
 await nativeReopened.reload();
 await nativeReopened.getByRole("alert").waitFor();
 assert.equal(await nativeReopened.getByAltText("Synthetic thumbnail").count(),0);
 await nativeReopened.close();
 assert.deepEqual(errors,[]);
 console.log("PASS cached JPEG pixels: Web IndexedDB and native-business bridge fixture serve an already-opened list and detail offline after reopening, no original URL is persisted, expired originals cannot displace the thumbnail.");
 console.log("PASS Journal entry point: old/web compatibility, no draft or failure write, post-save sync, stable edited UUID, selected-day import and duplicate prevention, deletion and denied sharing");
}finally{
 await browser?.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));
}
