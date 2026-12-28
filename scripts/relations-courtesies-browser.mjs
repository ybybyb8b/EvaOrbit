import assert from "node:assert/strict";
import path from "node:path";
import {createServer} from "vite";
import {freeLocalPort} from "./local-navigation-browser.mjs";

const {chromium}=await import(process.env.EVAORBIT_PLAYWRIGHT_MODULE||"playwright");
const port=await freeLocalPort(), origin="http://127.0.0.1:"+port;
const entry=path.resolve("src/relations-courtesies-fixture.tsx").replaceAll("\\","/");
const nav=path.resolve("src/relations-courtesies-navigation.ts").replaceAll("\\","/");
const server=await createServer({
  configFile:false,envDir:false,publicDir:false,cacheDir:"node_modules/.vite-relations-courtesies",
  server:{host:"127.0.0.1",port,strictPort:true,watch:null,hmr:false,fs:{allow:[path.resolve("src"),path.resolve("node_modules")]}},
  resolve:{alias:{"@":path.resolve("src")}},esbuild:{jsx:"automatic"},
  optimizeDeps:{noDiscovery:true,include:["next/link","next/image","react","react-dom","react-dom/client","react/jsx-runtime","react/jsx-dev-runtime","reicon-react"]},
  plugins:[{name:"relations-courtesies",enforce:"pre",
    resolveId(id){if(id==="/fixture.tsx")return entry;if(id==="next/navigation")return nav;},
    load(id){
      if(id===nav)return 'const router={refresh(){},push(){},back(){}};export const useRouter=()=>router,usePathname=()=>"/relations/1",useSearchParams=()=>new URLSearchParams();';
      if(id===entry)return `
        import {createRoot} from "react-dom/client";
        import {RelationPersonContent} from "@/app/relations/[id]/person-content";
        import {RelationsDataProvider} from "@/components/relations-data-context";
        import {buildRelationTimelineEvents} from "@/lib/timeline";
        import {LocaleController} from "@/components/locale-controller";
        import {ErrorFeedbackProvider} from "@/components/error-feedback";
        import "@/app/globals.css";
        const people=["Alice","Bob"].map((name,i)=>({person:{name,id:i+1,relationship:"Friend"},balance:{socialMinor:0,settlementMinor:0}}));
        const old={id:7,eventType:"interaction",amountMinor:null,totalAmountMinor:null,title:"OldMeet",occurredAt:"2026-10-10T04:00:00Z",parties:[{partyType:"person",personId:1,name:"Alice"}],flows:[],items:[],note:"LegacyNote"};
        const events=[old];
        let focused={...old,id:17,title:"OlderFixture",note:"DeepLinkNote"};
        const detail=id=>({...people[id-1],events:events.filter(e=>e.parties.some(p=>p.personId===id)),memoryNotes:[]});
        window.events=events;
        window.timeline=()=>buildRelationTimelineEvents(events,people.map(x=>x.person));
        async function read(url,init={}){
          if(url==="/api/relations/people/1/notes"&&init.method==="POST"){
            (window.noteAttempts??=[]).push(JSON.parse(init.body).content);
            if(window.noteAttempts.length===1)throw new TypeError("Network offline");
            return Response.json({},{status:window.noteAttempts.length===2?503:200});
          }
          if(url.includes("pendingGifts"))return Response.json([]);
          const id=Number(url.split("/").pop());
          if(url==="/api/relations/events/17"){
            if(init.method==="DELETE")focused=null;
            return focused?Response.json(focused):Response.json({},{status:init.method==="DELETE"?200:404});
          }
          if(!init.method){
            const snapshot=Response.json(detail(id));
            if(window.holdNextRead){
              window.holdNextRead=false;
              await new Promise(resolve=>{window.releaseRead=resolve;});
            }
            return snapshot;
          }
          if(init.method==="POST"){
            window.attempts=(window.attempts||0)+1;
            await new Promise(resolve=>setTimeout(resolve,80));
            if(window.rejectSave)return Response.json({error:"Fixture retry"},{status:503});
          }
          if(init.method==="DELETE")events.splice(events.findIndex(e=>e.id===id),1);
          else {
            const event={items:[],flows:[],...JSON.parse(init.body),id:id||8};
            if(init.method==="POST")events.unshift(event);
            else events[events.findIndex(e=>e.id===id)]=event;
          }
          return Response.json({});
        }
        const root=createRoot(document.getElementById("root"));
        window.show=(id,focusEventId)=>root.render(<LocaleController localOnly defaults={{uiLanguage:location.search.slice(1)}}><ErrorFeedbackProvider><RelationsDataProvider read={read} Link="a"><RelationPersonContent key={id+":"+focusEventId} focusEventId={focusEventId} initial={detail(id)} people={people.map(x=>({...x.person,balance:x.balance}))} navigate={()=>{}}/></RelationsDataProvider></ErrorFeedbackProvider></LocaleController>);
        import {HomeCalendarTimeline} from "@/components/home-calendar-timeline";
        window.home=()=>{
          const language=location.search.slice(1);
          const day={date:"2026-12-26",events:window.timeline().slice(0,1),tasks:[],completedItems:[],calendarInterpretation:{categories:[],rules:[]}};
          day.events[0].metadata.note="MemoFixture";
          root.render(<LocaleController localOnly defaults={{uiLanguage:language}}><ErrorFeedbackProvider><HomeCalendarTimeline initialDay={day} initialSummary={{month:"2026-12",days:[]}} language={language} cacheScope="fixture" dueItems={[]}/></ErrorFeedbackProvider></LocaleController>);
        };
        window.show(1);
      `;
    },
    configureServer(instance){instance.middlewares.use((req,res,next)=>{
      if(!req.url.startsWith("/relations/1?"))return next();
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
    page.setDefaultTimeout(3000);
    const errors=[];
    page.on("pageerror",e=>{errors.push(e.message);console.error(e.stack?.slice(0,550));});
    await page.clock.setFixedTime(new Date("2026-12-26T04:00:00Z"));
    await page.addInitScript(value=>{window.process={env:{}};localStorage.setItem("evaorbit.localDesignTheme",value);},theme);
    await page.route("**/*",route=>new URL(route.request().url()).origin===origin&&!route.request().url().startsWith(origin+"/api/")?route.continue():route.abort());
    await page.goto(origin+"/relations/1?"+language);
    const en=language==="en";
    try{
    const click=name=>page.getByText(name,{exact:true}).first().click();
    const box=page.locator("[data-courtesies]");
    const save=()=>page.locator(".form-sheet-footer .primary").click();
    const history=page.locator("[data-person-courtesies]");
    await page.locator("section:has(.relation-note-list) .section-heading button").click();
    const draft=page.locator("textarea").filter({visible:true}).first();
    const content="First line\n\nLast line";
    await draft.fill(content);
    for(let attempt=1;attempt<=2;attempt++){
      await save();
      await page.waitForFunction(n=>window.noteAttempts?.length===n,attempt);
      await page.waitForFunction(()=>!document.querySelector(".form-sheet-footer .primary")?.disabled);
      await page.getByRole("alert").first().waitFor();
      assert.equal(await draft.inputValue(),content);
    }
    await save();
    await draft.waitFor({state:"detached"});
    assert.deepEqual(await page.evaluate(()=>window.noteAttempts),[content,content,content]);
    await page.locator(".page-actions .primary").click();
    await click(en?"Met":"见面");
    await click(en?"Change":"修改");
    await page.getByRole("checkbox",{name:"Bob"}).click();
    await click(en?"Done":"选好了");
    for(const [i,item] of ["Lunch","Coffee","Book"].entries()){
      await box.locator("button").nth(i?1:0).click();
      await box.locator("input[required]").nth(i).fill(item);
      if(i!==1)await box.locator("input[inputmode=decimal]").nth(i).fill(i?"50":"300");
      if(i)await box.getByRole("group",{name:en?"Category":"分类",exact:true}).nth(i).locator("button").nth(i).click();
    }
    await box.getByRole("group",{name:en?"Person":"往来对象",exact:true}).last().locator("button").nth(1).click();
    assert.equal(await page.evaluate(()=>document.documentElement.dataset.theme),theme);
    const fits=el=>el.scrollWidth<=el.clientWidth+1&&el.getBoundingClientRect().right<=innerWidth+1;
    assert(await box.evaluate(fits),"editor overflow");
    await page.evaluate(()=>{window.rejectSave=true;});
    await save();
    await page.getByText("Fixture retry").first().waitFor();
    assert.equal(await box.locator("input[required]").first().inputValue(),"Lunch");
    await page.evaluate(()=>{window.rejectSave=false;});
    await box.evaluate(el=>{
      // A keyboard submission and a second activation before React commits busy.
      const form=el.closest("form");
      form.requestSubmit();
      form.requestSubmit();
    });
    await history.waitFor();
    assert.equal(await page.evaluate(()=>window.attempts),2,"one failure plus one retry");
    assert(await history.evaluate(fits));
    assert.equal(await page.evaluate(()=>window.events.length),2);
    const timeline=await page.evaluate(en=>window.timeline()[0].metadata[en?"exchangeEn":"exchangeZh"],en);
    const alice=await history.locator("p").allTextContents();
    assert.equal(alice.length,2);
    assert.match(alice.join(" "),/Lunch.*300\.00.*Coffee$/);
    await page.evaluate(()=>window.home());
    await page.getByText(/Alice.*Bob/).first().click();
    await page.getByText(/Lunch.*Coffee.*Book/).waitFor();
    const expanded=await page.locator("body").innerText();
    assert(expanded.includes(timeline));
    assert.equal(expanded.split("MemoFixture").length,2);
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
    await page.evaluate(()=>window.show(2));
    await history.getByText(/Book/).waitFor();
    const bob=await history.locator("p").allTextContents();
    assert.equal(bob.length,1);
    for(const line of [...alice,...bob])assert(timeline.includes(line));
    await page.evaluate(()=>window.show(1));
    await page.getByText("LegacyNote").waitFor();
    await page.evaluate(()=>{
      window.holdNextRead=true;
      window.dispatchEvent(new CustomEvent("eo:client-data-changed",{detail:{domains:["relations"]}}));
    });
    await page.waitForFunction(()=>!!window.releaseRead);
    const actions=page.locator(".relation-event-actions").first();
    await actions.locator("button").first().click();
    const coffee=box.locator("input[required]").nth(1);
    assert.equal(await coffee.inputValue(),"Coffee");
    await coffee.fill("Latte");
    await save();
    await history.getByText(/Latte/).waitFor();
    await page.evaluate(async()=>{
      window.releaseRead();
      await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done())));
    });
    assert.match(await history.innerText(),/Latte/,"late refresh must not undo an edit");
    assert.match(await page.evaluate(()=>window.timeline()[0].detail),/Lunch.*Latte.*Book/);
    await actions.locator("button.danger").click();
    await page.locator("button[value=confirm]").click();
    await history.waitFor({state:"detached"});
    assert.deepEqual(await page.evaluate(()=>window.events.map(e=>e.id)),[7]);
    await page.evaluate(()=>window.show(1,17));
    const deep=page.locator("#relation-event-17");
    await deep.getByText("DeepLinkNote").waitFor();
    await deep.locator("button.danger").click();
    await page.locator("button[value=confirm]").click();
    await deep.waitFor({state:"detached"});
    await page.getByText("LegacyNote").waitFor();
    }catch(e){console.log((await page.locator("body").innerText()).slice(-600));throw e;}
    assert.deepEqual(errors,[]);console.log("PASS",theme,language);await page.close();
  }
}finally{await browser?.close();await server.close();}
