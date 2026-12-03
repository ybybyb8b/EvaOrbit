import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {createServer} from 'vite';
import {freeLocalPort} from './local-navigation-browser.mjs';

const {chromium}=await import(process.env.EVAORBIT_PLAYWRIGHT_MODULE||'playwright');
await fs.mkdir('tmp',{recursive:true});
const root=await fs.mkdtemp(path.resolve('tmp/days-cache-browser-'));
const account={accountId:'10000000-0000-4000-8000-000000000001',email:'days@example.invalid'};
const item={id:7,title:'Cached anniversary',date:'2020-01-01',recurrence:'yearly',category:'Anniversaries',note:'',pinned:true,archived:false,reminderTime:null,reminderDaysBefore:0,createdAt:'2020-01-01T00:00:00Z',updatedAt:'2026-12-03T00:00:00Z',background:{kind:'photo',x:50,y:50,shade:0.2},backgroundImageVersion:'v1'};
const image='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a6hUAAAAASUVORK5CYII=';
const frozen={schemaVersion:1,accountId:account.accountId,revision:1,records:[],outbox:[{mutationId:'untouched-days-queue'}]};
const cached=[['/api/important-dates',[item]],['/api/important-dates/categories',[{name:'Anniversaries',color:'#897181'}]],['/api/important-dates/7/background?v=v1',{image}]];
await fs.writeFile(path.join(root,'index.html'),'<html><head><meta name="viewport" content="width=device-width, initial-scale=1"/></head><body><div id="root"></div><script type="module" src="/main.tsx"></script></body></html>');
await fs.writeFile(path.join(root,'link.tsx'),`import React from 'react';export default function Link(props){return <a {...props}/>;}`);
await fs.writeFile(path.join(root,'navigation.ts'),`export const useRouter=()=>({refresh(){},push(){},back(){}});export const usePathname=()=>'/days';`);
await fs.writeFile(path.join(root,'main.tsx'),`
import React,{useState} from 'react';import {createRoot} from 'react-dom/client';
import {DaysWorkspace} from '@/local-trackers/days-workspace';import {trackerPlatform} from '@/local-trackers/platform';
import {OnlineBusinessProvider} from '@/local-trackers/online-business';import {LocaleController} from '@/components/locale-controller';import {ErrorFeedbackProvider} from '@/components/error-feedback';import '@/app/globals.css';
const account=${JSON.stringify(account)},cached=${JSON.stringify(cached)},frozen=${JSON.stringify(frozen)};
const db=await new Promise(resolve=>{const r=indexedDB.open('eo-tracker-local-v1',1);r.onupgradeneeded=()=>{r.result.createObjectStore('states');r.result.createObjectStore('session');};r.onsuccess=()=>resolve(r.result);});
await new Promise(resolve=>{const tx=db.transaction(['session','states'],'readwrite'),store=tx.objectStore('states');tx.objectStore('session').put(account,'current');store.put(frozen,account.accountId);for(const [p,body]of cached){const key='business:'+account.accountId+':'+p;const r=store.get(key);r.onsuccess=()=>{if(!r.result)store.put({status:200,body,savedAt:Date.now()},key);};}tx.oncomplete=resolve;});db.close();
const platform=trackerPlatform();function App(){const [open,setOpen]=useState(true);return <LocaleController localOnly defaults={{uiLanguage:'en'}}><ErrorFeedbackProvider><OnlineBusinessProvider account={account} platform={platform}><button onClick={()=>setOpen(value=>!value)}>{open?'Leave fixture':'Enter fixture'}</button>{open&&<DaysWorkspace account={account} platform={platform}/>}</OnlineBusinessProvider></ErrorFeedbackProvider></LocaleController>;}createRoot(document.getElementById('root')).render(<App/>);
`);
const port=await freeLocalPort(),errors=[],requests=[];
const server=await createServer({configFile:false,root,publicDir:path.resolve('public'),resolve:{alias:{'@':path.resolve('src'),'next/link':path.join(root,'link.tsx'),'next/navigation':path.join(root,'navigation.ts')}},optimizeDeps:{noDiscovery:true,include:['react','react-dom','react-dom/client','react/jsx-runtime','react/jsx-dev-runtime','reicon-react']},define:{'process.env.EVAORBIT_TIME_ZONE':JSON.stringify('Asia/Shanghai')},esbuild:{jsx:'automatic'},server:{host:'127.0.0.1',port,strictPort:true,fs:{allow:[process.cwd()]}}});
let browser,page,release;let hold=true,fail=false,title='Updated anniversary';
let gate=new Promise(resolve=>{release=resolve;});
async function records(page){return page.evaluate(async account=>{const db=await new Promise(resolve=>{const r=indexedDB.open('eo-tracker-local-v1',1);r.onsuccess=()=>resolve(r.result);});return new Promise(resolve=>{const r=db.transaction('states').objectStore('states').get(account);r.onsuccess=()=>{db.close();resolve(r.result);};});},account.accountId);}
try{
 await server.listen();console.log(JSON.stringify({pid:process.pid,port}));
 browser=await chromium.launch({channel:'chrome',headless:true});const context=await browser.newContext({viewport:{width:402,height:874}});
 await context.route('**/eo-api/**',async route=>{
  const url=new URL(route.request().url());requests.push(url.pathname+url.search);
  if(url.pathname==='/eo-api/session')return route.fulfill({json:{authenticated:true,accountId:account.accountId,onlineBusinessProtocol:1,onlineBusinessAccountAllowed:true}});
  if(hold)await gate;
  if(fail)return route.fulfill({status:503,json:{error:'Days fixture temporarily unavailable'}});
  if(url.pathname.endsWith('/categories'))return route.fulfill({json:cached[1][1]});
  if(url.pathname.endsWith('/background'))return route.fulfill({json:{image}});
  return route.fulfill({json:[{...item,title}]});
 });
 page=await context.newPage();page.setDefaultTimeout(15000);page.on('pageerror',error=>errors.push(String(error)));await page.goto('http://127.0.0.1:'+port);
 await page.getByRole('button',{name:'Cached anniversary · View and edit',exact:true}).waitFor();
 await page.locator('[data-kind="photo"][data-photo="true"]').first().waitFor();
 assert.equal(await page.getByText('Loading your days…',{exact:true}).count(),0);
 assert.equal(requests.filter(p=>p.includes('/background')).length,0,'A cached photo version must not wait for a network read');
 assert.deepEqual(await records(page),frozen);
 await page.getByRole('button',{name:'Leave fixture'}).click();await page.getByRole('button',{name:'Enter fixture'}).click();
 await page.getByRole('button',{name:'Cached anniversary · View and edit',exact:true}).waitFor();
 hold=false;release();
 await page.getByRole('button',{name:'Updated anniversary · View and edit',exact:true}).waitFor();
 // A network failure on re-entry keeps the actual downloaded rows and photo.
 fail=true;await page.getByRole('button',{name:'Leave fixture'}).click();await page.getByRole('button',{name:'Enter fixture'}).click();
 await page.getByRole('button',{name:'Updated anniversary · View and edit',exact:true}).waitFor();await page.locator('.error-banner').waitFor();
 assert.equal(await page.getByText('Loading your days…',{exact:true}).count(),0);
 for(const close of await page.locator('.error-banner-close').all())await close.click();
 await context.setOffline(true);await page.getByRole('button',{name:'Leave fixture'}).click();await page.getByRole('button',{name:'Enter fixture'}).click();await page.getByRole('button',{name:'Updated anniversary · View and edit',exact:true}).waitFor();
 assert.deepEqual(await records(page),frozen);assert.deepEqual(errors,[]);
 for(const width of [402,1280]){await page.setViewportSize({width,height:874});assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));await page.screenshot({path:'tmp/days-cache-'+width+'.png',fullPage:true});}
 await context.setOffline(false);await page.getByRole('button',{name:'Leave fixture'}).click();
 await page.evaluate(async account=>{const db=await new Promise(resolve=>{const r=indexedDB.open('eo-tracker-local-v1',1);r.onsuccess=()=>resolve(r.result);});await new Promise(resolve=>{const tx=db.transaction('states','readwrite'),cursor=tx.objectStore('states').openCursor();cursor.onsuccess=()=>{const row=cursor.result;if(row){if(String(row.key).startsWith('business:'+account+':/api/important-dates'))row.delete();row.continue();}};tx.oncomplete=resolve;});db.close();},account.accountId);
 fail=false;hold=true;title='First download';gate=new Promise(resolve=>{release=resolve;});
 await page.getByRole('button',{name:'Enter fixture'}).click();await page.getByText('Loading your days…',{exact:true}).waitFor();hold=false;release();await page.getByRole('button',{name:'First download · View and edit',exact:true}).waitFor();
 await page.getByRole('button',{name:'Leave fixture'}).click();
 await page.evaluate(async()=>{const db=await new Promise(resolve=>{const r=indexedDB.open('eo-tracker-local-v1',1);r.onsuccess=()=>resolve(r.result);});await new Promise(resolve=>{const tx=db.transaction('session','readwrite');tx.objectStore('session').put({accountId:'other'},'current');tx.oncomplete=resolve;});db.close();});
 await page.getByRole('button',{name:'Enter fixture'}).click();await page.locator('.error-banner').waitFor();assert.equal(await page.getByRole('button',{name:'First download · View and edit',exact:true}).count(),0,'A mismatched session must not display the previous account cache');
 assert.deepEqual(await records(page),frozen);assert.deepEqual(errors,[]);await context.close();
 // Existing Host protocol already exposes offline=true; no new Swift method is needed.
 const native=await browser.newContext({viewport:{width:402,height:874}});
 await native.addInitScript(({cached,account})=>{window.daysBridgeCalls=[];window.EvaOrbitNative={version:1,call:async(method,params)=>{window.daysBridgeCalls.push({method,params});if(method==='host.getInfo')return{ok:true,result:{methods:['business.request']}};if(method!=='business.request'||params.accountId!==account.accountId)throw Error('Unexpected bridge request');if(params.offline){const row=cached.find(([p])=>p===params.path);return{ok:true,result:row?{status:200,body:row[1]}:null};}return new Promise(()=>{});}};},{cached,account});
 const nativePage=await native.newPage();nativePage.on('pageerror',error=>errors.push(String(error)));await nativePage.goto('http://127.0.0.1:'+port);await nativePage.getByRole('button',{name:'Cached anniversary · View and edit',exact:true}).waitFor();await nativePage.locator('[data-kind="photo"][data-photo="true"]').first().waitFor();
 const bridge=await nativePage.evaluate(()=>window.daysBridgeCalls);assert(bridge.some(call=>call.method==='business.request'&&call.params.path==='/api/important-dates'&&call.params.offline===true));assert(!bridge.some(call=>call.method==='business.request'&&call.params.path.includes('/background')&&!call.params.offline));await native.close();assert.deepEqual(errors,[]);
 console.log('PASS: persistent Days/photo render before held network reads; re-entry, refresh, failure/offline, first-download and account guards; existing Native offline bridge; Tracker queue unchanged; 402/1280.');
}catch(error){if(page){console.log((await page.locator('body').innerText()).slice(-3000));await page.screenshot({path:'tmp/days-cache-failure.png',fullPage:true});}throw error;}
finally{release();await browser?.close();await server.close();const {createConnection}=await import('node:net');await new Promise((resolve,reject)=>{const socket=createConnection({host:'127.0.0.1',port});socket.once('connect',()=>{socket.destroy();reject(Error('Test listener remains: '+port));});socket.once('error',resolve);});}
