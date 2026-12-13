import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import {createServer} from "vite";
import {freeLocalPort} from "./local-navigation-browser.mjs";

const {chromium}=await import(process.env.EVAORBIT_PLAYWRIGHT_MODULE||"playwright");
const root=await fs.mkdtemp(path.resolve("tmp/cache-first-browser-"));
await fs.writeFile(path.join(root,"index.html"),'<html><body><div id="root"></div><script type="module" src="/main.tsx"></script></body></html>');
await fs.writeFile(path.join(root,"main.tsx"),`
import {createRoot} from 'react-dom/client';
import {BusinessRequestContext} from '@/components/business-request-context';
import {useVisitedDetail} from '@/local-trackers/online-business';
import {WidgetProvider} from '@/components/widgets/widget-context';
import {CatCareWidget} from '@/components/widgets/cat-care-widget';
import {TrainingWidget} from '@/components/widgets/training-widget';
const cats=name=>({pets:[{pet:{id:1,name,isActive:true}}],routines:[],oneTimeTasks:[],timeline:[]});
const training=course=>[{id:1,course,occurredAt:new Date().toISOString(),durationMinutes:15}];
const Link=({children,...props})=><a {...props}>{children}</a>;
let release;
const live=new Promise(resolve=>{release=resolve});
const cachedDetail={title:'Saved detail'};
const request=async(path,init)=>{
  if(init?.cacheOnly)return Response.json(cachedDetail);
  await live;
  if(path==='/api/cats')return Response.json(cats('Updated cat'));
  if(path==='/api/health/training')return Response.json(training('Updated workout'));
  return Response.json({error:'Record removed'},{status:404});
};
const readCache=async path=>Response.json(path==='/api/cats'?cats('Saved cat'):training('Saved workout'));
const environment={request,readCache,Link,canCompleteCare:false,trackers:{list:async()=>[],detail:async()=>({fields:[],entries:[]}),save:async()=>{}}};
function Detail(){const value=useVisitedDetail('/api/memos/12');return <p data-testid="detail">{value.data?.title??value.error??'Loading'}</p>}
createRoot(document.getElementById('root')).render(<><BusinessRequestContext.Provider value={request}><Detail/></BusinessRequestContext.Provider>
  <WidgetProvider cacheScope="fixture" environment={environment}>
    <CatCareWidget widget={{id:'cats',type:'cat-care',petId:1,includeHousehold:false}}/>
    <TrainingWidget widget={{id:'training',type:'training',period:'month'}}/>
  </WidgetProvider><button onClick={release}>Release network</button></>);
`);
const port=await freeLocalPort();
const server=await createServer({configFile:false,root,resolve:{alias:{'@':path.resolve("src")}},esbuild:{jsx:"automatic"},define:{"process.env.EVAORBIT_TIME_ZONE":JSON.stringify("Asia/Shanghai")},server:{host:"127.0.0.1",port,strictPort:true,fs:{allow:[process.cwd()]}}});
let browser;
try{
  await server.listen();
  browser=await chromium.launch({channel:"chrome",headless:true});
  const page=await browser.newPage({viewport:{width:402,height:874}}),errors=[];
  page.setDefaultTimeout(10000); page.on("pageerror",e=>{errors.push(String(e));console.error(e);});
  await page.goto("http://127.0.0.1:"+port);
  for(const title of ["Saved cat","Saved workout","Saved detail"])await page.getByText(title,{exact:title!=="Saved workout"}).waitFor();
  await page.getByRole("button",{name:"Release network"}).dispatchEvent("click");
  for(const title of ["Updated cat","Updated workout","Record removed (HTTP 404) [EO:http_404]"])await page.getByText(title,{exact:title!=="Updated workout"}).waitFor();
  assert.equal(await page.getByText("Saved detail",{exact:true}).count(),0);
  assert.deepEqual(errors,[]);
  console.log("PASS: Cats, Training and visited detail render while the network is held; fresh responses and deletion win.");
}finally{await browser?.close();await server.close();}
