/** Shared Settings/Home with synthetic account-bound API fixtures; no cloud writes. */
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {createServer} from 'vite';
import {freeLocalPort,navigateLocal} from './local-navigation-browser.mjs';
import {defaultCalendarInterpretation} from '../src/lib/calendar-interpretation.ts';
import {defaultTimelineAssociation,matchTimelineAssociations,projectTimelineAssociations} from '../src/lib/timeline-association.ts';
import {buildCalendarTimelineEvents} from '../src/lib/calendar-timeline.ts';
import {buildTrainingTimelineEvents,summarizeTimelineDays} from '../src/lib/timeline.ts';
import {dateInEvaOrbit,dateRange} from '../src/lib/time.ts';
const {chromium}=await import(process.env.EVAORBIT_PLAYWRIGHT_MODULE||'playwright');
const account='10000000-0000-4000-8000-000000000001',today=dateInEvaOrbit();
const title = '锻炼：今日跟练';
const calendar={id:4,title,startAt:today+'T10:00:00+08:00',endAt:today+'T10:45:00+08:00',notes:'Calendar notes',location:'Home',timezone:'Asia/Shanghai',isAllDay:false,status:'confirmed',createdAt:'',updatedAt:''};
const training={id:9,occurredAt:today+'T10:04:00+08:00',occurredHasExplicitTime:true,trainingType:'strength',bodyParts:[],teacher:'',course:'Core workout',durationMinutes:35,sessionDetails:{plan:null,workoutLogIds:[12,11],exercises:[],videos:[]},notes:'Original training notes',createdAt:'',updatedAt:''};
const workouts=[
 {...training,id:11,course:'',sessionDetails:null,trainingType:'strength',workout:{endAt:today+'T10:20:00+08:00'}},
 {...training,id:12,course:'',sessionDetails:null,trainingType:'cardio',occurredAt:today+'T10:23:00+08:00',workout:{endAt:today+'T10:42:00+08:00'}},
];
let settings=defaultTimelineAssociation();
const writes=[],errors=[],port=await freeLocalPort();let server,browser,context;
function events(date){const range=dateRange(date),raw=[...buildCalendarTimelineEvents([calendar],range),...date===today?buildTrainingTimelineEvents([training,...workouts]):[]];return projectTimelineAssociations(raw,matchTimelineAssociations(settings,[calendar],[],[],true,[training,...workouts]),range);}
function resource(kind,key){return {format:'eo-home-readonly-v1',accountId:account,kind,key,capturedAt:new Date().toISOString(),data:kind==='due'?[]:kind==='month'?{month:key,days:summarizeTimelineDays(events(today)),periods:[]}:{date:key,events:events(key),tasks:[],meals:[],journal:[],sleep:null,activities:[],activityRecords:[],calendarInterpretation:defaultCalendarInterpretation()}};}
try {
 await fs.mkdir('tmp',{recursive:true});server=await createServer({configFile:path.resolve('vite.trackers.config.ts'),server:{host:'127.0.0.1',port,strictPort:true}});await server.listen();console.log(JSON.stringify({pid:process.pid,port}));
 browser=await chromium.launch({channel:'chrome',headless:true});context=await browser.newContext({viewport:{width:402,height:874},isMobile:true,hasTouch:true});context.setDefaultTimeout(20000);
 await context.addInitScript(()=>{localStorage.setItem('evaorbit.uiLanguage','en');localStorage.setItem('evaorbit.trackerMode','readonly');});
 await context.route('**/eo-api/**',async route=>{
  const req=route.request(),url=new URL(req.url()),p=url.pathname;
  if(p==='/eo-api/session')return route.fulfill({json:{authenticated:true,accountId:account,email:'fixture@example.invalid',settingsConfigurationProtocol:1}});
  if(p==='/eo-api/settings-config/timeline-association'){
   assert.equal(req.headers()['x-evaorbit-account'],account);
   if(req.method()==='PUT'){
    const input=req.postDataJSON();writes.push(input);
    assert.equal(input.revision,settings.revision);settings={...input,revision:input.revision+1};return route.fulfill({json:settings});
   }
   return route.fulfill({json:{settings,trackers:[]}});
  }
  const home=/^\/eo-api\/home-readonly\/(day|month|due)\/([^/]+)$/.exec(p);
  if(home)return route.fulfill({json:resource(home[1],home[2])});
  if(p==='/eo-api/trackers')return route.fulfill({json:[]});
  if(p==='/eo-api/settings-config/calendar-interpretation')return route.fulfill({json:{settings:defaultCalendarInterpretation()}});
  return route.fulfill({status:404,json:{error:'Fixture only'}});
 });
 const page=await context.newPage();page.on('pageerror',error=>errors.push(String(error)));
 await page.goto(`http://127.0.0.1:${port}`);
 await page.evaluate(async account=>{const db=await new Promise(resolve=>{const r=indexedDB.open('eo-tracker-local-v1',1);r.onsuccess=()=>resolve(r.result);});await new Promise(resolve=>{const tx=db.transaction('session','readwrite');tx.objectStore('session').put({accountId:account,email:'fixture@example.invalid'},'current');tx.oncomplete=resolve;});db.close();},account);
 await page.reload();
 const timeline=page.locator('.home-day-timeline');
 await timeline.getByRole('button',{name:/Core workout/}).waitFor();
 await timeline.getByRole('button',{name:new RegExp(title)}).waitFor();
 await navigateLocal(page,'Settings');
 const rules=()=>page.getByRole('button',{name:/Timeline association rules/});
 await rules().click();
 await page.getByRole('button',{name:'Add rule',exact:true}).click();
 const form=page.locator('#timeline-association-form');
 const save=()=>page.locator('button[form="timeline-association-form"]').click();
 await form.getByRole('button',{name:'Calendar ↔ Training',exact:true}).click();
 await form.getByLabel('Rule name',{exact:true}).fill('Training');
 await form.getByLabel('Calendar title',{exact:true}).fill('锻炼');
 await form.getByRole('button',{name:'Starts with',exact:true}).click();
 assert.equal(await form.getByLabel('Tracker',{exact:true}).count(),0);
 await save();await form.waitFor({state:'detached'});
 assert.equal(settings.rules[0].type,'calendar_training');
 assert.equal(settings.rules[0].timeMatch,'within');
 assert.equal('trackerId' in settings.rules[0],false);
 await navigateLocal(page,'Home');
 const card=timeline.locator('[data-timeline-card^="association:calendar:4:training:9:"]');
 await card.waitFor();
 assert.equal(await timeline.locator('[data-timeline-card]').count(),1);
 const theme=async (theme,mode)=>page.locator('html').evaluate((node,[value,appearance])=>{
   node.dataset.designTheme=value;node.dataset.mode=appearance;
   localStorage.setItem('evaorbit.localDesignTheme',value);
   window.dispatchEvent(new Event('evaorbit:design-theme'));
 },[theme,mode]);
 for (const design of ['vintage','spectrum']) for (const mode of ['light','dark']) {
   await theme(design,mode);
   const toggle=card.getByRole('button',{name:new RegExp(title)});
   if(await toggle.getAttribute('aria-expanded')!=='true')await toggle.click();
   await card.getByText('Original training notes',{exact:true}).waitFor();
   await card.getByText('Calendar notes',{exact:true}).waitFor();
   await card.getByText(/Strength .*10:04.*10:20/).waitFor();
   await card.getByText(/Cardio .*10:23.*10:42/).waitFor();
   const original=card.getByRole('link',{name:design==='spectrum'?'Open training details':'Open training',exact:true});
   assert.equal(await original.getAttribute('href'),'/health?training=9');
   await card.getByRole('button',{name:'Calendar options',exact:true}).click();
   const sheet=page.getByRole('dialog');
   await sheet.getByRole('heading',{name:title}).waitFor();
   await sheet.locator('.form-sheet-header button').click();
   await sheet.waitFor({state:'detached'});
   for(const width of [320,402]){
     await page.setViewportSize({width,height:874});
     assert(await card.evaluate(node=>node.scrollWidth<=node.clientWidth+1));
     if(width===402)await card.screenshot({path:`tmp/training-calendar-${design}-${mode}.png`,animations:'disabled'});
   }
 }
 await navigateLocal(page,'Settings');await rules().click();await page.locator('.calendar-rule-row').first().click();
 await form.getByRole('switch').uncheck();await save();await form.waitFor({state:'detached'});
 await navigateLocal(page,'Home');await timeline.getByRole('button',{name:/Core workout/}).waitFor();
 assert.equal(await timeline.locator('[data-timeline-card]').count(),2);
 assert.equal(writes.length,2);
 assert.deepEqual(errors,[]);
 console.log(JSON.stringify({passed:true,themes:['vintage','spectrum'],modes:['light','dark'],widths:[320,402]}));
} finally {
 await context?.close();await browser?.close();await server?.close();
 const {createServer:probeServer}=await import('node:net');await new Promise((resolve,reject)=>{const probe=probeServer();probe.once('error',reject);probe.listen(port,'127.0.0.1',()=>probe.close(error=>error?reject(error):resolve()));});console.log(JSON.stringify({closedTestPort:port}));
}
