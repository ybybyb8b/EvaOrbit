import assert from "node:assert/strict";
import path from "node:path";
import {createServer} from "vite";
import {freeLocalPort} from "./local-navigation-browser.mjs";

const {chromium}=await import(process.env.EVAORBIT_PLAYWRIGHT_MODULE||"playwright");
const port=await freeLocalPort();
const origin="http://127.0.0.1:"+port;
const entry=path.resolve("src/cache-reentry-fixture.tsx").replaceAll("\\","/");
const navigation=path.resolve("src/cache-reentry-navigation.ts").replaceAll("\\","/");
const server=await createServer({
  define:{"process.env.EVAORBIT_TIME_ZONE":JSON.stringify("Asia/Shanghai")},configFile:false,envDir:false,cacheDir:"node_modules/.vite-eo-reentry",publicDir:false,server:{host:"127.0.0.1",port,strictPort:true,hmr:false,watch:null,fs:{allow:[path.resolve("src"),path.resolve("node_modules")]}},
  resolve:{alias:{"@":path.resolve("src")}},esbuild:{jsx:"automatic"},
  optimizeDeps:{noDiscovery:true,include:["react-markdown","style-to-js","next/image","next/link","react","react-dom","react-dom/client","react/jsx-runtime","react/jsx-dev-runtime","reicon-react"]},
  plugins:[{name:"isolated-cache-entry",enforce:"pre",
    resolveId(id){if(id==="/fixture.tsx")return entry;if(id==="next/navigation")return navigation;},
    load(id){
      if(id===navigation)return 'const router={refresh(){},prefetch(){}};export const useRouter=()=>router,usePathname=()=>"/days",useSearchParams=()=>new URLSearchParams();';
      if(id===entry)return `
        import {createRoot} from "react-dom/client";
        import {useState} from "react";
        import {CatsWorkspace} from "@/local-trackers/cats-workspace";
        import {ChronicleWorkspace} from "@/local-trackers/chronicle-workspace";
        import {InboxWorkspace} from "@/local-trackers/inbox-workspace";
        import {MediaWorkspace} from "@/local-trackers/media-workspace";
        import {SubscriptionsWorkspace} from "@/local-trackers/subscriptions-workspace";
        import {MemoWorkspace} from "@/local-trackers/memo-workspace";
        import {RelationsWorkspace} from "@/local-trackers/relations-workspace";
        import {FoodWorkspace} from "@/local-trackers/food-workspace";
        import {WebDays} from "@/app/days/web-days";
        import {LocaleController} from "@/components/locale-controller";
        import {ErrorFeedbackProvider} from "@/components/error-feedback";
        import {DataChangeReconciler} from "@/components/data-change-reconciler";
        import {viewMemoryOriginal} from "@/app/days/memory-r2-upload";
        import "@/app/globals.css";
        window.viewPhoto=()=>viewMemoryOriginal(fetch,7,9,0);
        const account={accountId:"fixture-account"};
        const day="2026-01-01",capturedAt=day+"T00:00:00Z";
        const history=window.reads=[];
        const source=(module,data)=>async(owner,refresh=false)=>{
          history.push([module,refresh]);
          if(owner!==account)throw Error("wrong owner");
          if(!data||module==="food"&&window.emptyFood&&!refresh)return null;
          return {...data,capturedAt,accountId:owner.accountId};
        };
        const platform={
          catsSnapshot:source("cats",null),
          chronicleSnapshot:source("chronicle",null),
          inboxSnapshot:source("inbox",null),
          mediaSnapshot:source("media",null),
          subscriptionsSnapshot:source("subscriptions",null),
          foodResource:async()=>null,
          memoSnapshot:source("memo",{items:[],complete:true}),
          relationsSnapshot:source("relations",{people:[],details:[]}),
          foodSnapshot:source("food",{foods:[],drinks:[],window:{from:day,to:day},home:{date:day,brief:{foodCount:0,drinkCount:0},limits:[],limitStatuses:[],insights:[]}})
        };
        const modules=[MemoWorkspace,RelationsWorkspace,CatsWorkspace,ChronicleWorkspace,InboxWorkspace,MediaWorkspace,SubscriptionsWorkspace,FoodWorkspace];
        function Test(){
          const [index,setIndex]=useState(-1);
          const Workspace=modules[index];
          const [open,setOpen]=useState(true);
          return <LocaleController localOnly defaults={{uiLanguage:location.search.slice(1)}}>
            <ErrorFeedbackProvider><DataChangeReconciler cacheScope="fixture-account"/>
              <button id="switch" onClick={()=>setOpen(!open)}>Switch</button>
              <button id="next" onClick={()=>setIndex((index+1)%modules.length)}>Next</button>
              {open&&(Workspace?<Workspace account={account} platform={platform}/>:<WebDays initial={[]}/>)}
            </ErrorFeedbackProvider>
          </LocaleController>;
        }
        createRoot(document.getElementById("root")).render(<Test/>);
      `;
    },
    configureServer(instance){instance.middlewares.use((req,res,next)=>{
      if(req.url.startsWith("/days?")){res.setHeader("Content-Type","text/html");res.end('<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script type="module" src="/fixture.tsx"></script>');}
      else next();
    });}
  }]
});
let browser;
try{
  await server.listen();console.log("fixture listening");
  browser=await chromium.launch({channel:"chrome",headless:true});
  for(const theme of ["vintage","spectrum"])for(const language of ["zh-CN","en"]){
    const page=await browser.newPage({viewport:{width:402,height:874}});
    page.setDefaultTimeout(7000);
    const errors=[];
    page.on("pageerror",e=>{errors.push(e.message);console.error(e.message,e.stack);});
    await page.addInitScript(value=>{window.process={env:{}};localStorage.setItem("evaorbit.localDesignTheme",value);},theme);
    let lists=0,categories=0,photos=0,title="Cache A";
    await page.route("**/*",async route=>{
      const {origin:host,pathname}=new URL(route.request().url());
      if(host!==origin)return route.abort();
      if(!pathname.startsWith("/api/"))return route.continue();
      if(pathname.endsWith("/memories"))return route.fulfill({json:{url:"https://"+"a".repeat(32)+".r2.cloudflarestorage.com/fake?v="+ ++photos}});
      if(pathname.endsWith("/categories")){categories++;return route.fulfill({json:[]});}
      if(pathname==="/api/important-dates"){
        if(route.request().method()==="DELETE"){title="";return route.fulfill({json:{ok:true}});}
        lists++;
        return route.fulfill({json:title?[{id:7,title,date:"2020-01-01",recurrence:"yearly",category:"",note:"",archived:false,pinned:true}]:[]});
      }
      return route.abort();
    });
    page.on("console",m=>{if(m.type()==="error")console.log(m.text().slice(0,200));});
    await page.goto(origin+"/days?"+language,{waitUntil:"domcontentloaded"});
    const row=page.getByRole("button",{name:/Cache A · (View and edit|查看与编辑)/});
    await row.waitFor();
    assert.equal(await page.evaluate(()=>document.documentElement.dataset.theme),theme);
    assert.match(await row.getAttribute("aria-label"),language==="en"?/View and edit/:/查看与编辑/);
    const toggle=()=>page.locator("#switch").click();
    await toggle();await toggle();await row.waitFor();
    const afterReturn=[lists,categories];
    const links=await page.evaluate(async()=>[await window.viewPhoto(),await window.viewPhoto()]);
    assert.notEqual(links[0],links[1]);
    await page.waitForTimeout(180);
    console.log(theme,language,{afterReturn,afterPhotos:[lists,categories],photos});
    assert.deepEqual(afterReturn,[1,1]);
    assert.deepEqual([lists,categories,photos],[1,1,2]);
    await toggle();
    await page.context().setOffline(true);
    await page.evaluate(()=>{const now=Date.now;Date.now=()=>now()+61000;document.dispatchEvent(new Event("visibilitychange"));});
    await toggle();await row.waitFor();
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
    assert.deepEqual([lists,categories],[1,1],"offline return must not invalidate or refresh snapshots");
    title="Cache B";
    await page.context().setOffline(false);
    await page.getByRole("button",{name:/Cache B · (View and edit|查看与编辑)/}).waitFor();
    await page.evaluate(()=>fetch("/api/important-dates",{method:"DELETE"}));
    await page.getByRole("button",{name:/Cache B · (View and edit|查看与编辑)/}).waitFor({state:"detached"});
    await toggle();await toggle();await page.waitForTimeout(150);
    assert.equal(await page.getByRole("button",{name:/Cache [AB]/}).count(),0);
    await page.context().setOffline(true);
    const workspaces=["memo","relations","cats","chronicle","inbox","media","subscriptions","food"];
    for(const workspace of workspaces){
      await page.locator("#next").click();
      await page.locator(".local-"+workspace+"-status").waitFor({state:"attached"});
      await page.waitForFunction(name=>window.reads.some(([key])=>key===name),workspace);
      await toggle();await toggle();
      await page.waitForFunction(name=>window.reads.filter(([key])=>key===name).length>=2,workspace);
    }
    const reads=await page.evaluate(()=>window.reads);
    await toggle();await page.evaluate(()=>{window.emptyFood=true;});await toggle();
    await page.getByText(/No downloaded Food|本机没有已下载的饮食数据/).first().waitFor();
    assert.deepEqual([...new Set(reads.filter(([,refresh])=>refresh).map(([key])=>key))],[]);
    assert.deepEqual(reads.map(([name])=>name),workspaces.flatMap(name=>[name,name]));
    await page.context().setOffline(false);
    for(const workspace of ["food",...workspaces.slice(0,-1)]){
      if(workspace!=="food")await page.locator("#next").click();
      await page.waitForFunction(key=>window.reads.some(([name,refresh])=>name===key&&refresh),workspace);
    }
    assert.deepEqual(reads.filter(([,refresh])=>refresh),[]);
    assert.deepEqual(errors,[]);
    await page.close();
  }
}finally{await browser?.close();await server.close();}
