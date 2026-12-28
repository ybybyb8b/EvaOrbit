import {navigateLocal} from "./local-navigation-browser.mjs";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import {spawnSync} from "node:child_process";
import {pathToFileURL} from "node:url";
import {createServer,preview} from "vite";
import {createServer as createProbe} from "node:net";
const {chromium}=await import(process.env.EVAORBIT_PLAYWRIGHT_MODULE||"playwright");
const profile=await fs.mkdtemp(path.resolve("tmp/food-offline-browser-"));
const fixture=spawnSync(process.execPath,["--experimental-loader",pathToFileURL(path.resolve("scripts/typescript-test-loader.mjs")).href,"--input-type=module","--eval",String.raw`
  import {createFoodLog,listFoodLogs,createFoodPlace,upsertFoodLibraryItem,createFoodDish,listFoodPlaces,searchFoodLibrary,getFoodPlaceDetail} from './src/lib/services/food.ts';
  import {createDrinkLog,listDrinkLogs} from './src/lib/services/drink.ts';
  import {parseNewFoodLog,parseNewDrinkLog,parseFoodPlace,parseFoodLibraryItem,parseFoodDish} from './src/lib/validation.ts';
  import {getFoodDrinkHome} from './src/lib/services/food-drink-home.ts';
  import {dateInEvaOrbit,shiftDate} from './src/lib/time.ts';
  const date=dateInEvaOrbit();
  const place=await createFoodPlace(parseFoodPlace({name:'Offline Place',serviceType:'both',city:'Chengdu',branch:'North',notes:'Place canary note'}));
  await createFoodPlace(parseFoodPlace({name:'Undownloaded Place',serviceType:'food'}));
  const cereal=await upsertFoodLibraryItem(parseFoodLibraryItem({name:'Canary cereal',brand:'Canary brand',foodPlaceId:place.id,category:'snack',referenceType:'per_100g',referenceKcal:400,servingKcal:100}));
  const tea=await upsertFoodLibraryItem(parseFoodLibraryItem({name:'Canary tea',foodPlaceId:place.id,category:'drink',drinkType:'tea',servingKcal:30}));
  const dish=await createFoodDish(parseFoodDish({name:'Food offline canary',kind:'food',foodPlaceId:place.id,foodLibraryId:cereal.id,notes:'Dish canary note'}));
  const menu=await createFoodDish(parseFoodDish({name:'Drink offline canary',kind:'drink',drinkType:'tea',foodPlaceId:place.id,foodLibraryId:tea.id,notes:'Menu canary note'}));
  await createFoodLog(parseNewFoodLog({title:'Food offline canary',foodPlaceId:place.id,foodDishIds:[dish.id],occurredAt:date,occurredHasExplicitTime:false,mealType:'lunch',scene:'other',description:'Historical canary note'}));
  await createDrinkLog(parseNewDrinkLog({name:'Drink offline canary',foodPlaceId:place.id,drinkMenuId:menu.id,drinkType:'tea',occurredAt:date,occurredHasExplicitTime:false,notes:'Historical drink note'}));
  console.log(JSON.stringify({snapshot:{format:'eo-food-readonly-v1',accountId:'10000000-0000-4000-8000-000000000001',capturedAt:new Date().toISOString(),home:await getFoodDrinkHome(),foods:await listFoodLogs({date}),drinks:await listDrinkLogs({date}),window:{from:shiftDate(date,-29),to:date,foodComplete:true,drinkComplete:true}},catalog:{places:await listFoodPlaces('',{limit:200}),library:await searchFoodLibrary('', '', {limit:100}),placesComplete:true,libraryComplete:true},detail:await getFoodPlaceDetail(place.id),items:[cereal,tea]}));
`],{encoding:"utf8",env:{...process.env,EVAORBIT_DATA_BACKEND:"sqlite",EVAORBIT_SQLITE_PATH:path.join(profile,"fixture.db"),VERCEL:""}});
assert.equal(fixture.status,0,fixture.stderr);
const {snapshot,catalog,detail,items}=JSON.parse(fixture.stdout.trim()),account=snapshot.accountId,errors=[],writes=[],cloudReads=[],unexpected=[];
const resource=(kind,key,data)=>({format:'eo-food-resource-v1',accountId:account,capturedAt:snapshot.capturedAt,kind,key,data});
const old={schemaVersion:1,accountId:account,revision:1,records:[],outbox:[{mutationId:"keep-frozen",wire:{payload:{note:"never upload"}}}]};
const tracker={id:1,name:"Offline Tracker form",groupName:"Acceptance",iconType:"default",iconValue:"",updatedAt:snapshot.capturedAt,quickCaptureEnabled:true};
import {buildTimelineEvents,summarizeTimelineDays} from "../src/lib/timeline.ts";
import {defaultCalendarInterpretation} from "../src/lib/calendar-interpretation.ts";
const entry={id:9,trackerId:1,occurredAt:snapshot.capturedAt,endAt:null,values:{},note:"Offline tracker preview",createdAt:snapshot.capturedAt,updatedAt:snapshot.capturedAt};
const field={id:10,trackerId:1,key:"acceptance",name:"Acceptance field",type:"text",required:false,defaultValue:null,options:[],unit:"",precision:0,sortOrder:0,config:{},archivedAt:null};
const availablePort=()=>new Promise((resolve,reject)=>{const probe=createProbe();probe.once("error",reject);probe.listen(0,"127.0.0.1",()=>{const selected=probe.address().port;probe.close(error=>error?reject(error):resolve(selected));});});
const port=await availablePort();
const server=await createServer({configFile:path.resolve("vite.trackers.config.ts"),server:{host:"127.0.0.1",port,strictPort:true}});
let context,packagedServer,offline=false,wrongAccount=false;
async function open(){
  context=await chromium.launchPersistentContext(profile,{channel:"chrome",headless:true,viewport:{width:402,height:874},isMobile:true,hasTouch:true});
  context.setDefaultTimeout(12000);
  await context.addInitScript(isOffline=>{localStorage.setItem("evaorbit.trackerMode","readonly");localStorage.setItem("evaorbit.uiLanguage","en");localStorage.setItem("evaorbit.englishFont","ibm");if(isOffline)Object.defineProperty(window.navigator,"onLine",{configurable:true,get:()=>false});},offline);
  await context.route("**/eo-api/**",async route=>{
    const request=route.request(),url=new URL(request.url());
    if(request.method()!=="GET"){writes.push(url.pathname);return route.fulfill({status:403,body:'{"error":"Forbidden"}'});}
    cloudReads.push(url.pathname);
    if(offline)return route.abort();
    const json=value=>route.fulfill({contentType:"application/json",body:JSON.stringify(value)});
    if(url.pathname==="/eo-api/session")return json({authenticated:true,accountId:wrongAccount?"20000000-0000-4000-8000-000000000002":account,email:"test@example.invalid"});
    if(url.pathname==="/eo-api/food-readonly")return json(snapshot);
    if(url.pathname==="/eo-api/food-readonly/catalog/current")return json(resource("catalog","current",catalog));
    if(url.pathname===`/eo-api/food-readonly/place/${detail.place.id}`)return json(resource("place",String(detail.place.id),detail));
    const library=/^\/eo-api\/food-readonly\/item\/([1-9][0-9]*)$/.exec(url.pathname);
    if(library)return json(resource("item",library[1],items.find(item=>item.id===Number(library[1]))??null));
    const home=/^\/eo-api\/home-readonly\/(day|month|due)\/([^/]+)$/.exec(url.pathname);
    if(home){
      const [,kind,key]=home,events=buildTimelineEvents([],[],[entry],[tracker]);
      const data=kind==="due"?[]:kind==="month"?{month:key,days:summarizeTimelineDays(events),periods:[]}:
        {date:key,events,tasks:[],meals:[],journal:[],sleep:null,activities:[],activityRecords:[],calendarInterpretation:defaultCalendarInterpretation()};
      return json({format:"eo-home-readonly-v1",accountId:account,kind,key,capturedAt:snapshot.capturedAt,data});
    }
    if(url.pathname==="/eo-api/trackers")return json([tracker]);
    if(url.pathname==="/eo-api/trackers/1")return json({tracker,fields:[field],entries:[entry],stats:{total:1},goals:[],reminders:[]});
    return route.fulfill({status:404,body:'{"error":"Not available in fixture"}'});
  });
  const page=context.pages()[0];page.on("pageerror",error=>errors.push(String(error)));page.on("request",request=>{if(!["GET","HEAD"].includes(request.method()))writes.push(request.url());if(new URL(request.url()).pathname.startsWith("/api/food/"))unexpected.push(request.url());});
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}`,{waitUntil:"networkidle"});return page;
}
async function dismissErrors(page){for(const button of await page.getByRole("button",{name:"Dismiss error",exact:true}).all())await button.click();}
async function fixtureConnection(page,online){await page.evaluate(value=>{Object.defineProperty(window.navigator,"onLine",{configurable:true,get:()=>value});window.dispatchEvent(new Event(value?"online":"offline"));},online);}
async function checkPreview(page,id,{submit=true}={}){
  await fixtureConnection(page,false);
  await page.locator(`button[form="${id}"]:disabled`).waitFor();
  if(submit)await page.locator("#"+id).evaluate(form=>form.dispatchEvent(new Event("submit",{bubbles:true,cancelable:true})));
}
async function closeSheet(page){await page.locator(".form-sheet-header button").click();const discard=page.getByRole("button",{name:"Discard and close",exact:true});if(await discard.isVisible())await discard.click();await page.locator(".form-sheet-layer").waitFor({state:"detached"});await fixtureConnection(page,true);}
try{
  await server.listen();console.log(`Temporary Vite listener: ${server.httpServer.address().port}, PID ${process.pid}`);let page=await open();
  await page.evaluate(async({account,old,tracker,field,snapshot,entry})=>{
    const db=await new Promise((resolve,reject)=>{const r=indexedDB.open("eo-tracker-local-v1",1);r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
    await new Promise((resolve,reject)=>{const tx=db.transaction(["states","session"],"readwrite");tx.objectStore("session").put({accountId:account,email:"test@example.invalid"},"current");tx.objectStore("states").put(old,account);tx.objectStore("states").put({format:"eo-trackers-readonly-v1",accountId:account,capturedAt:snapshot.capturedAt,details:[{tracker,fields:[field],entries:[entry],goals:[],reminders:[],stats:{total:1}}]},"readonly:"+account);tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error);});db.close();
  },{account,old,tracker,field,snapshot,entry});
  await page.reload({waitUntil:"networkidle"});
  await dismissErrors(page);await navigateLocal(page,"Food & Drink");
  await page.getByRole("heading",{name:"Food & Drink",exact:true}).waitFor();
  assert.equal(await page.getByText("Development info",{exact:true}).count(),0);
  await page.locator(".mobile-global-header .local-download-button").click();
  await page.getByRole("heading",{name:"Data status",exact:true}).waitFor();
  await page.locator(".form-sheet-header button").click();
  await page.locator(".form-sheet-layer").waitFor({state:"detached"});
  if(process.argv.includes("--navigation-only")){
    await page.getByRole("link",{name:"Food records",exact:true}).click();
    await page.getByRole("heading",{name:"Food offline canary",exact:true}).waitFor();
    await page.locator(".mobile-global-header").getByRole("button",{name:"Back to previous page",exact:true}).click();
    await page.getByRole("link",{name:"Places",exact:true}).click();
    await page.locator(".food-places-page").waitFor();
    await navigateLocal(page,"Food & Drink");
    await page.getByRole("link",{name:"Food records",exact:true}).waitFor();
    await page.getByRole("link",{name:"Drink records",exact:true}).click();
    await page.locator(".mobile-global-header").getByRole("button",{name:"Back to previous page",exact:true}).click();
    await page.getByRole("link",{name:"Places",exact:true}).waitFor();
    console.log("PASS Food navigation: header Back, sidebar resets nested Places, Drink returns to overview");
  }else{
  await page.getByText("Today",{exact:true}).count();
  await page.getByRole("link",{name:"Food records",exact:true}).click();
  await page.getByRole("heading",{name:"Food offline canary",exact:true}).waitFor();
  await page.locator(".food-log-card").filter({has:page.getByRole("heading",{name:"Food offline canary",exact:true})}).locator(".row-actions button").click();
  await page.locator("#food-record-form").waitFor();
  assert.equal(await page.locator('#food-record-form textarea').inputValue(),"Historical canary note");
  await checkPreview(page,"food-record-form");
  await closeSheet(page);
  await page.locator(".mobile-global-header").getByRole("button",{name:"Back to previous page",exact:true}).click();
  await page.getByRole("link",{name:"Drink records",exact:true}).click();
  await page.getByRole("heading",{name:"Drink offline canary",exact:true}).waitFor();
  await page.locator(".drink-record-card").filter({has:page.getByRole("heading",{name:"Drink offline canary",exact:true})}).locator(".drink-record-edit").click();
  await page.locator("#drink-record-form").waitFor();
  assert.equal(await page.locator('#drink-record-form textarea').inputValue(),"Historical drink note");
  await checkPreview(page,"drink-record-form");
  await closeSheet(page);
  await page.locator(".mobile-global-header").getByRole("button",{name:"Back to previous page",exact:true}).click();
  for(const kind of ["Food","Drink"]){
    await page.locator(".home-quick-log-trigger").click();
    await page.getByRole("dialog").getByRole("button",{name:new RegExp(`^Record ${kind.toLowerCase()}`)}).click();
    const id=kind==="Food"?"food-record-form":"drink-record-form";
    await page.locator("#"+id).waitFor();
    await page.locator('.form-sheet-layer[data-state="open"]').waitFor();
    await page.locator(`#${id} input[role="combobox"]`).fill("Temporary form draft");
    if(kind==="Drink") {
      const details=page.getByText("Taste, rating and notes",{exact:true});
      await details.click();
    }
    await page.locator(`#${id} textarea`).fill("Must never upload");
    await checkPreview(page,id);
    await page.waitForFunction(()=>{
      const footer=document.querySelector(".form-sheet-footer");
      const viewport=window.visualViewport;
      return footer&&footer.getBoundingClientRect().bottom<=(viewport?viewport.offsetTop+viewport.height:innerHeight)+1;
    });
    await page.screenshot({path:`tmp/food-shared-${kind.toLowerCase()}-form-mobile.png`,fullPage:true});
    await closeSheet(page);
  }
  for(const width of [402,1280]){
    await page.setViewportSize({width,height:874});await page.evaluate(()=>document.fonts.ready);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
    if(width===402)await page.getByRole("navigation",{name:"Mobile navigation"}).waitFor({state:"visible"});
    await page.screenshot({path:`tmp/food-shared-history-${width}.png`,fullPage:true});
  }
  await page.setViewportSize({width:402,height:874});
  await navigateLocal(page,"Home");
  await dismissErrors(page);
  const trackerCard=page.locator("[data-timeline-card]").filter({hasText:"Offline Tracker form"});
  await trackerCard.locator(":scope > button[aria-expanded=false]").click();
  await trackerCard.getByRole("link",{name:"Open tracker record",exact:true}).click();
  await page.locator("#tracker-entry-form").waitFor();
  assert.equal(await page.locator("#tracker-entry-form textarea").inputValue(),entry.note);
  const trackerForm=page.locator("#tracker-entry-form");
  assert(await trackerForm.locator("fieldset").evaluate(field=>field.disabled));
  assert(await trackerForm.locator("textarea").isDisabled());
  assert.equal(await page.locator('button[form="tracker-entry-form"]').count(),0);
  await trackerForm.evaluate(form=>form.dispatchEvent(new Event("submit",{bubbles:true,cancelable:true})));
  assert(await trackerForm.isVisible());
  assert.deepEqual(writes,[]);
  await closeSheet(page);
  await navigateLocal(page,"Food & Drink");
  await page.getByRole("link",{name:"Places",exact:true}).click();
  await page.locator(".food-place-row").filter({hasText:"Offline Place"}).waitFor();
  await page.locator(".home-quick-log-trigger").click();
  await page.locator("#food-place-create-form").waitFor();
  await checkPreview(page,"food-place-create-form");
  await closeSheet(page);
  await page.locator(".food-place-row").filter({hasText:"Offline Place"}).locator("a").click();
  await page.locator(".food-place-detail-page").waitFor();
  await page.getByText("Place canary note",{exact:true}).waitFor();
  await page.locator(".mobile-global-header").getByRole("button",{name:/^(Edit|编辑)$/}).click();
  await page.locator("#food-place-edit-form").waitFor();
  await checkPreview(page,"food-place-edit-form");
  await closeSheet(page);
  for(const name of ["Food offline canary","Drink offline canary"]){
    await page.locator(".food-dish-copy").filter({hasText:name}).click();
    await page.locator("#food-dish-form").waitFor();
    assert.equal(await page.locator("#food-dish-form input").first().inputValue(),name);
    await checkPreview(page,"food-dish-form");
    await closeSheet(page);
  }
  for(const width of [402,1280]){
    await page.setViewportSize({width,height:874});await page.evaluate(()=>document.fonts.ready);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
    await page.screenshot({path:`tmp/food-place-shared-${width}.png`,fullPage:true});
  }
  await page.setViewportSize({width:402,height:874});
  await page.locator(".food-place-detail-actions a").click();
  await page.locator(".mobile-global-header").getByRole("button",{name:"Back to previous page",exact:true}).click();
  await page.getByRole("link",{name:"Library",exact:true}).click();
  await page.locator(".food-library-page li").filter({hasText:"Canary cereal"}).waitFor();
  await page.locator(".food-library-page li").filter({hasText:"Canary cereal"}).locator("button").first().click();
  await page.locator("#food-library-form").waitFor();
  assert.equal(await page.locator("#food-library-form input").first().inputValue(),"Canary cereal");
  await checkPreview(page,"food-library-form");
  await closeSheet(page);
  await page.locator(".home-quick-log-trigger").click();
  await page.locator("#food-library-form").waitFor();
  assert.equal(await page.locator("#food-library-form input").first().inputValue(),"");
  await checkPreview(page,"food-library-form",{submit:false});
  await closeSheet(page);
  await page.screenshot({path:"tmp/food-library-shared-mobile.png",fullPage:true});
  offline=true;await context.close();context=null;page=await open();
  await dismissErrors(page);await navigateLocal(page,"Food & Drink");
  await page.getByRole("link",{name:"Drink records",exact:true}).click();
  await page.getByRole("heading",{name:"Drink offline canary",exact:true}).waitFor();
  await dismissErrors(page);
  await page.locator(".mobile-global-header").getByRole("button",{name:"Back to previous page",exact:true}).click();
  await page.getByRole("link",{name:"Places",exact:true}).click();
  await page.locator(".food-place-row").filter({hasText:"Offline Place"}).waitFor();
  await dismissErrors(page);
  await page.locator(".food-place-row").filter({hasText:"Offline Place"}).locator("a").click();
  await page.locator(".food-place-detail-page").waitFor();
  await page.getByText("Dish canary note",{exact:true}).waitFor();
  await dismissErrors(page);
  await page.locator(".food-place-detail-actions a").click();
  await page.locator(".food-place-row").filter({hasText:"Undownloaded Place"}).waitFor();
  await dismissErrors(page);
  await page.locator(".food-place-row").filter({hasText:"Undownloaded Place"}).locator("a").click();
  await page.getByRole("button",{name:"Retry",exact:true}).waitFor();
  assert.equal(await page.getByText("店铺不存在",{exact:true}).count(),0);
  assert.deepEqual(await page.evaluate(async account=>{const db=await new Promise(resolve=>{const r=indexedDB.open("eo-tracker-local-v1",1);r.onsuccess=()=>resolve(r.result);});return new Promise(resolve=>{const r=db.transaction("states").objectStore("states").get(account);r.onsuccess=()=>{resolve(r.result);db.close();};});},account),old);
  offline=false;wrongAccount=true;
  await dismissErrors(page);await navigateLocal(page,"Home");
  await dismissErrors(page);await navigateLocal(page,"Food & Drink");
  await page.getByRole("link",{name:"Food records",exact:true}).click();
  await page.getByRole("heading",{name:"Food offline canary",exact:true}).waitFor();
  await dismissErrors(page);
  await page.locator(".mobile-global-header").getByRole("button",{name:"Back to previous page",exact:true}).click();
  await page.getByRole("link",{name:"Places",exact:true}).click();
  await page.locator(".food-place-row").filter({hasText:"Offline Place"}).waitFor();
  const preservedCatalog=await page.evaluate(async key=>{const db=await new Promise(resolve=>{const r=indexedDB.open("eo-tracker-local-v1",1);r.onsuccess=()=>resolve(r.result);});return new Promise(resolve=>{const r=db.transaction("states").objectStore("states").get(key);r.onsuccess=()=>{resolve(r.result);db.close();};});},`food-resource:${account}:catalog:current`);
  assert.equal(preservedCatalog.accountId,account);assert(preservedCatalog.data.places.some(place=>place.name==="Offline Place"));
  assert.equal(writes.length,0,JSON.stringify(writes));assert.equal(errors.length,0,errors.join("\n"));
  assert.equal(unexpected.length,0,JSON.stringify(unexpected));
  assert(!cloudReads.some(url=>url.includes("/api/food/catalog")||url.includes("/api/food/places")));
  console.log("PASS Food browser checks before packaged preview");
  await context.close();context=null;await server.close();
  // Exercise the shipped connect-src:none bundle with a bridge mock, not Vite's development runtime.
  packagedServer=await preview({configFile:path.resolve("vite.trackers.config.ts"),preview:{host:"127.0.0.1",port:await availablePort(),strictPort:true}});
  console.log(`Temporary packaged listener: ${packagedServer.httpServer.address().port}, PID ${process.pid}`);
  context=await chromium.launchPersistentContext(path.join(profile,"packaged"),{channel:"chrome",headless:true,viewport:{width:402,height:874},isMobile:true,hasTouch:true});
  context.setDefaultTimeout(12000);
  await context.addInitScript(({snapshot,catalog,detail,items,tracker,field})=>{
    localStorage.setItem("evaorbit.uiLanguage","en");localStorage.setItem("evaorbit.englishFont","ibm");
    Object.defineProperty(window.navigator,"onLine",{configurable:true,get:()=>false});
    window.mockMutations=[];
    window.EvaOrbitNative={version:1,async call(method,params={}){
      let result=null;
      if(method==="host.getInfo")result={methods:["trackers.getSession","trackers.readOnlySnapshot","trackers.acceptanceStatus","food.readOnlySnapshot","food.readOnlyResource"]};
      else if(method==="appearance.setPreference")result=null;
      else if(method==="trackers.getSession")result={accountId:snapshot.accountId,email:"fixture@example.invalid"};
      else if(method==="trackers.acceptanceStatus")result={pending:1,frozen:1,sqliteVerified:true,backupFile:"synthetic-backup"};
      else if(method==="trackers.readOnlySnapshot")result={format:"eo-trackers-readonly-v1",accountId:snapshot.accountId,capturedAt:snapshot.capturedAt,details:[{tracker,fields:[field],entries:[],goals:[],reminders:[],stats:{total:0}}]};
      else if(method==="food.readOnlySnapshot")result=snapshot;
      else if(method==="food.readOnlyResource"){
        const data=params.kind==="catalog"?catalog:params.kind==="place"?detail:items.find(item=>item.id===Number(params.key))??null;
        result={format:"eo-food-resource-v1",accountId:snapshot.accountId,kind:params.kind,key:params.key,capturedAt:snapshot.capturedAt,data};
      }else{window.mockMutations.push(method);return {ok:false,error:{code:"unexpected_method",message:"Unexpected bridge method in fixture"}};}
      return {ok:true,result};
    }};
  },{snapshot,catalog,detail,items,tracker,field});
  page=context.pages()[0];const network=[];
  page.on("pageerror",error=>errors.push(String(error)));page.on("request",request=>{if(/\/(?:eo-api|api)\//.test(new URL(request.url()).pathname))network.push(request.url());});
  await page.goto(`http://127.0.0.1:${packagedServer.httpServer.address().port}`,{waitUntil:"networkidle"});
  assert.match(await page.locator('meta[http-equiv="Content-Security-Policy"]').getAttribute("content"),/connect-src 'none'/);
  await navigateLocal(page,"Food & Drink");
  await page.getByRole("link",{name:"Places",exact:true}).click();
  await page.locator(".food-place-row").filter({hasText:"Offline Place"}).locator("a").click();
  await page.getByText("Dish canary note",{exact:true}).waitFor();
  await page.locator(".food-place-detail-actions a").click();
  await page.locator(".mobile-global-header").getByRole("button",{name:"Back to previous page",exact:true}).click();
  await page.getByRole("link",{name:"Library",exact:true}).click();
  await page.locator(".food-library-page li").filter({hasText:"Canary cereal"}).waitFor();
  await page.locator(".home-quick-log-trigger").click();
  await page.locator("#food-library-form").waitFor();
  await checkPreview(page,"food-library-form",{submit:false});
  assert.deepEqual(await page.evaluate(()=>window.mockMutations),[]);
  assert.deepEqual(network,[]);assert.equal(errors.length,0,errors.join("\n"));
  console.log(JSON.stringify({result:"PASS",checks:["shared Food/Drink/Places/Library pages","place details, menus, nutrition forms and linked navigation","date-only history and notes","all preview form submissions blocked","contextual Universal Log for Place and Library creation","offline restart and account-mismatch cache retention","undownloaded place is not mistaken for deletion","legacy outbox unchanged","402/1280 layout","packaged CSP bundle with bridge mock and zero API fetches"],writes:writes.length,unexpected,errors}));
  }
}finally{if(context)await context.close();await server.close();if(packagedServer)await new Promise(resolve=>packagedServer.httpServer.close(resolve));}
