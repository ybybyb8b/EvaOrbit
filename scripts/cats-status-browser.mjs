import assert from "node:assert/strict";
import path from "node:path";
import {createServer} from "vite";
import {freeLocalPort} from "./local-navigation-browser.mjs";

const {chromium}=await import(process.env.EVAORBIT_PLAYWRIGHT_MODULE||"playwright");
const port=await freeLocalPort(), origin="http://127.0.0.1:"+port;
const entry=path.resolve("src/cats-status-fixture.tsx").replaceAll("\\","/");
const nav=path.resolve("src/cats-status-navigation.ts").replaceAll("\\","/");
const server=await createServer({
  configFile:false,envDir:false,publicDir:false,cacheDir:"node_modules/.vite-cats-status",
  server:{host:"127.0.0.1",port,strictPort:true,watch:null,hmr:false,fs:{allow:[path.resolve("src"),path.resolve("node_modules")]}},
  resolve:{alias:{"@":path.resolve("src")}},esbuild:{jsx:"automatic"},
  optimizeDeps:{noDiscovery:true,include:["next/link","next/image","react","react-dom","react-dom/client","react/jsx-runtime","react/jsx-dev-runtime","reicon-react"]},
  plugins:[{name:"cats-status",enforce:"pre",
    resolveId(id){if(id==="/fixture.tsx")return entry;if(id==="next/navigation")return nav;},
    load(id){
      if(id===nav)return 'const router={refresh(){},push(){},back(){}};export const useRouter=()=>router,usePathname=()=>"/cats",useSearchParams=()=>new URLSearchParams();';
      if(id===entry)return `
        import {createRoot} from "react-dom/client";
        import {CatsWorkspace} from "@/local-trackers/cats-workspace";
        import {LocaleController} from "@/components/locale-controller";
        import {ErrorFeedbackProvider} from "@/components/error-feedback";
        import "@/app/globals.css";
        const account={accountId:"fixture"};
        const pets=["Mochi","Luna"].map((name,i)=>({pet:{id:i+1,name,isActive:true,birthday:null},latest:null,nextRoutine:null}));
        const event=(id,petId,title,day)=>({id,petId,title,occurredAt:day+"T04:00:00Z",kind:"event",summary:"",metadata:{},eventType:petId?"care":"cleaning"});
        const timeline=[event(1,1,"Nail trim","2026-12-20"),event(2,2,"洗澡","2026-12-19"),event(3,null,"换砂","2026-12-18")];
        const routines=[{id:1,title:"剪指甲",enabled:true,petId:1,scope:"cat",nextDueDate:"2026-12-25",nextDueAt:"2026-12-25T05:00:00Z",intervalUnit:"week",intervalValue:1}];
        const measurements=[4.2,4,4.3].map((value,i)=>({id:i+4,petId:1,value,measurementType:"Weight",unit:"kg",occurredAt:"2026-12-2"+i+"T04:00:00Z"}));
        const details=pets.map(({pet})=>({pet,routines:[],reminders:[],medications:[],measurements:pet.id===1?measurements:[],timeline:timeline.filter(e=>e.petId===pet.id)}));
        const snapshot={capturedAt:"2026-12-26T04:00:00Z",dashboard:{pets,routines,household:[],oneTimeTasks:[],timeline},details,foods:[],records:[]};
        const platform={catsSnapshot:async()=>snapshot};
        createRoot(document.getElementById("root")).render(<LocaleController localOnly defaults={{uiLanguage:location.search.slice(1)}}><ErrorFeedbackProvider><CatsWorkspace account={account} platform={platform}/></ErrorFeedbackProvider></LocaleController>);
      `;
    },
    configureServer(instance){instance.middlewares.use((req,res,next)=>{
      if(!req.url.startsWith("/cats?"))return next();
      res.setHeader("Content-Type","text/html");
      res.end('<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script type="module" src="/fixture.tsx"></script>');
    });}
  }]
});
let browser;
try{
  await server.listen();
  browser=await chromium.launch({channel:"chrome",headless:true});
  for(const theme of ["vintage","spectrum"])for(const language of ["zh-CN","en"]){
    const page=await browser.newPage({viewport:{width:402,height:874},isMobile:true,hasTouch:true,timezoneId:"Asia/Shanghai"});
    page.setDefaultTimeout(6500);
    const errors=[];
    page.on("pageerror",e=>{errors.push(e.message);console.error(e.message);});
    await page.clock.setFixedTime(new Date("2026-12-26T04:00:00Z"));
    await page.addInitScript(value=>{window.process={env:{}};localStorage.setItem("evaorbit.localDesignTheme",value);},theme);
    await page.route("**/*",route=>new URL(route.request().url()).origin===origin&&!route.request().url().startsWith(origin+"/api/")?route.continue():route.abort());
    await page.goto(origin+"/cats?"+language);
    const card=page.locator("[data-care-status]");
    await card.waitFor();
    assert.equal(await page.evaluate(()=>document.documentElement.dataset.theme),theme);
    const en=language==="en";
    assert.match(await card.innerText(),en?/Overdue/:/已逾期/);
    assert.equal(await card.locator("time").first().getAttribute("datetime"),"2026-12-20");
    await card.getByRole("button",{name:"Luna"}).click();
    assert.equal(await card.locator("tbody tr").count(),1);
    assert.equal(await card.locator("time").getAttribute("datetime"),"2026-12-19");
    await card.getByRole("button",{name:en?"Household":"全家共享"}).click();
    assert.equal(await card.locator("time").getAttribute("datetime"),"2026-12-18");
    assert.match(await card.innerText(),en?/Litter change/:/换猫砂/);
    for(const width of [320,402]){
      await page.setViewportSize({width,height:874});
      assert(await card.evaluate(el=>el.scrollWidth<=el.clientWidth&&el.getBoundingClientRect().right<=innerWidth+1));
    }
    await page.locator("a.cat-card").first().click();
    await page.locator(".cat-tabs button").nth(1).click();
    const chart=page.locator("[data-measurement-trend]");
    await chart.waitFor();
    assert.equal(await chart.locator("circle").count(),3);
    assert.match(await chart.innerText(),en?/Last 3 readings/:/最近 3 次/);
    assert(await chart.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
    assert.deepEqual(errors,[]);
    console.log("PASS",theme,language,"Cats -> scopes -> pet -> Health");
    await page.close();
  }
}finally{await browser?.close();await server.close();}
