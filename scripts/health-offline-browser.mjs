import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {pathToFileURL} from 'node:url';
import {createServer,preview} from 'vite';
import {navigateLocal,freeLocalPort} from './local-navigation-browser.mjs';
const {chromium}=await import(process.env.EVAORBIT_PLAYWRIGHT_MODULE||'playwright');
await fs.mkdir('tmp',{recursive:true});
const directory=await fs.mkdtemp(path.resolve('tmp/health-browser-')),snapshotPath=path.join(directory,'snapshot.json'),account='10000000-0000-4000-8000-000000000001';
const seeded=spawnSync(process.execPath,['--experimental-loader',pathToFileURL(path.resolve('scripts/typescript-test-loader.mjs')).href,'--input-type=module','--eval',`import {writeFileSync} from 'node:fs';import {seedHealth} from './scripts/health-readonly-fixture.mjs';import {getHealthReadonlySnapshot} from './src/lib/services/health-readonly.ts';await seedHealth();writeFileSync(process.env.HEALTH_SNAPSHOT,JSON.stringify(await getHealthReadonlySnapshot('${account}')));`],{encoding:'utf8',env:{...process.env,EVAORBIT_DATA_BACKEND:'sqlite',EVAORBIT_SQLITE_PATH:path.join(directory,'isolated.db'),HEALTH_SNAPSHOT:snapshotPath,VERCEL:''}});
assert.equal(seeded.status,0,seeded.stderr||seeded.stdout);
const snapshot=JSON.parse(await fs.readFile(snapshotPath,'utf8')),old={schemaVersion:1,accountId:account,revision:1,records:[],outbox:[{mutationId:'health-frozen-canary'}]};
const savedTraining=snapshot.training[0], originalId=savedTraining.id+1000;
const originalTraining={...savedTraining,id:originalId,notes:'Original workout'};
snapshot.training=[{...savedTraining,sessionDetails:{plan:null,exercises:[],videos:[],workoutLogIds:[originalId]}},originalTraining];
let server,packaged,context,offline=false,wrong=false,invalid=false;const errors=[],writes=[],direct=[];
async function open(){
 context=await chromium.launchPersistentContext(path.join(directory,'profile'),{channel:'chrome',headless:true,viewport:{width:402,height:874},isMobile:true,hasTouch:true});context.setDefaultTimeout(15000);
 await context.addInitScript(()=>{localStorage.setItem('evaorbit.uiLanguage','en');localStorage.setItem('evaorbit.englishFont','ibm');});
 await context.route('**/eo-api/**',route=>{const request=route.request(),p=new URL(request.url()).pathname;if(request.method()!=='GET'){writes.push(request.url());return route.fulfill({status:403,body:'{}'});}if(offline)return route.abort();const json=value=>route.fulfill({contentType:'application/json',body:JSON.stringify(value)});if(p==='/eo-api/session')return json({authenticated:true,accountId:wrong?'20000000-0000-4000-8000-000000000002':account});if(p==='/eo-api/health-readonly')return json(invalid?{...snapshot,weights:[...snapshot.weights,snapshot.weights[0]]}:snapshot);return route.fulfill({status:404,body:'{}'});});
 const page=context.pages()[0];page.on('pageerror',e=>errors.push(String(e)));page.on('request',r=>{if(!['GET','HEAD'].includes(r.method()))writes.push(r.url());if(new URL(r.url()).pathname.startsWith('/api/'))direct.push(r.url());});
 await page.goto(`http://127.0.0.1:${server.httpServer.address().port}`,{waitUntil:'networkidle'});return page;
}
async function cache(page,key){return page.evaluate(async key=>{const db=await new Promise(resolve=>{const r=indexedDB.open('eo-tracker-local-v1',1);r.onsuccess=()=>resolve(r.result);});return new Promise(resolve=>{const r=db.transaction('states').objectStore('states').get(key);r.onsuccess=()=>{resolve(r.result);db.close();};});},key);}
async function health(page){await navigateLocal(page,'Home');await navigateLocal(page,'Health');await page.locator('.health-page[data-view="overview"]').waitFor();}
async function view(page,name){await health(page);await page.locator(`a[href="/health?view=${name}"]`).first().click();await page.locator(`.health-page[data-view="${name}"]`).waitFor();}
async function close(page){await page.locator('.form-sheet-header button').click();const discard=page.getByRole('button',{name:'Discard and close',exact:true});if(await discard.isVisible())await discard.click();await page.locator('.form-sheet-layer').waitFor({state:'detached'});}
async function force(page,id){await page.locator('#'+id).waitFor();const submit=page.locator(`button[form="${id}"]`);if(await submit.count())assert(await submit.isDisabled());await page.locator('#'+id).evaluate(form=>form.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true})));assert(await page.locator('#'+id).isVisible());}
try{
 server=await createServer({configFile:path.resolve('vite.trackers.config.ts'),server:{host:'127.0.0.1',port:await freeLocalPort(),strictPort:true}});await server.listen();console.log(JSON.stringify({pid:process.pid,port:server.httpServer.address().port}));
 let page=await open();
 await page.evaluate(async({account,old})=>{const db=await new Promise(resolve=>{const r=indexedDB.open('eo-tracker-local-v1',1);r.onsuccess=()=>resolve(r.result);});await new Promise((resolve,reject)=>{const tx=db.transaction(['session','states'],'readwrite');tx.objectStore('session').put({accountId:account,email:'health@example.invalid'},'current');tx.objectStore('states').put(old,account);tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error);});db.close();},{account,old});
 await page.reload({waitUntil:'networkidle'});await health(page);
 const trainingTile=page.locator('a[href="/health?view=training"]').filter({hasText:'Training today'});
 assert.match(await trainingTile.innerText(), /1\s*logs/);
 assert.match(await trainingTile.innerText(), /20m\s*·\s*logged duration/);
 if(process.argv.includes('--training-count-only')) { console.log('PASS Health overview counts a linked training and its original as one 20-minute session.'); } else {
 // An authenticated online session now allows editing. Exercise the offline preview.
 await page.evaluate(()=>{Object.defineProperty(navigator,'onLine',{configurable:true,get:()=>false});window.dispatchEvent(new Event('offline'));});
 await page.locator('.home-quick-log-trigger').click();await page.getByRole('button',{name:'Symptom',exact:true}).click();await force(page,'home-health-record-form');await close(page);
 for(const width of [402,900,1280]){await page.setViewportSize({width,height:874});assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));await page.screenshot({path:`tmp/health-overview-${width}.png`,fullPage:true});}await page.setViewportSize({width:402,height:874});
 await view(page,'sleep');await page.getByRole('button',{name:'Refresh',exact:true}).click();await page.locator('.health-sleep-section').waitFor();
 await view(page,'weight');await page.locator('.weight-settings-button').click();await force(page,'weight-settings-form');await close(page);await page.locator('.home-quick-log-trigger').click();await force(page,'weight-entry-form');const ruler=page.getByRole('slider',{name:'Weight ruler'});assert(await ruler.isVisible());const before=Number(await ruler.getAttribute('aria-valuenow'));await ruler.press('ArrowRight');await page.waitForFunction(before=>Number(document.querySelector('.weight-ruler').getAttribute('aria-valuenow'))>before,before);await close(page);
 await view(page,'training');await page.getByRole('button',{name:'Edit plan',exact:true}).click();await force(page,'training-plan-form');await close(page);await page.getByRole('button',{name:'Day 2',exact:true}).click();assert(await page.getByRole('button',{name:'Set as up next',exact:true}).isDisabled());await page.getByRole('button',{name:'Day 1',exact:true}).click();await page.getByRole('button',{name:'Complete & log',exact:true}).click();await force(page,'training-log-form');await close(page);
 await view(page,'cycle');await page.getByRole('button',{name:'Edit period',exact:true}).click();await force(page,'period-form');await close(page);await page.getByRole('button',{name:'End period',exact:true}).click();await force(page,'period-form');await close(page);await page.locator('.home-quick-log-trigger').click();await page.getByRole('button',{name:'Log flow',exact:true}).last().click();await force(page,'menstrual-flow-form');await close(page);
 await page.locator('.home-quick-log-trigger').click();await page.getByRole('button',{name:'Log dose',exact:true}).last().click();await force(page,'medication-dose-form');await close(page);await page.locator('.medication-presets .eo-disclosure-trigger').click();await page.getByRole('button',{name:'Add medication',exact:true}).click();await force(page,'medication-preset-form');await close(page);assert(await page.getByRole('button',{name:'Archive',exact:true}).isDisabled());
 await view(page,'energy');await page.locator('.home-quick-log-trigger').click();await page.locator('.daily-energy-editor').waitFor();await page.locator('.daily-energy-editor').evaluate(form=>form.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true})));
 await health(page);await page.locator('a[href="/health/records"]').click();await page.getByRole('button',{name:'Active',exact:true}).click();await page.getByRole('link',{name:/Offline Health canary/}).click();assert(await page.getByRole('button',{name:'Delete symptom',exact:true}).isDisabled());
 assert(await page.getByRole('button',{name:'Link record',exact:true}).isDisabled());
 await page.getByRole('button',{name:'Edit symptom',exact:true}).click();
 const status=page.locator('#health-record-detail-form label.field').filter({hasText:/^Status/});
 await status.getByRole('button',{name:'Resolved',exact:true}).click();
 assert.equal(await status.locator('select').inputValue(),'resolved');
 await force(page,'health-record-detail-form');
 assert.deepEqual(writes,[]);
 await close(page);
 console.log('PASS offline preview and blocked symptom resolution');
 const saved=await cache(page,'health-readonly:'+account);assert.deepEqual(saved,snapshot);assert.deepEqual(await cache(page,account),old);
 await context.close();context=null;offline=true;page=await open();await health(page);await view(page,'weight');assert(await page.getByText('65.05',{exact:true}).first().isVisible());
 offline=false;wrong=true;await health(page);await page.locator('.error-banner').filter({hasText:'Health account changed'}).waitFor();assert.deepEqual(await cache(page,'health-readonly:'+account),saved);
 wrong=false;invalid=true;for(const close of await page.locator('.error-banner-close').all())await close.click();await page.getByRole('button',{name:'Health: Could not refresh',exact:true}).click();await page.locator('.local-download-details').getByRole('button',{name:'Refresh',exact:true}).click();await page.locator('.error-banner').filter({hasText:'Invalid or incomplete Health snapshot'}).waitFor();assert.deepEqual(await cache(page,'health-readonly:'+account),saved);assert.deepEqual(await cache(page,account),old);
 assert.deepEqual(writes,[]);assert.deepEqual(direct,[]);assert.deepEqual(errors,[]);await context.close();context=null;
 console.log('PASS Health browser checks before packaged preview');
 packaged=await preview({configFile:path.resolve('vite.trackers.config.ts'),preview:{host:'127.0.0.1',port:await freeLocalPort(),strictPort:true}});console.log(JSON.stringify({pid:process.pid,packagedPort:packaged.httpServer.address().port}));
 context=await chromium.launchPersistentContext(path.join(directory,'packaged'),{channel:'chrome',headless:true,viewport:{width:402,height:874}});
 await context.addInitScript(({account,snapshot})=>{localStorage.setItem('evaorbit.uiLanguage','en');window.mockWrites=[];window.EvaOrbitNative={version:1,call:async(method)=>{let result;if(method==='host.getInfo')result={methods:['health.readOnlySnapshot']};else if(method==='trackers.getSession')result={accountId:account,email:'health@example.invalid'};else if(method==='health.readOnlySnapshot')result=snapshot;else if(method==='appearance.setPreference')result=null;else{window.mockWrites.push(method);throw Error(method);}return {ok:true,result};}};},{account,snapshot});
 page=context.pages()[0];const api=[];page.on('pageerror',e=>errors.push(String(e)));page.on('request',r=>{if(/\/(eo-api|api)\//.test(r.url()))api.push(r.url());});await page.goto(`http://127.0.0.1:${packaged.httpServer.address().port}`);await health(page);await view(page,'weight');await page.locator('.home-quick-log-trigger').click();await force(page,'weight-entry-form');assert.deepEqual(await page.evaluate(()=>window.mockWrites),[]);assert.deepEqual(api,[]);assert.deepEqual(errors,[]);
 console.log('PASS original Health overview/sections/forms, disabled and forced writes, 402/900/1280, offline restart, account/invalid recovery, queue preserved, packaged bridge without API fetches');
 }
}catch(error){if(context){const page=context.pages()[0];console.log((await page.locator('body').innerText()).slice(-3500));await page.screenshot({path:'tmp/health-browser-failure.png',fullPage:true});}throw error;}finally{await context?.close();await server?.close();if(packaged)await new Promise(resolve=>packaged.httpServer.close(resolve));}
