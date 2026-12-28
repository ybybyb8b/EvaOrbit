import assert from "node:assert/strict";
import path from "node:path";
import {createServer} from "vite";
import {freeLocalPort} from "./local-navigation-browser.mjs";

const {chromium}=await import(process.env.EVAORBIT_PLAYWRIGHT_MODULE||"playwright");
const port=await freeLocalPort(), origin="http://127.0.0.1:"+port;
const entry=path.resolve("src/drink-variants-fixture.tsx").replaceAll("\\","/");
const nav=path.resolve("src/drink-variants-navigation.ts").replaceAll("\\","/");
const server=await createServer({
  configFile:false,envDir:false,publicDir:false,cacheDir:"node_modules/.vite-drink-variants",
  server:{host:"127.0.0.1",port,strictPort:true,watch:null,hmr:false,fs:{allow:[path.resolve("src"),path.resolve("node_modules")]}},
  resolve:{alias:{"@":path.resolve("src")}},esbuild:{jsx:"automatic"},
  optimizeDeps:{noDiscovery:true,include:["next/link","next/image","react","react-dom","react-dom/client","react/jsx-runtime","react/jsx-dev-runtime","reicon-react"]},
  plugins:[{name:"drink-variants",enforce:"pre",
    resolveId(id){if(id==="/fixture.tsx")return entry;if(id==="next/navigation")return nav;},
    load(id){
      if(id===nav)return 'const router={refresh(){},push(){},back(){}};export const useRouter=()=>router,usePathname=()=>"/food/library",useSearchParams=()=>new URLSearchParams();';
      if(id===entry)return `
        import {createRoot} from "react-dom/client";
        import {FoodLibraryView} from "@/app/food/library/food-library-view";
        import {DrinkRecordEditor} from "@/app/drinks/drink-ui";
        import {FoodDataProvider} from "@/components/food-data-context";
        import {BusinessRequestContext} from "@/components/business-request-context";
        import {LocaleController} from "@/components/locale-controller";
        import {ErrorFeedbackProvider} from "@/components/error-feedback";
        import "@/app/globals.css";
        let item={id:1,name:"TestTea",brand:"Fixture",category:"drink",drinkType:"tea",defaultPortion:"One cup",referenceType:"per_serving",referenceKcal:null,referenceEnergyKj:null,servingWeight:null,servingKcal:300,dataSource:"manual",notes:"",archivedAt:null};
        async function read(url,init={}){
          if(url==="/api/food/library/1"&&init.method==="PATCH"){
            item={...item,...JSON.parse(init.body)};
            window.library=item;
            return Response.json(item);
          }
          if(url==="/api/drinks/logs"&&init.method==="POST"){
            window.saved=JSON.parse(init.body);
            return Response.json({drink:window.saved,limits:[]});
          }
          if(url.startsWith("/api/food/library?"))return Response.json([item]);
          if(url.startsWith("/api/food/catalog?"))return Response.json([{key:"test",name:item.name,placeName:"Fixture",placeId:null,library:item,servingKcal:300}]);
          return Response.json([]);
        }
        const root=createRoot(document.getElementById("root"));
        window.show=drink=>root.render(<LocaleController localOnly defaults={{uiLanguage:location.search.slice(1)}}><ErrorFeedbackProvider>
          <BusinessRequestContext.Provider value={read}><FoodDataProvider read={read} Link="a">
            {drink?<DrinkRecordEditor onClose={()=>{}} onSaved={()=>{}}/>:<FoodLibraryView/>}
          </FoodDataProvider></BusinessRequestContext.Provider>
        </ErrorFeedbackProvider></LocaleController>);
        window.show(false);
      `;
    },
    configureServer(instance){instance.middlewares.use((req,res,next)=>{
      if(!req.url.startsWith("/food/library?"))return next();
      res.setHeader("Content-Type","text/html");
      res.end('<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script type="module" src="/fixture.tsx"></script>');
    });}
  }]
});
let browser;
try{
  await server.listen();
  browser=await chromium.launch({channel:"chrome",headless:true});
  for(const width of [320,402])for(const theme of ["vintage","spectrum"])for(const language of ["zh-CN","en"]){
    const page=await browser.newPage({viewport:{width,height:874},isMobile:true,hasTouch:true,timezoneId:"Asia/Shanghai"});
    page.setDefaultTimeout(4000);
    const errors=[];
    page.on("pageerror",e=>{errors.push(e.message);console.error(e.stack?.slice(0,550));});
    await page.clock.setFixedTime(new Date("2026-12-26T04:00:00Z"));
    await page.addInitScript(value=>{window.process={env:{}};localStorage.setItem("evaorbit.localDesignTheme",value);},theme);
    await page.route("**/*",route=>new URL(route.request().url()).origin===origin&&!route.request().url().startsWith(origin+"/api/")?route.continue():route.abort());
    await page.goto(origin+"/food/library?"+language);
    const en=language==="en";
    try{
    const fits=el=>el.scrollWidth<=el.clientWidth+1&&el.getBoundingClientRect().right<=innerWidth+1;
    const save=()=>page.locator(".form-sheet-footer .primary").click();
    await page.getByText("TestTea",{exact:true}).first().click();
    const fields=page.locator("[data-variant-fields]");
    await fields.getByRole("button").click();
    assert.equal(await page.evaluate(()=>document.documentElement.dataset.theme),theme);
    assert.match(await fields.innerText(),en?/Confidence/:/可信度/);
    const selects=fields.locator("select");
    for(const [i,value] of ["半糖","less_ice","official","medium"].entries()){const select=selects.nth(i);const label=await select.locator("option").evaluateAll((options,v)=>options.find(o=>o.value===v)?.textContent,value);await fields.locator("summary").nth(i).click();await page.locator(".eo-select-option").getByText(label,{exact:true}).click();assert.equal(await select.inputValue(),value);}
    for(const [i,value] of ["210","500","190","225"].entries())await fields.locator("input").nth(i).fill(value);
    assert(await fields.evaluate(fits),"fields overflow");
    await save();
    await page.waitForFunction(()=>window.library?.drinkVariants?.length===1);
    await page.evaluate(()=>window.show(true));
    const search=page.locator("#drink-record-form input[role=combobox]").first();
    await search.fill("TestTea");
    await page.getByRole("option",{name:/TestTea/}).first().click();
    const picker=page.locator("[data-variant-picker]");
    await picker.waitFor();
    assert(await picker.evaluate(fits),"picker overflow");
    assert.match(await picker.innerText(),en?/Official/:/官方/);
    const volume=page.locator("#drink-consumed-volume");
    const output=page.locator("#drink-record-form output");
    await volume.fill("500");
    assert.doesNotMatch(await output.innerText(),/210|300/);
    await picker.getByRole("button").click();
    assert.match(await output.innerText(),/210 kcal/);
    await volume.fill("250");
    assert.doesNotMatch(await output.innerText(),/210|105|300/);
    await volume.fill("");
    await page.locator("#drink-record-form button").filter({hasText:/整份|serving/i}).first().click();
    assert.match(await page.locator("#drink-record-form output").innerText(),/210 kcal/);
    await save();
    await page.waitForFunction(()=>window.saved);
    const saved=await page.evaluate(()=>window.saved);
    assert.deepEqual([saved.foodLibraryId,saved.sugarLevel,saved.temperature,saved.drinkKcalMode,saved.estimatedKcal],[1,"半糖","less_ice","serving",null]);
    }catch(e){console.log((await page.locator("body").innerText()).slice(-420));throw e;}
    assert.deepEqual(errors,[]);console.log("PASS",width,theme,language);await page.close();
  }
}finally{await browser?.close();await server.close();}
