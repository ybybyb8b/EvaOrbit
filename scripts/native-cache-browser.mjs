import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {pathToFileURL} from 'node:url';
import {createServer} from 'vite';
import {freeLocalPort} from './local-navigation-browser.mjs';
const {chromium}=await import(process.env.EVAORBIT_PLAYWRIGHT_MODULE||'playwright');
const root=await fs.mkdtemp(path.resolve('tmp/native-cache-browser-')),account='10000000-0000-4000-8000-000000000001';
const snapshotFile=path.join(root,'relations.json');
const seeded=spawnSync(process.execPath,['--experimental-loader',pathToFileURL(path.resolve('scripts/typescript-test-loader.mjs')).href,'--input-type=module','--eval',`import {writeFileSync} from 'node:fs';import {seedRelations} from './scripts/relations-readonly-fixture.mjs';import {getRelationsReadonlySnapshot} from './src/lib/services/relations-readonly.ts';await seedRelations();writeFileSync(process.env.SNAPSHOT,JSON.stringify(await getRelationsReadonlySnapshot('${account}')));`],{encoding:'utf8',env:{...process.env,EVAORBIT_DATA_BACKEND:'sqlite',EVAORBIT_SQLITE_PATH:path.join(root,'test.db'),EVAORBIT_RELATION_PHOTO_DIR:path.join(root,'photos'),SNAPSHOT:snapshotFile,VERCEL:''}});
assert.equal(seeded.status,0,seeded.stderr||seeded.stdout);
const snapshot=JSON.parse(await fs.readFile(snapshotFile,'utf8')),legacy={schemaVersion:1,accountId:account,revision:1,records:[],outbox:[{mutationId:'preserve-frozen-queue'}]};
await fs.writeFile(path.join(root,'index.html'),'<html><head><meta name="viewport" content="width=device-width, initial-scale=1"/></head><body><div id="root"></div><script type="module" src="/main.tsx"></script></body></html>');
await fs.writeFile(path.join(root,'link.tsx'),`import React from 'react';export default function Link(props){return <a {...props}/>;}`);
await fs.writeFile(path.join(root,'navigation.ts'),`export const useRouter=()=>({refresh(){},push(){},back(){}});export const usePathname=()=>'/relations';`);
await fs.writeFile(path.join(root,'main.tsx'),`
import React,{useState} from 'react';import {createRoot} from 'react-dom/client';
import {LocaleController} from '@/components/locale-controller';import {ErrorFeedbackProvider} from '@/components/error-feedback';
import {RelationsWorkspace} from '@/local-trackers/relations-workspace';import {LocalSyncManager} from '@/local-trackers/sync-manager';import {trackerPlatform} from '@/local-trackers/platform';
import '@/app/globals.css';import '@/app/fonts.css';import '@/local-trackers/style.css';
const account=${JSON.stringify({accountId:account,email:'fixture@example.invalid'})};
const db=await new Promise(resolve=>{const r=indexedDB.open('eo-tracker-local-v1',1);r.onupgradeneeded=()=>{r.result.createObjectStore('states');r.result.createObjectStore('session');};r.onsuccess=()=>resolve(r.result);});
await new Promise(resolve=>{const tx=db.transaction(['session','states'],'readwrite');tx.objectStore('session').put(account,'current');tx.objectStore('states').put(${JSON.stringify(legacy)},account.accountId);tx.oncomplete=resolve;});db.close();
const base=trackerPlatform(),platform={...base,storage:()=>({read:async()=>null,commit:async()=>false}),readOnly:()=>true,refreshReadonly:async()=>{},inspection:async()=>({pending:1,frozen:1,backupFile:'fixture.sqlite3',storage:{databaseBytes:32*1048576,cacheBytes:12*1048576,backupBytes:64*1048576,backupCount:2}}),homeResource:async()=>null,foodSnapshot:async()=>null,healthSnapshot:async()=>null,catsSnapshot:async()=>null,subscriptionsSnapshot:async()=>null,mediaSnapshot:async()=>null,memoSnapshot:async()=>null,chronicleSnapshot:async()=>null,inboxSnapshot:async()=>null,workspaceSnapshot:async()=>null};
function App(){const [view,setView]=useState('relations');return <LocaleController localOnly defaults={{uiLanguage:'en'}}><ErrorFeedbackProvider><main className="page"><button onClick={()=>setView('relations')}>Open relations fixture</button><button onClick={()=>setView('sync')}>Open sync fixture</button>{view==='sync'?<LocalSyncManager account={account} platform={platform}/>:<RelationsWorkspace account={account} platform={platform}/>}</main></ErrorFeedbackProvider></LocaleController>;}createRoot(document.getElementById('root')).render(<App/>);
`);
const port=await freeLocalPort(),errors=[],requests=[],ports=[port];let browser,page,offline=false,wrong=false;
const server=await createServer({configFile:false,root,publicDir:path.resolve('public'),optimizeDeps:{noDiscovery:true,include:['react','react-dom','react-dom/client','react/jsx-runtime','react/jsx-dev-runtime','reicon-react']},resolve:{alias:{'@':path.resolve('src'),'next/link':path.join(root,'link.tsx'),'next/navigation':path.join(root,'navigation.ts')}},define:{'process.env.EVAORBIT_TIME_ZONE':JSON.stringify('Asia/Shanghai')},esbuild:{jsx:'automatic'},server:{host:'127.0.0.1',port,strictPort:true,fs:{allow:[process.cwd()]}}});
async function open(){
 const context=await browser.newContext({storageState:undefined,viewport:{width:402,height:874},isMobile:true,hasTouch:true});
 await context.route('**/eo-api/**',route=>{const request=route.request(),url=new URL(request.url()),p=url.pathname;requests.push({path:p,method:request.method()});if(offline)return route.abort();const json=body=>route.fulfill({json:body});
 if(p==='/eo-api/session')return json({authenticated:true,accountId:wrong?'wrong-account':account,onlineBusinessProtocol:1,onlineBusinessAccountAllowed:true});
 if(p==='/eo-api/relations-readonly')return json(snapshot);
 if(p==='/eo-api/business/important-dates')return json([{id:7,background:{kind:'photo'},backgroundImageVersion:'v2'}]);
 if(p==='/eo-api/business/important-dates/categories')return json([]);
 if(p==='/eo-api/business/important-dates/7/background')return json({image:'data:image/png;base64,abc'});
 if(p==='/eo-api/business/memory-graph/offline')return json({capturedAt:snapshot.capturedAt,complete:true,entities:[],facts:[],sources:[]});
 return route.fulfill({status:503,json:{error:'Fixture has no online data'}});});
 const page=await context.newPage();page.on('pageerror',error=>errors.push(String(error)));page.setDefaultTimeout(15000);await page.goto('http://127.0.0.1:'+port);return {context,page};
}
async function cached(page,key){return page.evaluate(async key=>{const db=await new Promise(resolve=>{const r=indexedDB.open('eo-tracker-local-v1',1);r.onsuccess=()=>resolve(r.result);});return new Promise(resolve=>{const r=db.transaction('states').objectStore('states').get(key);r.onsuccess=()=>{db.close();resolve(r.result);};});},key);}
try{
 await server.listen();console.log(JSON.stringify({pid:process.pid,ports}));browser=await chromium.launch({channel:'chrome',headless:true});const opened=await open(),context=opened.context;page=opened.page;
 await page.locator('.relation-person-row').first().waitFor();await page.locator('a[href="/relations/'+snapshot.people.find(p=>p.name==='Alice Canary').id+'"]').click();await page.getByText('Literal memory note <script>kept as text</script>',{exact:true}).waitFor();
 const saved=await cached(page,'relations-readonly:'+account);assert.deepEqual(saved,snapshot);assert.deepEqual(await cached(page,account),legacy);
 await page.getByRole('button',{name:'Open sync fixture'}).click();await page.getByRole('button',{name:'Update all',exact:true}).click();
 await page.locator('button').filter({hasText:/Days.*Downloaded/}).waitFor();await page.locator('button').filter({hasText:/Memory Graph.*Downloaded/}).waitFor();
 await page.locator('button').filter({hasText:/Trackers.*Editing paused/}).click();await page.getByRole('button',{name:'Storage & safety'}).click();await page.getByText(/Business database: 32.0 MiB/).waitFor();await page.getByText(/Business database: 32.0 MiB/).scrollIntoViewIfNeeded();
 for(const width of [402,1280]){await page.setViewportSize({width,height:874});assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));await page.getByText(/Business database: 32.0 MiB/).scrollIntoViewIfNeeded();await page.screenshot({path:'tmp/native-cache-storage-'+width+'.png',fullPage:true});}
 await page.getByRole('button',{name:'Close',exact:true}).click();
 offline=true;await page.reload();await page.locator('.relation-person-row').first().waitFor();assert.deepEqual(await cached(page,'relations-readonly:'+account),saved);assert.deepEqual(await cached(page,account),legacy);
 for(const close of await page.locator('.error-banner-close').all())await close.click();await page.getByRole('button',{name:'Open sync fixture'}).click();await page.locator('button').filter({hasText:/Days.*Downloaded/}).waitFor();await page.locator('button').filter({hasText:/Memory Graph.*Downloaded/}).waitFor();
 offline=false;wrong=true;await page.getByRole('button',{name:'Open relations fixture'}).click();await page.getByText(/Relations account changed/).first().waitFor();assert.deepEqual(await cached(page,'relations-readonly:'+account),saved);
 assert(requests.every(row=>row.method==='GET'));assert.deepEqual(errors,[]);await context.close();console.log('PASS Relations persistent cache, account failure preservation, frozen queue, Days and Graph update-all/offline inspection, storage details at 402/1280.');
}catch(error){console.log(JSON.stringify({errors,requests}));if(page){console.log((await page.locator("body").innerText()).slice(-4000));await page.screenshot({path:"tmp/native-cache-browser-failure.png",fullPage:true});}throw error;}finally{await browser?.close();await server.close();const {createConnection}=await import('node:net');for(const port of ports)await new Promise((resolve,reject)=>{const socket=createConnection({host:'127.0.0.1',port});socket.once('connect',()=>{socket.destroy();reject(Error('Test port remains open: '+port));});socket.once('error',resolve);});}
