// Synthetic workouts and a separate SQLite database. No production or HealthKit access.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {createServer} from 'node:http';
import {createRequire,register} from 'node:module';
import {trainingTemplate,parseTrainingPlanWrite,parseTrainingPlanCompletion} from '../src/lib/training-plan.ts';
import {dateInEvaOrbit,dateRange,shiftDate} from '../src/lib/time.ts';
import {parseNewTrainingLog,parseTrainingLogPatch} from '../src/lib/validation.ts';

const {chromium,webkit}=await import(process.env.EVAORBIT_PLAYWRIGHT_MODULE || 'playwright');
await fs.mkdir('tmp',{recursive:true});
const directory=await fs.mkdtemp(path.resolve('tmp/workout-browser-'));
const databasePath=path.join(directory,'qa.db');
process.env.EVAORBIT_DATA_BACKEND='sqlite';
process.env.EVAORBIT_SQLITE_PATH=databasePath;
process.env.VERCEL='';
register('./typescript-test-loader.mjs',import.meta.url);
const repository=await import('../src/lib/db.ts');
const trainingService=await import('../src/lib/services/training.ts');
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
    createRoot(document.getElementById('root')!).render(<LocaleController localOnly><HealthDataProvider read={fetch} Link={props=><a {...props}/>}>{/* Same providers and styles as the local Health workspace. */}<main className="page health-page health-refined" data-view="training"><TrainingSection {...data}/></main></HealthDataProvider></LocaleController>);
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
      json({initial:repository.listTrainingLogs(dateRange(day)),initialRecent:repository.listTrainingLogs({}),initialSuggestions:suggestions,initialFocused:await trainingService.getTrainingDetailsRecord(Number(url.searchParams.get('training'))),initialPlan:repository.getTrainingPlan(),today:day});
    } else if (url.pathname===route+'/suggestions') json(suggestions);
    else if (request.method==='GET' && url.pathname===route+'/library') json(repository.listTrainingLibrary());
    else if (request.method==='GET' && url.pathname===route+'/plan') json(repository.getTrainingPlan());
    else if (request.method==='GET' && url.pathname===route && url.searchParams.get('history')==='recent') json(await trainingService.getRecentTrainingHistory(day));
    else if (request.method==='GET' && url.pathname===route && url.searchParams.get('history')==='day') json(await trainingService.getTrainingHistoryDay(url.searchParams.get('date')));
    else if (request.method==='GET' && url.pathname===route && url.searchParams.get('history')==='days') json(await trainingService.getTrainingHistoryDays(url.searchParams.get('month')));
    else if (request.method==='GET' && url.pathname===route) json(await trainingService.listTrainingLogs({date:url.searchParams.get('date')??undefined,pendingDetails:url.searchParams.get('pendingDetails')==='true',unlinkedWorkouts:url.searchParams.get('unlinkedWorkouts')==='true'}));
    else if (request.method==='GET' && url.pathname.startsWith(route+'/')) {
      const id=Number(url.pathname.split('/').at(-1));
      json(url.searchParams.get('view')==='session'?await trainingService.getTrainingDetailsRecord(id):repository.getTrainingLog(id));
    }
    else if (url.pathname.startsWith(route)) {
      const body=JSON.parse(Buffer.concat(await Array.fromAsync(request)).toString());
      if (url.pathname===route+'/plan') json(repository.saveTrainingPlan(parseTrainingPlanWrite(body)));
      else if (url.pathname===route+'/plan/complete') json(repository.completeTrainingPlan(parseTrainingPlanCompletion(body)));
      else if (url.pathname===route) json(repository.createTrainingLog(parseNewTrainingLog(body)),201);
      else json(await trainingService.updateTrainingLog(Number(url.pathname.split('/').at(-1)),parseTrainingLogPatch(body)));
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
  const template=trainingTemplate();
  template.days[0].exercises=[{id:'planned-one',name:'Planned row',sets:3,target:'12 reps'},{id:'planned-two',name:'Planned hold',sets:2,target:'20 s'}];
  template.days[0].videoUrls=['https://example.test/planned-follow'];
  template.days[0].videoTitles={'https://example.test/planned-follow':'Planned video'};
  const plan=await api(route+'/plan','PUT',{...template,expectedVersion:0});
  for(let i=0;i<18;i++)repository.saveTrainingLibraryItem(null,{kind:'exercise',name:'Test option '+i,exercise:{sets:null,target:'',phase:'training'}});
  const database=new DatabaseSync(databasePath);
  const sources=[];
  try {
    for(const [index,type,activityType,activityName] of [[0,'strength',50,'traditionalStrengthTraining'],[1,'cardio',37,'running']]) {
      const startAt=day+`T0${6+index}:00:00.123Z`;
      const endAt=day+`T0${6+index}:20:00.123Z`;
      const log=await api(route,'POST',{occurredAt:startAt,occurredHasExplicitTime:true,trainingType:type,bodyParts:['背'],teacher:'',course:'',durationMinutes:20,notes:`Source notes ${index+1}`});
      const workout={metric:'workout',operation:'upsert',sampleId:crypto.randomUUID(),streamId:crypto.randomUUID(),revision:1,startAt,endAt,timeZone:'Asia/Shanghai',timeZoneSource:'metadata',sourceName:index===0?'Synthetic Apple Watch':'Synthetic third-party fitness app',sourceBundle:index===0?'test.watch':'test.fitness',workout:{activityType,activityName,durationSeconds:1200}};
      database.prepare('update training_logs set workout=? where id=?').run(JSON.stringify(workout),log.id);
      sources.push(await api(route+'/'+log.id));
    }
  } finally {database.close();}

  browser=await (process.env.EO_TRAINING_BROWSER==='webkit'?webkit.launch():chromium.launch({channel:'chrome',headless:true}));
  const context=await browser.newContext({viewport:{width:402,height:874},isMobile:true,hasTouch:true,deviceScaleFactor:2});
  await context.addInitScript(()=>localStorage.setItem('evaorbit.uiLanguage','en'));
  const page=await context.newPage();
  page.setDefaultTimeout(12000);
  const errors=[];
  page.on('pageerror',error=>errors.push(String(error)));
  const dialog=page.getByRole('dialog');
  const save=page.locator('button[form="training-log-form"]');
  const group=dialog.getByRole('group',{name:'Apple Health workouts',exact:true});
  const choices=group.getByRole('checkbox');
  const showPicker=()=>dialog.getByRole('button',{name:/^Link Apple Health workouts/}).click();
  async function selectBoth() {
    const picker = dialog.getByRole('button',{name:/^Link Apple Health workouts/});
    assert(await picker.evaluate(button=>{
      const duration=button.closest('form').querySelector('input[type="number"]');
      return Boolean(duration && (button.compareDocumentPosition(duration) & Node.DOCUMENT_POSITION_FOLLOWING));
    }),'Apple Health picker comes before manual duration');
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
  const card=page.getByRole('article',{name:'Training cycle'});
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
  await page.getByRole('button',{name:/^View training:/}).first().click();
  await page.getByRole('button',{name:'Add details',exact:true}).click();
  await dialog.getByRole('button',{name:/^Link Apple Health workouts/}).waitFor();
  await dialog.getByText('1 selected · 20 min total',{exact:true}).waitFor();
  await showPicker();
  assert.equal(await choices.count(),2);
  assert.equal(await choices.first().isChecked(),true);
  await dialog.getByRole('button',{name:'Close',exact:true}).click();
  await dialog.waitFor({state:'detached'});
  await page.getByRole('button',{name:'Back to training',exact:true}).click();
  async function checkExerciseFields(exercise,label) {
    for(const mode of ['light','dark']) {
      await page.evaluate(mode=>{document.documentElement.dataset.designTheme='spectrum';document.documentElement.dataset.mode=mode;},mode);
      const sample=await exercise.evaluate(node=>{
        let parent=node.querySelector('.training-exercise-fields-body');
        while(parent && getComputedStyle(parent).backgroundColor==='rgba(0, 0, 0, 0)') parent=parent.parentElement;
        return {surface:getComputedStyle(parent).backgroundColor,fills:[...node.querySelectorAll('.suggested-input-row,input[type="number"],.training-exercise-fields-body label.field > input')].map(input=>getComputedStyle(input).backgroundColor)};
      });
      assert(sample.fills.length>=(label==='Plan editor'?2:3));
      const channel=color=>Number(color.match(/\d+/)?.[0]);
      assert(sample.fills.every(fill=>Math.abs(channel(fill)-channel(sample.surface))>=14),label+' '+mode+' '+JSON.stringify(sample));
    }
  }
  await card.getByRole('button',{name:'Edit plan',exact:true}).click();
  const plannedExerciseFields=dialog.getByRole('group',{name:'Exercise 1',exact:true}).first();
  await checkExerciseFields(plannedExerciseFields,'Plan editor');
  assert.equal(await plannedExerciseFields.locator('input[aria-label="Exercise 1"]').count(),0);
  assert.equal(await dialog.getByRole('button',{name:'Add exercise',exact:true}).count(),0);
  await dialog.getByRole('button',{name:'Close',exact:true}).click();
  await dialog.waitFor({state:'detached'});
  await page.getByRole('button',{name:'Log training',exact:true}).first().click();
  await showPicker();
  const manual=dialog.getByLabel(/Duration \(min\)/);
  await manual.fill("25");
  const measure = click => click.evaluate(async node=> {
    const panel=node.closest("form").querySelector("[data-linked]");
    const manual=panel.querySelector('[data-workout-track="manual"]');
    const linked=panel.querySelector('[data-workout-track="linked"]');
    const height=el=>el.getBoundingClientRect().height;
    const initial=height(panel);
    node.click();
    await new Promise(requestAnimationFrame);
    const motions=panel.getAnimations({subtree:true}).filter(animation=>animation.transitionProperty==="grid-template-rows");
    for(const animation of motions)animation.pause();
    const samples=[];
    if(motions.length)for(const fraction of [0,.25,.5,.75,1]) {
      for(const animation of motions)animation.currentTime=Number(animation.effect.getTiming().duration)*fraction;
      samples.push(height(panel));
    }
    for(const animation of motions)animation.finish();
    await new Promise(requestAnimationFrame);
    const gap=panel.nextElementSibling.getBoundingClientRect().top-panel.getBoundingClientRect().bottom;
    return {initial,final:height(panel),manual:height(manual),linked:height(linked),linkedText:height(linked.firstElementChild.firstElementChild),gap,formGap:parseFloat(getComputedStyle(panel.parentElement).rowGap),samples,animated:motions.length};
  });
  function assertCollapse(result,label) {
    assert.equal(result.animated,2,label+" animates both independent heights");
    assert(result.samples.every((height,i,all)=>i===0||height<=all[i-1]+1),label+" shrinks monotonically: "+JSON.stringify(result));
    assert(result.samples[2]<result.initial-2&&result.samples[2]>result.final+1,label+" shows a real intermediate size");
    assert(result.final<result.initial&&result.manual<1,label+" manual track releases its full height");
    assert(Math.abs(result.final-result.linkedText)<1,label+" reserves only the summary height");
    assert(Math.abs(result.gap-result.formGap)<1,label+" following controls keep their normal spacing");
  }
  for(const [theme,mode,width] of [["vintage","light",402],["vintage","dark",320],["spectrum","light",320],["spectrum","dark",402]]) {
    await page.setViewportSize({width,height:874});
    await page.evaluate(([theme,mode])=>{document.documentElement.dataset.designTheme=theme;document.documentElement.dataset.mode=mode;},[theme,mode]);
    assertCollapse(await measure(choices.first()),theme+" "+mode);
    assert(await manual.isDisabled());
    const unlinked=await measure(dialog.getByRole("button",{name:"Clear selection"}));
    assert(unlinked.animated===2&&unlinked.final>unlinked.initial&&unlinked.linked<1,"clearing smoothly restores the manual track");
    assert.equal(await manual.inputValue(),"25");
  }
  await page.emulateMedia({reducedMotion:"reduce"});
  const reduced=await measure(choices.first());
  assert.equal(reduced.animated,0);assert(reduced.manual<1&&Math.abs(reduced.final-reduced.linkedText)<1);
  await measure(dialog.getByRole("button",{name:"Clear selection"}));
  await page.emulateMedia({reducedMotion:"no-preference"});
  await showPicker();
  await selectBoth();
  await dialog.getByRole('button',{name:'Core',exact:true}).click();
  await dialog.getByRole('button',{name:'Add exercise',exact:true}).click();
  const tempExercise=dialog.getByRole('group',{name:'Exercise 1',exact:true});
  await tempExercise.locator('input[aria-label="Exercise 1"]').fill('Today wall sit');
  await tempExercise.getByRole('spinbutton',{name:'Sets',exact:true}).fill('2');
  await tempExercise.getByRole('textbox',{name:'Reps / duration',exact:true}).fill('30 s');
  await dialog.getByRole('textbox',{name:/Notes/}).fill('Shared temporary notes');
  await checkExerciseFields(tempExercise,'Temporary training');
  const notesAppearance=async (theme,mode)=>{
    await page.evaluate(([theme,mode])=>{document.documentElement.dataset.designTheme=theme;document.documentElement.dataset.mode=mode;},[theme,mode]);
    return dialog.getByRole('textbox',{name:'Notes',exact:true}).evaluate(async node=>{
      node.blur();
      await new Promise(requestAnimationFrame);
      await Promise.allSettled(node.getAnimations().map(animation=>animation.finished));
      const style=getComputedStyle(node);
      return {background:style.backgroundColor,shadow:style.boxShadow};
    });
  };
  const temporaryNotes=new Map();
  for(const theme of ['vintage','spectrum']) {
    await checkTheme(theme,'light',320);
    await checkTheme(theme,'dark',402);
    for(const mode of ['light','dark']) temporaryNotes.set(theme+mode,await notesAppearance(theme,mode));
  }
  assert.match(temporaryNotes.get('vintagelight').shadow,/inset/);
  await save.click();
  await dialog.waitFor({state:'detached'});
  assert.deepEqual(await api(route+'/plan'),plan);
  const temporary=(await api(route)).find(item=>item.notes==='Shared temporary notes');
  assert.deepEqual([...temporary.sessionDetails.workoutLogIds].sort(),sources.map(item=>item.id).sort());
  assert.equal(temporary.durationMinutes,40);
  assert.equal(temporary.trainingType,'mixed');
  const todayDetails=page.locator('.training-log-list').first();
  const combined=todayDetails.getByRole('article');
  assert.equal(await combined.count(),1,'two source workouts appear as one session');
  await combined.getByRole('button',{name:/^View training:/}).click();
  const detailPage=page.getByRole('region',{name:'Training details'});
  await detailPage.getByText('Today wall sit',{exact:true}).waitFor();
  await detailPage.getByText('2 sets × 30 s',{exact:true}).waitFor();
  await detailPage.getByText('Shared temporary notes',{exact:true}).waitFor();
  assert.equal(await detailPage.getByRole('heading',{name:'Strength training'}).count(),1);
  assert.equal(await detailPage.getByRole('heading',{name:'Running'}).count(),1);
  assert.equal((await api(route+'?pendingDetails=true')).length,0);
  for(const theme of ['vintage','spectrum']) {
    await page.setViewportSize({width:402,height:874});
    await page.evaluate(theme=>{document.documentElement.dataset.designTheme=theme;document.documentElement.dataset.mode='light';},theme);
    await detailPage.screenshot({path:path.join(directory,'combined-training-'+theme+'.png'),animations:'disabled'});
  }
  await page.getByRole('button',{name:'Edit',exact:true}).click();
  await dialog.getByText(/linked Apple Health workouts/).waitFor();
  assert.equal(await dialog.getByRole('textbox',{name:'Notes',exact:true}).inputValue(),'Shared temporary notes');
  await dialog.getByRole('button',{name:'Close',exact:true}).click();
  await dialog.waitFor({state:'detached'});
  await page.getByRole('button',{name:'Back to training',exact:true}).click();
  assert.deepEqual(await Promise.all(sources.map(item=>api(route+'/'+item.id))),sources);

  let completion;
  page.on('request',request=>{if(request.url().endsWith(route+'/plan/complete')&&request.method()==='POST')completion=request.postDataJSON();});
  await card.getByRole('button',{name:'Train & log',exact:true}).click();
  assert.equal(await dialog.getByRole('button',{name:/^Training details/}).count(),0);
  const duration=dialog.getByLabel(/Duration \(min\)/);
  const type=dialog.getByText('Training type',{exact:true});
  assert.equal(await type.evaluate(label=>label.parentElement.parentElement.querySelector('input[type="number"]')!==null),true);
  assert(await duration.isVisible());
  for(const theme of ['vintage','spectrum']) {
    for(const mode of ['light','dark']) {
      assert.deepEqual(await notesAppearance(theme,mode),temporaryNotes.get(theme+mode),theme+' '+mode+': plan notes match temporary notes');
    }
  }
  await dialog.getByRole('button',{name:'Pick from training library',exact:true}).click();
  await dialog.getByRole('button',{name:'Exercises',exact:true}).click();
  const results=dialog.getByRole('region',{name:'Library results'});
  await results.getByText('Test option 0',{exact:true}).waitFor();
  const bounds=await results.evaluate(node=>[node.clientHeight,node.scrollHeight]);
  assert(bounds[1]>bounds[0],"large library scrolls within its own viewport");
  await dialog.getByRole('searchbox').fill('nothing');
  assert.equal(await results.evaluate(node=>node.clientHeight),bounds[0],"query does not resize the picker");
  await dialog.getByRole('button',{name:'Pick from training library',exact:true}).click();
  const summary=dialog.getByRole('button',{name:/^Planned row/}).locator('.eo-disclosure-copy');
  assert.equal(await summary.evaluate(node=>getComputedStyle(node).display),'flex');
  assert.equal(await dialog.getByRole('link',{name:'Open video: Planned video'}).getAttribute('href'),'https://example.test/planned-follow');
  for(const theme of ['vintage','spectrum']) {
    await page.setViewportSize({width:402,height:874});
    await page.evaluate(theme=>{document.documentElement.dataset.designTheme=theme;document.documentElement.dataset.mode=theme==='vintage'?'light':'dark';},theme);
    await summary.scrollIntoViewIfNeeded();
    await dialog.screenshot({path:path.join(directory,'plan-entry-'+theme+'.png'),animations:'disabled'});
  }
  await dialog.getByRole('button',{name:'Add warm-up',exact:true}).click();
  const addedWarmup=dialog.locator('input[aria-label="Exercise 3"]');
  await addedWarmup.waitFor();
  await page.waitForFunction(()=>document.activeElement?.getAttribute('aria-label')==='Exercise 3');
  assert(await addedWarmup.evaluate(node=>{const a=node.getBoundingClientRect(),b=node.closest('.form-sheet-body').getBoundingClientRect();return a.top>=b.top-1 && a.bottom<=b.bottom+1;}));
  await addedWarmup.fill('Added warm-up');
  await dialog.getByRole('textbox',{name:'Notes',exact:true}).focus();
  await checkExerciseFields(dialog.getByRole('group',{name:'Exercise 3',exact:true}),'Complete plan');
  await dialog.getByRole('button',{name:'Mark all done',exact:true}).click();
  await dialog.getByRole('checkbox',{name:'Complete Planned hold',exact:true}).uncheck();
  await showPicker();
  assertCollapse(await measure(choices.first()),'plan completion');
  await choices.nth(1).check();
  await dialog.getByRole('textbox',{name:'Notes',exact:true}).fill('Shared plan notes');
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
  await page.setViewportSize({width:402,height:874});
  await page.evaluate(()=>{
    document.documentElement.dataset.designTheme='spectrum';
    document.documentElement.dataset.mode='light';
    [...document.querySelectorAll('h2')].find(node=>node.textContent==="Today's training")?.scrollIntoView({block:'start'});
  });
  await page.screenshot({path:path.join(directory,'today-training-in-context.png'),animations:'disabled'});
  assert.deepEqual([...planned.sessionDetails.workoutLogIds].sort(),sources.map(item=>item.id).sort());
  assert.equal(planned.sessionDetails.plan.dayNumber,1);
  await todayDetails.getByRole('article',{name:/Training record: Day 1/}).getByRole('button').click();
  const plannedCard=detailPage;
  for(const detail of ['Added warm-up','Planned row','Planned video','Shared plan notes','Not marked done']) await plannedCard.getByText(detail,{exact:true}).waitFor();
  for(const theme of ['vintage','spectrum']) for(const mode of ['light','dark']) {
    await page.setViewportSize({width:320,height:874});
    await page.evaluate(([theme,mode])=>{document.documentElement.dataset.designTheme=theme;document.documentElement.dataset.mode=mode;},[theme,mode]);
    const overflow=await plannedCard.evaluate(node=>{
      const edge=node.getBoundingClientRect().right;
      return node.scrollWidth>node.clientWidth+1 ? {width:node.clientWidth,scroll:node.scrollWidth,excess:[...node.querySelectorAll('*')].map(child=>[child.className?.baseVal??child.className,child.getBoundingClientRect().right-edge]).filter(([,delta])=>delta>1)} : null;
    });
    assert.equal(overflow,null,theme+' '+mode+' '+JSON.stringify(overflow));
    const name=await plannedCard.getByText('Planned row',{exact:true}).boundingBox();
    const amount=await plannedCard.getByText('3 sets × 12 reps',{exact:true}).boundingBox();
    assert(name.x<amount.x && Math.abs(name.y-amount.y)<8,'action name and metrics share one row');
    await plannedCard.screenshot({path:path.join(directory,'logged-training-'+theme+'-'+mode+'.png'),animations:'disabled'});
  }
  await page.setViewportSize({width:402,height:874});
  assert.deepEqual(await Promise.all(sources.map(item=>api(route+'/'+item.id))),sources);
  assert.equal((await api(route+'/plan/complete','POST',completion)).log.id,planned.id);
  assert.deepEqual(await api(route+'/plan'),advanced);
  await page.getByRole('button',{name:'Back to training',exact:true}).click();
  await page.getByRole('button',{name:'Complete & log',exact:true}).click();
  await showPicker();
  await dialog.getByText('No available Apple Health workouts on this date.').waitFor();
  assert.equal(await choices.count(),0);

  for(const name of ['Fixture plank','Fixture row']) repository.saveTrainingLibraryItem(null,{kind:'exercise',name,exercise:{sets:2,target:'20 s',phase:'training'}});
  await page.goto(base+'/health?training='+sources[0].id);
  await detailPage.getByText('Shared plan notes',{exact:true}).waitFor();
  await detailPage.getByText(sources[0].notes,{exact:true}).waitFor();
  await page.getByRole('button',{name:'Edit',exact:true}).click();
  await dialog.getByText(/linked Apple Health workouts/).waitFor();
  assert.equal(await dialog.getByRole('textbox',{name:/Notes/}).inputValue(),'Shared plan notes');
  assert.equal(await dialog.getByLabel('Duration (min)').count(),0);
  await dialog.getByRole('button',{name:'Pick from training library',exact:true}).click();
  assert.equal(await dialog.getByRole('button',{name:'Legacy courses',exact:true}).count(),0);
  await dialog.getByRole('button',{name:'Exercises',exact:true}).click();
  await dialog.getByRole('checkbox',{name:/Fixture plank/}).click();
  await dialog.getByRole('checkbox',{name:/Fixture row/}).click();
  await dialog.getByRole('button',{name:'Add selected (2)',exact:true}).click();
  await dialog.getByRole('textbox',{name:/Notes/}).fill('Updated single detail');
  await save.click();
  await dialog.waitFor({state:'detached'});
  const updatedSource=await api(route+'/'+sources[0].id);
  assert.deepEqual(updatedSource,sources[0]);
  const updatedSession=await api(route+'/'+planned.id);
  assert.equal(updatedSession.notes,'Updated single detail');
  assert.deepEqual(updatedSession.sessionDetails.exercises.slice(-2).map(row=>row.name),['Fixture plank','Fixture row']);
  assert.deepEqual((await api(route+'/'+sources[0].id)).workout,sources[0].workout);
  assert.equal((await api(route+'/'+temporary.id)).notes,'Shared temporary notes');
  assert.deepEqual(await api(route+'/plan'),advanced);
  assert.deepEqual(errors,[]);
  await api(route,'POST',{occurredAt:shiftDate(day,-1)+'T07:00:00Z',trainingType:'strength',bodyParts:['背'],durationMinutes:8,notes:'Yesterday training note',trainingContent:'Yesterday older details'});
  await page.goto(base+'/health');
  const past=page.getByRole('region',{name:'Training history',exact:true});
  await past.getByRole('button',{name:/^View training:/}).first().click();
  await detailPage.getByText('Yesterday training note',{exact:true}).waitFor();
  await detailPage.getByText('Yesterday older details',{exact:true}).waitFor();
  console.log('PASS temporary and planned multi-select, individual supplementation, source preservation, idempotency, and theme states');
} finally {
  await browser?.close();
  server.closeAllConnections();
  await new Promise(resolve=>server.close(resolve));
  await assert.rejects(fetch(base+route),'test listener must stop');
}
