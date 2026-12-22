import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import {createServer} from "vite";
import {freeLocalPort} from "./local-navigation-browser.mjs";

const {chromium}=await import(process.env.EVAORBIT_PLAYWRIGHT_MODULE||"playwright");
await fs.mkdir("tmp",{recursive:true});
const root=await fs.mkdtemp(path.resolve("tmp/days-stable-"));
const item={id:7,title:"Anniversary",date:"2020-01-01",recurrence:"yearly",category:"Anniversaries",note:"",pinned:true,archived:false,reminderTime:null,reminderDaysBefore:0,createdAt:"2020-01-01T00:00:00Z",updatedAt:"2026-12-03T00:00:00Z",background:{kind:"photo",x:50,y:50,shade:0.2},backgroundImageVersion:"v1"};
const article={id:3,title:"Weekend diary",date:"2026-12-17",contentMd:Array.from({length:30},(_,i)=>"Passage "+(i+1)+" about coffee and a long walk.").join("\n\n")};
const image="data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a6hUAAAAASUVORK5CYII=";
await fs.writeFile(path.join(root,"index.html"),'<html><head><meta name="viewport" content="width=device-width,initial-scale=1"/></head><body><div id="root"></div><script type="module" src="/main.tsx"></script></body></html>');
await fs.writeFile(path.join(root,"link.tsx"),"import React from 'react';export default function Link(props){return <a {...props}/>;}");
await fs.writeFile(path.join(root,"navigation.ts"),"export const useRouter=()=>({refresh(){},push(){},back(){}});export const usePathname=()=>'/days';");
await fs.writeFile(path.join(root,"main.tsx"),`
import React,{useState} from 'react';import {createRoot} from 'react-dom/client';
import {DatePreview} from '@/app/days/date-preview';
import {LocaleController} from '@/components/locale-controller';
import '@/app/globals.css';
function App(){const [open,setOpen]=useState(false);return <LocaleController localOnly defaults={{uiLanguage:'en'}}><button onClick={()=>setOpen(true)}>Open fixture</button>{open&&<DatePreview item={${JSON.stringify(item)}} today="2026-12-18" onClose={()=>setOpen(false)} onEdit={()=>{}} onMemories={()=>{}}/>}</LocaleController>;}
createRoot(document.getElementById('root')).render(<App/>);
`);
const port=await freeLocalPort();
const server=await createServer({configFile:false,root,publicDir:path.resolve("public"),resolve:{alias:{"@":path.resolve("src"),"next/link":path.join(root,"link.tsx"),"next/navigation":path.join(root,"navigation.ts")}},optimizeDeps:{noDiscovery:true,include:["react","react-dom","react-dom/client","react/jsx-runtime","react/jsx-dev-runtime","reicon-react"]},define:{"process.env.EVAORBIT_TIME_ZONE":JSON.stringify("Asia/Shanghai")},esbuild:{jsx:"automatic"},server:{host:"127.0.0.1",port,strictPort:true,fs:{allow:[process.cwd()]}}});
let browser;const outstanding=new Set();
function gate(){let release;const wait=new Promise(resolve=>{release=()=>{outstanding.delete(release);resolve();};});outstanding.add(release);return {wait,release};}
async function box(el){return el.evaluate(node=>{const r=node.getBoundingClientRect();return {top:r.top,left:r.left,width:r.width,height:r.height};});}
function stable(before,after,keys,label){for(const key of keys)assert.ok(Math.abs(before[key]-after[key])<=1,label+" "+key+": "+before[key]+" -> "+after[key]);}
try{
 await server.listen();
 browser=await chromium.launch({channel:"chrome",headless:true});
 for(const width of [402,1280]){
  const context=await browser.newContext({viewport:{width,height:874},isMobile:width<500,hasTouch:width<500,reducedMotion:"reduce"});
  const page=await context.newPage(),errors=[];page.on("pageerror",error=>errors.push(String(error)));
  const previewGate=gate(),formGate=gate();
  await page.route("**/api/**",async route=>{
   const url=new URL(route.request().url()),pathname=url.pathname;
   if(pathname.endsWith("/background")){await previewGate.wait;return route.fulfill({json:{image}});}
   if(pathname.endsWith("/memories")){await previewGate.wait;return route.fulfill({json:[]});}
   if(pathname.endsWith("/relations/people")){await previewGate.wait;return route.fulfill({json:[{id:15,name:"Alex Test"}]});}
   if(pathname==="/api/important-dates"){await formGate.wait;return route.fulfill({json:[item]});}
   if(pathname==="/api/chronicle")return route.fulfill({json:[article]});
   return route.fulfill({json:[]});
  });
  await page.goto("http://127.0.0.1:"+port);
  await page.getByRole("button",{name:"Open fixture"}).click();
  const preview=page.getByRole("dialog",{name:"Date preview"}),card=preview.locator("article").first();
  await card.waitFor();
  await page.waitForTimeout(400);
  const beforeCard=await box(card),beforeHeader=await box(preview.locator("header").first());
  const settled=Promise.all([page.waitForResponse(r=>r.url().includes("/memories?latest")),page.waitForResponse(r=>r.url().includes("/background?"))]);previewGate.release();await settled;
  await preview.getByRole("link",{name:"Alex Test"}).waitFor();
  await card.locator("img").waitFor();
  await card.locator("img").evaluate(img=>img.decode());
  await page.waitForTimeout(200);
  const afterCard=await box(card),afterHeader=await box(preview.locator("header").first());
  await preview.getByRole("button",{name:"Add memory"}).click();
  const editor=page.getByRole("dialog",{name:"Add memory"});
  await editor.locator("form").waitFor();await page.waitForTimeout(400);
  const beforeForm=await box(editor),beforeRow=await box(editor.locator('input[type="file"]').locator(".."));
  formGate.release();
  await editor.getByRole("button",{name:"Change",exact:true}).waitFor();await page.waitForTimeout(200);
  const afterForm=await box(editor),afterRow=await box(editor.locator('input[type="file"]').locator(".."));
  console.log(JSON.stringify({width,beforeCard,afterCard,beforeForm,afterForm,beforeRow,afterRow}));
  stable(beforeHeader,afterHeader,["top","left"],"preview header");
  stable(beforeCard,afterCard,["top","left","width","height"],"preview card");
  stable(beforeForm,afterForm,["top","left","width","height"],"memory sheet");
  stable(beforeRow,afterRow,["top","left"],"photo row");
  await editor.getByText("Chronicle excerpt",{exact:true}).click();
  const search=editor.getByRole("searchbox",{name:"Search Chronicle"});
  assert.equal(await search.getAttribute("placeholder"),"Keyword or 2026-12-17 / 2026-12");
  for(const query of ["2026-12-17","2026-12","coffee"]){
   const requested=page.waitForRequest(r=>{const u=new URL(r.url());return u.pathname==="/api/chronicle"&&u.searchParams.get("q")===query;});
   await search.fill(query);await requested;
   await editor.getByRole("button",{name:/Weekend diary/}).waitFor();
  }
  await editor.getByRole("button",{name:/Weekend diary/}).click();
  const passages=editor.getByRole("group",{name:"Choose passages",exact:true}),sheetBody=editor.locator(".form-sheet-body");
  await passages.scrollIntoViewIfNeeded();
  await page.waitForTimeout(160);
  const beforePassageScroll=await box(editor);
  const beforeScroll=await sheetBody.evaluate(el=>el.scrollTop),windowTop=await page.evaluate(()=>window.scrollY);
  await passages.hover();
  await page.mouse.wheel(0,400);
  await page.waitForFunction(()=>document.querySelector('[role="group"][aria-label="Choose passages"]')?.scrollTop>0);
  await page.mouse.wheel(0,5000);await page.waitForTimeout(250);
  await page.mouse.wheel(0,500);await page.waitForTimeout(250);
  assert.equal(await sheetBody.evaluate(el=>el.scrollTop),beforeScroll,"scrolling at the end of the passages must not scroll the form");
  assert.equal(await page.evaluate(()=>window.scrollY),windowTop);
  stable(beforePassageScroll,await box(editor),["top","left"],"passage scroll must not move the overlay");
  assert.deepEqual(errors,[]);await context.close();
 }
 console.log("PASS: delayed photo, latest memory, related people and Days list keep both overlays stable at 402/1280px; date/keyword search and independent passage scrolling verified.");
}finally{for(const release of outstanding)release();await browser?.close();await server.close();}
