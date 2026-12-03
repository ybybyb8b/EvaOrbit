import assert from 'node:assert/strict';
import fs from 'node:fs/promises';import path from 'node:path';import {createServer} from 'vite';
import {freeLocalPort} from './local-navigation-browser.mjs';
const {chromium}=await import(process.env.EVAORBIT_PLAYWRIGHT_MODULE||'playwright');
const root=path.resolve('tmp/compact-navigation-fixture');await fs.mkdir(root,{recursive:true});
await fs.writeFile(path.join(root,'index.html'),'<html><head><meta name="viewport" content="width=device-width,initial-scale=1"/></head><body><div id="root"></div><script type="module" src="/main.tsx"></script></body></html>');
await fs.writeFile(path.join(root,'main.tsx'),`
import React,{useState} from 'react';import {createRoot} from 'react-dom/client';
import {LocaleController} from '@/components/locale-controller';
import {ThemeController} from '@/components/theme-controller';
import {PageHeading} from '@/components/page-heading';
import {PageTitle,PageNavigationActions,PageNavigationBackAction} from '@/components/page-navigation-heading';
import {LocalNavigationProvider,LocalNavigationHeader,LocalDesktopBack} from '@/local-trackers/navigation-header';
import {DownloadStatusProvider,LocalDownloadStatus} from '@/local-trackers/download-status';
import {Icon} from '@/components/icons';import '@/app/globals.css';import '@/app/fonts.css';import '@/local-trackers/style.css';
const refresh=()=>{},appearance={uiLanguage:'en'};
window.actions=0;window.backs=0;window.subBacks=0;
function Actions(){return <div className="page-actions"><button aria-label="Edit record" className="button secondary" onClick={()=>window.actions++}><Icon name="edit"/><span>Edit</span></button><button aria-label="Add record" className="button primary" onClick={()=>window.actions++}><Icon name="plus"/><span>Add record</span></button></div>;}
function App(){const [route,setRoute]=useState('Tasks');window.go=setRoute;return <LocaleController localOnly defaults={appearance}><ThemeController/><DownloadStatusProvider><LocalNavigationProvider fallback={()=>window.backs++}><LocalDownloadStatus module="Fixture" capturedAt="2026-12-03T04:00:00Z" busy={false} error="" refresh={refresh}/><div className="app-shell local-shell local-tracker-app local-signed-in"><main className="main-content has-page-back"><LocalDesktopBack/><div className="page" key={route}>{route==='Custom'?<header><PageTitle>A long record title with enough information to test the compact navigation</PageTitle><PageNavigationActions><Actions/></PageNavigationActions></header>:<PageHeading eyebrow="LIFE" title={route} description={route==='Tracker'?'Personal tracker group':undefined} action={<Actions/>}/>} {route==='Nested'&&<PageNavigationBackAction onBack={()=>window.subBacks++}/>}<section className="editor-card" data-content><h2>Records</h2><p>Existing page content stays in place.</p><button onClick={()=>window.actions++}>Content action</button></section></div></main><LocalNavigationHeader spaces={<button className="spaces-drawer-trigger" aria-label="Open spaces"><Icon name="more"/></button>}/></div></LocalNavigationProvider></DownloadStatusProvider></LocaleController>;}
createRoot(document.getElementById('root')).render(<App/>);
`);
const port=await freeLocalPort();let browser;
const server=await createServer({configFile:false,root,publicDir:path.resolve('public'),resolve:{alias:{'@':path.resolve('src')}},esbuild:{jsx:'automatic'},server:{host:'127.0.0.1',port,strictPort:true,fs:{allow:[process.cwd()]}},plugins:[{name:'client',transform(code,id){if(/\.[jt]sx?$/.test(id))return code.replace(/^["']use client["'];?\s*/,'');}}]});
const errors=[];
try{await server.listen();console.log(JSON.stringify({pid:process.pid,port}));browser=await chromium.launch({channel:'chrome',headless:true});const page=await browser.newPage({viewport:{width:402,height:874}});page.on('pageerror',error=>errors.push(String(error)));await page.route('**/api/**',route=>route.fulfill({json:{}}));await page.goto('http://127.0.0.1:'+port,{waitUntil:'networkidle'});
for(const mode of ['light','dark'])for(const width of [320,402,1280]){
 await page.setViewportSize({width,height:874});await page.locator('html').evaluate((e,mode)=>e.dataset.mode=mode,mode);
 for(const route of ['Tasks','Tracker','Custom','Nested']){await page.evaluate(route=>window.go(route),route);const nav=page.locator(width<=720?'.mobile-global-header':'.desktop-page-navigation');await nav.locator('h1').waitFor();await page.waitForFunction(()=>document.querySelectorAll('.compact-page-title').length===1);
 assert.equal(await page.locator('html').getAttribute('data-mode'),mode);assert.equal(await page.locator('h1').count(),1);assert.equal(await page.locator('.page > .page-header').count(),0);assert.equal(await nav.locator('.page-back-button').innerText(),'');assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
 const h=await nav.locator('h1').boundingBox(),b=await nav.locator('.page-back-button').boundingBox(),menu=width<=720?await nav.getByRole('button',{name:'Open spaces'}).boundingBox():null;assert(h.x>=b.x+b.width-1);assert(h.width>20,'title remains visible');if(menu)assert(h.x+h.width<=menu.x+1);const before=await page.evaluate(()=>window.actions);await nav.getByRole('button',{name:'Edit record'}).click();assert.equal(await page.evaluate(()=>window.actions),before+1);
 if(route==='Tracker')await page.getByText('Personal tracker group',{exact:true}).waitFor();
 if(route==='Nested'){await nav.getByRole('button',{name:'Back to previous page'}).click();assert((await page.evaluate(()=>window.subBacks))>0);}else{const before=await page.evaluate(()=>window.backs);await nav.getByRole('button',{name:'Back to previous page'}).click();assert.equal(await page.evaluate(()=>window.backs),before+1,'nested back clears on page change');}
 }
 await page.screenshot({path:'tmp/compact-navigation-'+mode+'-'+width+'.png',fullPage:true});
}
assert.deepEqual(errors,[]);console.log(JSON.stringify({passed:true,widths:[320,402,1280],modes:2,singleTitle:true,actions:true,backCleanup:true,resize:true}));
}finally{await browser?.close();await server.close();const {createServer:probeServer}=await import('node:net');await new Promise((resolve,reject)=>{const probe=probeServer();probe.on('error',reject);probe.listen(port,'127.0.0.1',()=>probe.close(resolve));});console.log(JSON.stringify({closedTestPort:port}));}
