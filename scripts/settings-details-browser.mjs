// Real settings views with synthetic records, request handlers and Native status.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {createServer} from 'vite';
import {freeLocalPort} from './local-navigation-browser.mjs';
const {chromium}=await import(process.env.EVAORBIT_PLAYWRIGHT_MODULE || 'playwright');
const root=path.resolve('tmp/settings-details-preview');await fs.mkdir(root,{recursive:true});
await fs.writeFile(path.join(root,'index.html'),'<html><head><meta name="viewport" content="width=device-width,initial-scale=1"/></head><body><div id="root"></div><script type="module" src="/main.tsx"></script></body></html>');
await fs.writeFile(path.join(root,'link.tsx'),`import React from 'react';export default function Link(props){return <a {...props}/>;}`);
await fs.writeFile(path.join(root,'navigation.ts'),`export const useRouter=()=>({refresh(){},push(){},replace(){},back(){}});export const usePathname=()=>'/settings';`);
await fs.writeFile(path.join(root,'actions.ts'),`export const changeAgentConnection=async()=>({ok:true,message:'Synthetic save'});export const syncAgentConnections=async()=>({ok:true,message:'Synthetic sync'});`);
await fs.writeFile(path.join(root,'main.tsx'),`
import React from 'react';import {createRoot} from 'react-dom/client';
import {LocaleController} from '@/components/locale-controller';
import {ErrorFeedbackProvider} from '@/components/error-feedback';
import {SettingsDetail} from '@/components/settings-detail';
import {FormSheet} from '@/components/form-sheet';
import {AppearanceSettings} from '@/components/appearance-settings';
import {LifeDaySettings} from '@/app/settings/life-day-settings';
import {CalendarInterpretationView} from '@/app/settings/calendar-interpretation/view';
import {TimelineAssociationView} from '@/app/settings/timeline-association/view';
import {NotificationsView} from '@/app/notifications/notifications-view';
import {AccountBackupSettings} from '@/components/account-backup-settings';
import {AccountSettings} from '@/components/account-settings';
import {SyncManager} from '@/components/sync-manager';
import {AppleHealthSection} from '@/app/health/apple-health-section';
import {AppleIntegrationSection} from '@/app/settings/apple-integration/section';
import {ParlorSettings} from '@/components/parlor-settings';
import {AiAccessView} from '@/app/settings/ai-access/view';
import {defaultCalendarInterpretation} from '@/lib/calendar-interpretation';
import '@/app/globals.css';
const query=new URLSearchParams(location.search),page=query.get('page')||'appearance',local=query.has('local');
const detail=(title,child)=><SettingsDetail title={title} embedded={local}>{child}</SettingsDetail>;
const account=<AccountSettings email='settings@example.invalid' onSwitch={()=>{}} onSignOut={async()=>{}}/>;
const permissions=[{key:'inbox:search',resource:'inbox',operation:'search',label:'查询收件',writes:false,sensitive:false}];
const connection={client_id:'fixture',name:'Fixture assistant',state:'active',policy:{permissions:['inbox:search'],projectIds:[],trackerIds:[],projectFields:[],allProjects:false,allTrackers:false,inboxOwn:true},revision:1,authorized_at:null,expires_at:null};
let content;
if(page==='appearance')content=detail('App & Appearance',<AppearanceSettings localOnly/>);
if(page==='appearance-modal')content=<><h1>Appearance preview</h1><FormSheet title='Language & appearance' onClose={()=>{}}><AppearanceSettings localOnly/></FormSheet></>;
if(page==='life-day')content=<LifeDaySettings/>;
if(page==='calendar')content=<CalendarInterpretationView initialSettings={defaultCalendarInterpretation()} records={[]}/>;
if(page==='association')content=<TimelineAssociationView settings={{version:1,revision:0,rules:[]}} trackers={[{id:1,name:'Shower'}]}/>;
if(page==='notifications')content=<NotificationsView pets={[]} initial={{upcoming:[],routines:[],reminders:[],history:[],mealRules:[{mealType:'breakfast',enabled:true,remindAt:'10:00'},{mealType:'lunch',enabled:false,remindAt:'14:00'},{mealType:'dinner',enabled:false,remindAt:'20:00'}]}}/>;
if(page==='backup')content=detail('Account & Backup',<AccountBackupSettings account={account} onExport={local?async()=>{window.fixtureExports=(window.fixtureExports||0)+1;}:undefined} onSync={local?()=>{}:undefined}/>);
if(page==='sync')content=<SyncManager local={local} statuses={query.has('error')?{health:{error:'Synthetic download failure'}}:{}} onRefreshAll={local?()=>{}:undefined} onRefresh={local?()=>{}:undefined}/>;
if(page==='health')content=detail('Apple Health',<AppleHealthSection readOnly/>);
if(page==='apple')content=detail('Calendar & Reminders',<AppleIntegrationSection readOnly/>);
if(page==='parlor')content=<ParlorSettings accountId='fixture' back={<a href='/settings'>All settings</a>}/>;
if(page==='access')content=<AiAccessView connections={[connection]} selectedId='fixture' permissions={permissions} lastSeen={{}} projects={[]} trackers={[]} events={[]} onHistoryPage={false}/>;
createRoot(document.getElementById('root')).render(<LocaleController localOnly defaults={{uiLanguage:query.has('zh')?'zh-CN':'en'}}><ErrorFeedbackProvider>{content}</ErrorFeedbackProvider></LocaleController>);
`);
const port=await freeLocalPort();let browser;
const server=await createServer({configFile:false,root,optimizeDeps:{noDiscovery:true,include:['react','react-dom','react-dom/client','react/jsx-runtime','react/jsx-dev-runtime','reicon-react']},publicDir:path.resolve('public'),define:{'process.env.EVAORBIT_TIME_ZONE':JSON.stringify('Asia/Shanghai')},resolve:{alias:{'@':path.resolve('src'),'next/link':path.join(root,'link.tsx'),'next/navigation':path.join(root,'navigation.ts')}},plugins:[{name:'synthetic-actions',enforce:'pre',resolveId(source,importer){if((source==='./actions'&&importer?.includes('ai-access'))||source.replaceAll('\\','/').includes('/settings/ai-access/actions'))return path.join(root,'actions.ts');}}],esbuild:{jsx:'automatic'},server:{host:'127.0.0.1',port,strictPort:true,fs:{allow:[process.cwd()]}}});
try{
 await server.listen();console.log(JSON.stringify({pid:process.pid,port}));browser=await chromium.launch({channel:'chrome',headless:true});
 const context=await browser.newContext({viewport:{width:402,height:874},hasTouch:true,isMobile:true});
 await context.addInitScript(()=>{
   window.fixtureNativeCalls=[];
   window.EvaOrbitNative={version:1,call:async(method)=>{
     window.fixtureNativeCalls.push(method);let result;
     if(method==='host.getInfo')result={methods:['healthkit.getStatus','eventkit.getStatus']};
     else if(method==='healthkit.getStatus'){if(location.search.includes('failNative'))throw Error('Synthetic status failure');result={available:true,authorizationRequested:true,hasReadData:true,pendingCount:0,credentialConfigured:true,lastError:null,lastLocalSync:null,lastSuccessfulUpload:null,backgroundDelivery:{sleep:'enabled'},metrics:[{metric:'sleep',name:'Sleep'}]};}
     else if(method==='eventkit.getStatus')result={available:true,calendarPermission:'full_access',reminderPermission:'full_access',calendars:[{identifier:'fixture',title:'Personal Calendar',sourceTitle:'iCloud'}],reminderLists:[]};
     else return {ok:false,error:{code:'fixture',message:'Unsupported fixture method'}};
     return {ok:true,result};
   }};
 });
 const page=await context.newPage(),errors=[],writes=[];page.on('pageerror',e=>{errors.push(String(e));console.error(e);});
 await context.route('**/api/**',async route=>{
   const req=route.request(),pathname=new URL(req.url()).pathname;if(req.method()!=='GET')writes.push({path:pathname,body:req.postDataJSON()});
   if(pathname==='/api/preferences/life-day')return route.fulfill({json:{fallbackTime:req.method()==='PATCH'?req.postDataJSON().fallbackTime:'04:00'}});
   if(pathname==='/api/push/bark')return route.fulfill({json:{configured:false,enabled:false}});
   return route.fulfill({json:{}});
 });
 const visit=async(name,extra='')=>{await page.goto('http://127.0.0.1:'+port+'/?page='+name+extra,{waitUntil:'networkidle'});await page.locator('h1').waitFor();};
 const collapsed=async title=>{const button=page.getByRole('button',{name:title,exact:false}).and(page.locator('[aria-expanded]'));assert.equal(await button.getAttribute('aria-expanded'),'false');return button;};
 for(const name of ['appearance','life-day','calendar','association','notifications','backup','sync','health','apple','parlor','access']){
   await visit(name);assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,name+' mobile overflow');
   await page.screenshot({path:'tmp/settings-detail-'+name+'-mobile.png',fullPage:true});
   await page.setViewportSize({width:1440,height:1000});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,name+' desktop overflow');await page.screenshot({path:'tmp/settings-detail-'+name+'-desktop.png',fullPage:true});await page.setViewportSize({width:402,height:874});
 }
 await visit('appearance');await collapsed('Colorway');const fonts=await collapsed('Language & type');await fonts.click();await page.getByRole('button',{name:'August English interface',exact:true}).click();await fonts.click();await fonts.click();assert.equal(await page.getByRole('button',{name:'August English interface',exact:true}).getAttribute('aria-pressed'),'true');
 await visit('life-day');await collapsed('How the day boundary works');await page.locator('input[type=time]').fill('05:00');await page.getByRole('button',{name:'Save',exact:true}).click();await page.waitForFunction(()=>document.querySelector('input[type=time]')?.value==='05:00');assert(writes.some(row=>row.path.endsWith('/life-day')&&row.body.fallbackTime==='05:00'));
 await visit('association');await page.getByRole('button',{name:'Add rule',exact:true}).click();const timing=await collapsed('Time matching');await timing.click();const tolerance=page.getByRole('spinbutton');await tolerance.fill('12');await timing.click();await timing.click();assert.equal(await tolerance.inputValue(),'12');
 await page.getByRole('textbox',{name:'Rule name',exact:true}).fill('Shower');await page.getByRole('textbox',{name:'Calendar title',exact:true}).fill('Shower');await tolerance.fill('-1');await timing.click();await page.getByRole('button',{name:'Save rule',exact:true}).click();assert.equal(await timing.getAttribute('aria-expanded'),'true');assert.equal(await tolerance.evaluate(input=>document.activeElement===input),true);
 await visit('notifications');assert.equal(await page.locator('.notification-channels').count(),0);await page.getByRole('button',{name:'Channels',exact:true}).click();await page.locator('.notification-channels').waitFor();await page.getByRole('button',{name:'Rules',exact:true}).click();await collapsed('Missing meal reminders');
 await visit('backup','&local');await collapsed('Preserved data & backup scope');await page.getByRole('button',{name:'Export backup',exact:true}).click();await page.waitForFunction(()=>window.fixtureExports===1);
 await visit('sync','&local&error');await page.getByRole('button',{name:/Synthetic download failure/}).waitFor();await collapsed('Downloaded modules');
 await visit('health');await collapsed('Sync details & supported data');assert.equal(await page.evaluate(()=>window.fixtureNativeCalls.some(method=>/requestAccess|revoke|synchronize/.test(method))),false);
 await visit('parlor');const group=await collapsed('Models & intelligence');await group.click();await page.getByRole('button',{name:/Context History/}).click();await page.getByText('Update Host to manage context',{exact:true}).waitFor();
 await visit('access');await collapsed('功能权限');const history=await collapsed('访问记录');await page.getByRole('button',{name:'查看访问记录',exact:true}).click();assert.equal(await history.getAttribute('aria-expanded'),'true');
 await visit('health','&failNative');await page.getByRole('button',{name:'Retry',exact:true}).waitFor();assert.equal(await page.locator('.eo-disclosure').count(),0);
 await visit('appearance-modal');await collapsed('Language & type');assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);assert.deepEqual(errors,[]);
 await page.evaluate(()=>{localStorage.setItem('evaorbit.uiLanguage','zh-CN');localStorage.setItem('evaorbit.appearanceMode','dark');});
 await visit('appearance','&zh');await page.waitForFunction(()=>document.documentElement.dataset.mode==='dark'&&document.documentElement.lang==='zh-CN');await page.screenshot({path:'tmp/settings-detail-appearance-dark-zh.png',fullPage:true});
 console.log('PASS: 11 settings pages, mobile/desktop overflow, collapsed defaults, retained drafts, save/export, visible failures, notification sections and unavailable Native states.');
}finally{await browser?.close();await server.close();const net=await import('node:net');await new Promise((resolve,reject)=>{const socket=net.createConnection({host:'127.0.0.1',port});socket.once('connect',()=>{socket.destroy();reject(Error('Preview port remains open'));});socket.once('error',resolve);});}
