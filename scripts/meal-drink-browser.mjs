import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import {spawn,execFileSync} from "node:child_process";
import {freeLocalPort} from "./local-navigation-browser.mjs";
const {chromium}=await import(process.env.EVAORBIT_PLAYWRIGHT_MODULE||"playwright");
await fs.mkdir("tmp",{recursive:true});
const directory=await fs.mkdtemp(path.resolve("tmp/meal-drink-"));
const files=await Promise.all(["next-env.d.ts","tsconfig.json"].map(async file=>[file,await fs.readFile(file)]));
const screenshot=process.argv.includes("--screenshot");
const drinkName=screenshot?"无糖豆浆":"Milk";
const port=await freeLocalPort(),baseURL="http://127.0.0.1:"+port;
const dist=path.relative(process.cwd(),path.join(directory,"next")).replaceAll("\\","/");
const env={...process.env,EVAORBIT_DATA_BACKEND:"sqlite",EVAORBIT_SQLITE_PATH:path.join(directory,"fixture.db"),EVAORBIT_NEXT_DIST_DIR:dist,VERCEL:""};
const server=spawn(process.execPath,["scripts/dev-local.mjs","--port",String(port)],{env,stdio:["ignore","pipe","pipe"],windowsHide:true});
let log="",browser;
server.stdout.on("data",chunk=>log+=chunk);server.stderr.on("data",chunk=>log+=chunk);
try{
 for(let i=0;!log.includes("Ready in");i++){if(i>150||server.exitCode!==null)throw new Error(log);await new Promise(resolve=>setTimeout(resolve,200));}
 browser=await chromium.launch({channel:"chrome",headless:true});
 const context=await browser.newContext({baseURL,viewport:{width:402,height:874},hasTouch:true,isMobile:true});
 context.setDefaultTimeout(10000);
 const page=await context.newPage(),errors=[];page.on("pageerror",error=>errors.push(String(error)));
 await page.route("**/api/preferences/appearance",r=>r.fulfill({json:{uiLanguage:"en",englishFont:"ibm",colorTheme:"editorial",appearanceMode:"system"}}));
 await page.goto("/food?date=2026-12-18&mealType=breakfast",{waitUntil:"networkidle"});
 for(const data of [
  {name:"Packaged crackers",category:"snack",dataSource:"package_label",servingKcal:140},
  {name:"Fresh toast",category:"staple",dataSource:"manual",servingKcal:150},
  {name:"Quick chicken",category:"dish",dataSource:"package_label",servingKcal:100},
  {name:drinkName,category:"drink",referenceType:"per_100ml",referenceKcal:45},
 ]){
  const response=await page.request.put("/api/food/library",{data});
  assert.ok(response.ok(),await response.text());
 }
 await page.getByRole("button",{name:"Add record"}).click();
 const sheet=page.locator(".form-sheet-layer"), scene=sheet.locator("summary[aria-label='Context']");
 async function pick(kind, name){
  const input=sheet.getByRole("combobox",{name:kind,exact:true});
  await input.fill(name);await sheet.getByRole("option",{name:new RegExp("^"+name)}).click();
 }
 assert.match(await scene.textContent(),/Not selected/);
 await pick("What did you eat?","Packaged crackers");assert.match(await scene.textContent(),/Packaged food/);
 await pick("What did you eat?","Quick chicken");assert.match(await scene.textContent(),/Not selected/);
 await sheet.getByRole("button",{name:/remove.*Quick chicken/i}).click();
 assert.match(await scene.textContent(),/Packaged food/);
 await scene.click();await sheet.getByRole("button",{name:"Homemade",exact:true}).click();
 await pick("What did you eat?","Fresh toast");assert.match(await scene.textContent(),/Homemade/);
 const addDrink=sheet.getByRole("button",{name:"Add a drink"});
 if(screenshot){
  await page.setViewportSize({width:402,height:940});
  await addDrink.scrollIntoViewIfNeeded();
  await page.locator("nextjs-portal").evaluateAll(nodes=>nodes.forEach(node=>node.style.display="none"));
  await page.screenshot({path:path.resolve("tmp","EvaOrbit-add-a-drink-button.png"),animations:"disabled"});
 }
 await addDrink.click();
 await pick("What did you drink?",drinkName);
 await sheet.getByLabel("Amount (mL)",{exact:true}).fill("200");
 await sheet.getByText("90 kcal",{exact:true}).waitFor();
 const drinkRow=sheet.getByRole("list",{name:"Drink with this meal",exact:true}).locator("li");
 assert.equal(await drinkRow.getAttribute("class"),await sheet.getByRole("list",{name:"Selected foods",exact:true}).locator("li").first().getAttribute("class"));
 await drinkRow.getByRole("button",{name:drinkName,exact:true}).click();
 await drinkRow.getByRole("button",{name:"Change drink",exact:true}).waitFor();
 await drinkRow.getByRole("button",{name:drinkName,exact:true}).click();
 for(const width of [320,402]){
  await page.setViewportSize({width,height:874});
  assert(await sheet.evaluate(node=>node.scrollWidth<=node.clientWidth));
 }
 if(screenshot){
  await page.setViewportSize({width:402,height:940});
  await sheet.locator(".form-sheet-body").evaluate(node=>{node.scrollTop=0;});
  await page.locator("nextjs-portal").evaluateAll(nodes=>nodes.forEach(node=>node.style.display="none"));
  const file=path.resolve("tmp","EvaOrbit-meal-with-drink.png");
  await page.screenshot({path:file,animations:"disabled"});
  console.log("SCREENSHOT "+file);
 }
 const saved=page.waitForResponse(r=>r.url().endsWith("/api/food/logs")&&r.request().method()==="POST");
 await sheet.locator(".form-sheet-footer button.primary").click();
 const response=await saved;assert.equal(response.status(),201,await response.text());
 const meal=await response.json();
 assert.equal(meal.scene,"home");assert.equal(meal.estimatedKcal,290);
 assert.equal(meal.mealDrink.name,drinkName);assert.equal(meal.mealDrink.estimatedKcal,90);
 await sheet.waitFor({state:"detached"});
 await page.getByText("随餐饮品："+drinkName+" · 200 mL",{exact:true}).waitFor();
 const drinks=await (await page.request.get("/api/drinks/logs?date=2026-12-18")).json();
 assert.equal(drinks.length,1);assert.equal(drinks[0].id,meal.mealDrink.id);
 assert.equal(drinks[0].occurredAt,meal.occurredAt);
 assert.equal(drinks[0].occurredHasExplicitTime,meal.occurredHasExplicitTime);
 assert.deepEqual(errors,[]);
 console.log("PASS mobile-width automatic and manual scene, optional drink, one paired save and drink history");
}catch(error){console.error(log.slice(-2500));throw error;}
finally{
 await browser?.close();
 if(server.exitCode===null){
  if(process.platform==="win32"){try{execFileSync("taskkill",["/PID",String(server.pid),"/T","/F"],{windowsHide:true,stdio:"ignore"});}catch{}}
  else server.kill();
 }
 for(const [file,before] of files){const current=await fs.readFile(file,"utf8");if(current.includes(dist))await fs.writeFile(file,before);}
}
