// Synthetic workouts and a separate SQLite database. No production or HealthKit access.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {createServer} from 'node:http';
import {createRequire,register} from 'node:module';
import {trainingTemplate,parseTrainingPlanWrite,parseTrainingPlanCompletion} from '../src/lib/training-plan.ts';
import {dateInEvaOrbit,dateRange} from '../src/lib/time.ts';
import {parseNewTrainingLog,parseTrainingLogPatch} from '../src/lib/validation.ts';

const {chromium}=await import(process.env.EVAORBIT_PLAYWRIGHT_MODULE || 'playwright');
await fs.mkdir('tmp',{recursive:true});
const directory=await fs.mkdtemp(path.resolve('tmp/workout-browser-'));
const databasePath=path.join(directory,'qa.db');
process.env.EVAORBIT_DATA_BACKEND='sqlite';
process.env.EVAORBIT_SQLITE_PATH=databasePath;
process.env.VERCEL='';
register('./typescript-test-loader.mjs',import.meta.url);
const repository=await import('../src/lib/db.ts');
const require=createRequire(import.meta.url);
const {build}=createRequire(require.resolve('vite/package.json'))('esbuild');
const day=dateInEvaOrbit();
const suggestions={teachers:[],courses:[],presets:[]};
const route='/api/health/training';
await fs.writeFile(path.join(directory,'fixture.tsx'),`
  import React from 'react';
  import {createRoot} from 'react-dom/client';
  import '../../src/app/globals.css';
  import '../../src/app/vintage-theme.css';
  import '../../src/app/spectrum-theme.css';
  import {TrainingSection} from '../../src/app/health/training-section';
  import {HealthDataProvider} from '../../src/components/health-data-context';
  import {LocaleController} from '../../src/components/locale-controller';
  fetch('/fixture-data'+location.search).then(response=>response.json()).then(data=>{
    createRoot(document.getElementById('root')!).render(<LocaleController localOnly><HealthDataProvider read={fetch} Link={props=><a {...props}/>}>{/* Same providers and styles as the local Health workspace. */}<main className="page"><TrainingSection {...data}/></main></HealthDataProvider></LocaleController>);
  });
`);
await build({entryPoints:[path.join(directory,'fixture.tsx')],outfile:path.join(directory,'app.js'),bundle:true,format:'iife',platform:'browser',jsx:'automatic',alias:{'@':path.resolve('src')},define:{'process.env.NODE_ENV':'"production"','process.env.EVAORBIT_TIME_ZONE':'"Asia/Shanghai"'},banner:{js:'var process={env:{},nextTick:queueMicrotask};'},external:['/fonts/*','/icons/*','/images/*','/textures/*','/ui/*','/eva-home-cat.png'],logLevel:'warning'});

const server=createServer(async (request,response)=>{
  const url=new URL(request.url,'http://localhost');
  const json=(body,status=200)=>{response.writeHead(status,{'Content-Type':'application/json'});response.end(JSON.stringify(body));};
  try {
    if (url.pathname==='/health') {
      response.writeHead(200,{'Content-Type':'text/html'});
      response.end('<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/app.css"><div id="root"></div><script defer src="/app.js"></script>');
    } else if (url.pathname==='/app.js'||url.pathname==='/app.css') {
      response.writeHead(200,{'Content-Type':url.pathname.endsWith('css')?'text/css':'text/javascript'});
      response.end(await fs.readFile(path.join(directory,url.pathname.slice(1))));
    } else if (url.pathname==='/fixture-data') {
      json({initial:repository.listTrainingLogs(dateRange(day)),initialRecent:[],initialSuggestions:suggestions,initialFocused:repository.getTrainingLog(Number(url.searchParams.get('training'))),initialPlan:repository.getTrainingPlan(),today:day});
    } else if (url.pathname===route+'/suggestions') json(suggestions);
    else if (request.method==='GET' && url.pathname===route+'/library') json(repository.listTrainingLibrary());
    else if (request.method==='GET' && url.pathname===route+'/plan') json(repository.getTrainingPlan());
    else if (request.method==='GET' && url.pathname===route) json(repository.listTrainingLogs(url.searchParams.has('date')?dateRange(url.searchParams.get('date')):{}));
    else if (request.method==='GET' && url.pathname.startsWith(route+'/')) json(repository.getTrainingLog(Number(url.pathname.split('/').at(-1))));
    else if (url.pathname.startsWith(route)) {
      const body=JSON.parse(Buffer.concat(await Array.fromAsync(request)).toString());
      if (url.pathname===route+'/plan') json(repository.saveTrainingPlan(parseTrainingPlanWrite(body)));
      else if (url.pathname===route+'/plan/complete') json(repository.completeTrainingPlan(parseTrainingPlanCompletion(body)));
      else if (url.pathname===route) json(repository.createTrainingLog(parseNewTrainingLog(body)),201);
      else json(repository.updateTrainingLog(Number(url.pathname.split('/').at(-1)),parseTrainingLogPatch(body)));
    } else json({},404);
  } catch(error) {json({error:String(error)},400);}
});
await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
const {port}=server.address();
const base=`http://127.0.0.1:${port}`;
console.log(JSON.stringify({serverPid:process.pid,port,directory}));
let browser;
async function api(url,method='GET',body) {
  const response=await fetch(base+url,{method,headers:body?{'Content-Type':'application/json'}:undefined,body:body?JSON.stringify(body):undefined});
  assert(response.ok,`${method} ${url}: ${await response.clone().text()}`);
  return response.json();
}

try {
  const plan=await api(route+'/plan','PUT',{...trainingTemplate(),expectedVersion:0});
  const database=new DatabaseSync(databasePath);
  const sources=[];
  try {
    for(const [index,type,activityType,activityName] of [[0,'strength',50,'traditionalStrengthTraining'],[1,'cardio',37,'running']]) {
      const startAt=day+`T0${6+index}:00:00.123Z`;
      const endAt=day+`T0${6+index}:20:00.123Z`;
      const log=await api(route,'POST',{occurredAt:startAt,occurredHasExplicitTime:true,trainingType:type,bodyParts:['背'],teacher:'',course:'',durationMinutes:20,notes:`Source notes ${index+1}`});
      const workout={metric:'workout',operation:'upsert',sampleId:crypto.randomUUID(),streamId:crypto.randomUUID(),revision:1,startAt,endAt,timeZone:'Asia/Shanghai',timeZoneSource:'metadata',sourceName:'Synthetic Apple Watch',sourceBundle:'test.workout',workout:{activityType,activityName,durationSeconds:1200}};
      database.prepare('update training_logs set workout=? where id=?').run(JSON.stringify(workout),log.id);
      sources.push(await api(route+'/'+log.id));
    }
  } finally {database.close();}

  browser=await chromium.launch({channel:'chrome',headless:true});
  const context=await browser.newContext({viewport:{width:402,height:874},isMobile:true,hasTouch:true});
  await context.addInitScript(()=>localStorage.setItem('evaorbit.uiLanguage','en'));
  const page=await context.newPage();
  page.setDefaultTimeout(12000);
  const errors=[];
  page.on('pageerror',error=>errors.push(String(error)));
  const dialog=page.getByRole('dialog');
  const save=page.locator('button[form="training-log-form"]');
  const group=dialog.getByRole('group',{name:'Apple Watch workouts',exact:true});
  const choices=group.getByRole('checkbox');
  const showPicker=()=>dialog.getByRole('button',{name:/^Link Apple Watch workouts/}).click();
  async function selectBoth() {
    await showPicker();
    await choices.first().waitFor();
    assert.equal(await choices.count(),2);
    await choices.nth(0).check();
    await choices.nth(1).check();
    await group.scrollIntoViewIfNeeded();
    await dialog.getByRole('status').filter({hasText:'2 selected · 40 min total'}).waitFor();
  }
  async function checkTheme(theme,mode,width) {
    await page.setViewportSize({width,height:874});
    await page.evaluate(([theme,mode])=>{document.documentElement.dataset.designTheme=theme;document.documentElement.dataset.mode=mode;},[theme,mode]);
    const option=group.locator('label').first();
    const selected=await option.evaluate(row=>getComputedStyle(row).backgroundColor);
    await choices.first().uncheck();
    const unselected=await option.evaluate(row=>getComputedStyle(row).backgroundColor);
    assert.notEqual(selected,unselected,`${theme} ${mode}: selection changes surface`);
    await choices.first().check();
    assert(await dialog.evaluate(node=>node.scrollWidth<=node.clientWidth+1),`${theme} ${mode}: dialog fits ${width}px`);
    await option.scrollIntoViewIfNeeded();
    await page.screenshot({path:path.join(directory,`${theme}-${mode}-${width}.png`),animations:'disabled'});
  }

  await page.goto(base+'/health?view=training');
  const card=page.getByRole('article',{name:'Current training plan'});
  const toggle=card.getByRole('button',{name:/^四日循环训练/});
  const dayTab=n=>card.getByRole('button',{name:`Day ${n}`,exact:true});
  assert.equal(await toggle.getAttribute('aria-expanded'),'true');
  await dayTab(3).click();
  await toggle.focus();
  await toggle.press('Enter');
  await card.getByText('Up next · Day 1 · 上肢 + 核心',{exact:true}).waitFor();
  assert.equal(await toggle.evaluate(node=>getComputedStyle(node).outlineColor),'rgba(0, 0, 0, 0)');
  assert.equal(await toggle.locator('.eo-disclosure-title').evaluate(node=>getComputedStyle(node).textDecorationLine),'underline');
  assert.equal(await dayTab(3).count(),0,'collapsed day controls are inert');
  for(const [theme,mode,width] of [['vintage','light',320],['vintage','dark',402],['spectrum','light',320],['spectrum','dark',402],['vintage','light',1440],['spectrum','light',1440]]) {
    await page.setViewportSize({width,height:874});
    await page.evaluate(([theme,mode])=>{document.documentElement.dataset.designTheme=theme;document.documentElement.dataset.mode=mode;},[theme,mode]);
    assert(await card.evaluate(node=>node.scrollWidth<=node.clientWidth+1),`${theme} ${mode}: collapsed card fits ${width}px`);
    await card.screenshot({path:path.join(directory,`plan-collapsed-${theme}-${mode}-${width}.png`),animations:'disabled'});
    await toggle.click();
    await dayTab(3).waitFor();
    assert(await card.evaluate(node=>node.scrollWidth<=node.clientWidth+1),`${theme} ${mode}: expanded card fits ${width}px`);
    await card.screenshot({path:path.join(directory,`plan-expanded-${theme}-${mode}-${width}.png`),animations:'disabled'});
    await toggle.click();
  }
  await page.reload();
  await card.getByText('Up next · Day 1 · 上肢 + 核心',{exact:true}).waitFor();
  assert.equal(await toggle.getAttribute('aria-expanded'),'false');
  await toggle.click();
  await dayTab(1).waitFor();
  await page.reload();
  await dayTab(1).waitFor();
  assert.equal(await toggle.getAttribute('aria-expanded'),'true');
  assert.deepEqual(await api(route+'/plan'),plan,'preview and disclosure controls leave the planned day unchanged');
  await page.setViewportSize({width:402,height:874});
  await page.getByRole('button',{name:'Log training',exact:true}).first().click();
  await selectBoth();
  await dialog.getByRole('button',{name:'Core',exact:true}).click();
  await dialog.getByRole('textbox',{name:/Notes/}).fill('Shared temporary notes');
  for(const theme of ['vintage','spectrum']) {
    await checkTheme(theme,'light',320);
    await checkTheme(theme,'dark',402);
  }
  await save.click();
  await dialog.waitFor({state:'detached'});
  assert.deepEqual(await api(route+'/plan'),plan);
  const temporary=(await api(route)).find(item=>item.notes==='Shared temporary notes');
  assert.deepEqual([...temporary.sessionDetails.workoutLogIds].sort(),sources.map(item=>item.id).sort());
  assert.equal(temporary.durationMinutes,40);
  assert.equal(temporary.trainingType,'mixed');
  assert.deepEqual(await Promise.all(sources.map(item=>api(route+'/'+item.id))),sources);

  let completion;
  page.on('request',request=>{if(request.url().endsWith(route+'/plan/complete')&&request.method()==='POST')completion=request.postDataJSON();});
  await page.getByRole('button',{name:'Complete & log',exact:true}).click();
  await selectBoth();
  await dialog.getByRole('textbox',{name:/Notes/}).fill('Shared plan notes');
  await checkTheme('vintage','light',1440);
  await checkTheme('spectrum','light',1440);
  await save.click();
  await dialog.waitFor({state:'detached'});
  const advanced=await api(route+'/plan');
  assert.equal(advanced.currentDayId,'day-2');
  assert.equal(advanced.version,plan.version+1);
  await toggle.click();
  await card.getByText('Up next · Day 2 · 低冲击有氧',{exact:true}).waitFor();
  await toggle.click();
  const planned=(await api(route)).find(item=>item.notes==='Shared plan notes');
  assert.deepEqual([...planned.sessionDetails.workoutLogIds].sort(),sources.map(item=>item.id).sort());
  assert.equal(planned.sessionDetails.plan.dayNumber,1);
  assert.deepEqual(await Promise.all(sources.map(item=>api(route+'/'+item.id))),sources);
  assert.equal((await api(route+'/plan/complete','POST',completion)).log.id,planned.id);
  assert.deepEqual(await api(route+'/plan'),advanced);
  await page.getByRole('button',{name:'Complete & log',exact:true}).click();
  await showPicker();
  await dialog.getByText('No available Apple Watch workouts on this date.').waitFor();
  assert.equal(await choices.count(),0);

  for(const name of ['Fixture plank','Fixture row']) repository.saveTrainingLibraryItem(null,{kind:'exercise',name,exercise:{sets:2,target:'20 s',phase:'training'}});
  await page.goto(base+'/health?training='+sources[0].id);
  await page.locator('.training-workout-summary').waitFor();
  assert.equal(await dialog.getByRole('textbox',{name:/Notes/}).inputValue(),sources[0].notes);
  assert.equal(await dialog.getByLabel('Duration (min)').count(),0);
  await dialog.getByRole('button',{name:'Pick from training library',exact:true}).click();
  assert.equal(await dialog.getByRole('button',{name:'Legacy courses',exact:true}).count(),0);
  await dialog.getByRole('checkbox',{name:/Fixture plank/}).click();
  await dialog.getByRole('checkbox',{name:/Fixture row/}).click();
  await dialog.getByRole('button',{name:'Add selected (2)',exact:true}).click();
  await dialog.getByRole('textbox',{name:/Notes/}).fill('Updated single detail');
  await save.click();
  await dialog.waitFor({state:'detached'});
  const updatedSource=await api(route+'/'+sources[0].id);
  assert.equal(updatedSource.notes,'Updated single detail');
  assert.deepEqual(updatedSource.sessionDetails.exercises.slice(-2).map(row=>row.name),['Fixture plank','Fixture row']);
  assert.deepEqual((await api(route+'/'+sources[0].id)).workout,sources[0].workout);
  assert.equal((await api(route+'/'+temporary.id)).notes,'Shared temporary notes');
  assert.deepEqual(await api(route+'/plan'),advanced);
  assert.deepEqual(errors,[]);
  console.log('PASS temporary and planned multi-select, individual supplementation, source preservation, idempotency, and theme states');
} finally {
  await browser?.close();
  server.closeAllConnections();
  await new Promise(resolve=>server.close(resolve));
  await assert.rejects(fetch(base+route),'test listener must stop');
}
