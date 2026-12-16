import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {createServer} from 'vite';
import {freeLocalPort} from './local-navigation-browser.mjs';
const {chromium}=await import(process.env.EVAORBIT_PLAYWRIGHT_MODULE || 'playwright');
const root=path.resolve('tmp/settings-navigation-preview');
await fs.mkdir(root,{recursive:true});
await fs.writeFile(path.join(root,'index.html'),'<html><head><meta name="viewport" content="width=device-width, initial-scale=1"/></head><body><div id="root"></div><script type="module" src="/main.tsx"></script></body></html>');
await fs.writeFile(path.join(root,'link.tsx'),`import React from 'react';export default function Link(props){return <a {...props}/>;}`);
await fs.writeFile(path.join(root,'main.tsx'),`
import React,{useState} from 'react';import {createRoot} from 'react-dom/client';
import {LocaleController} from '@/components/locale-controller';
import {SettingsDirectory} from '@/app/settings/settings-directory';
import {AppearanceSettings} from '@/components/appearance-settings';
import {ParlorActivity} from '@/components/parlor-activity';
import {AppSidebar,SpacesNavigation} from '@/components/app-navigation';
import '@/app/globals.css';
function Preview(){const [section,setSection]=useState(''),q=new URLSearchParams(location.search),local=q.has('local');
 const Link=props=><a {...props} onClick={e=>{props.onClick?.(e);e.preventDefault();setSection(props.href);}}/>;
 return <LocaleController localOnly defaults={{uiLanguage:q.has('en')?'en':'zh-CN'}}><div className="app-shell"><AppSidebar pathname={section||'/settings'} LinkComponent={Link} brandImage={null}/><main className="main-content"><SpacesNavigation pathname={section||'/settings'} LinkComponent={Link}/>{section==='/settings/app-appearance'?<div className="page"><button onClick={()=>setSection('')}>Back to settings</button><div className="provider-card"><AppearanceSettings localOnly/></div></div>:<SettingsDirectory localMode={local} onNavigate={local?setSection:undefined}/>}</main><ParlorActivity scope="synthetic" supported={false} onNavigate={setSection}/></div></LocaleController>;}
createRoot(document.getElementById('root')).render(<Preview/>);`);
const port=await freeLocalPort();
const server=await createServer({configFile:false,root,define:{'process.env.EVAORBIT_TIME_ZONE':JSON.stringify('Asia/Shanghai')},publicDir:path.resolve('public'),resolve:{alias:{'@':path.resolve('src'),'next/link':path.join(root,'link.tsx')}},esbuild:{jsx:'automatic'},server:{host:'127.0.0.1',port,strictPort:true,fs:{allow:[process.cwd()]}}});
let browser;
try {
 await server.listen();console.log(JSON.stringify({port,pid:process.pid}));
 browser=await chromium.launch({channel:'chrome',headless:true});
 const context=await browser.newContext({viewport:{width:402,height:874},isMobile:true,hasTouch:true});
 await context.addInitScript(()=>{if(!location.search.includes('host'))return;const valid=!location.search.includes('unknown');window.EvaOrbitNative={version:1,call:async()=>({ok:true,result:{appVersion:valid?'1.0.0':'unknown',buildVersion:valid?'127.2':'unknown',methods:[]}})};});
 const page=await context.newPage(),errors=[];page.on('pageerror',e=>{errors.push(String(e));console.error(String(e));});
 const ball=page.locator('[data-parlor-activity]');
 for(const query of ['?local','?local&en','?en','?local&host','?local&en&host','?local&host&unknown']){
  await page.goto('http://127.0.0.1:'+port+query,{waitUntil:'networkidle'});
  await page.locator('.settings-directory').waitFor();
  assert.equal(await page.locator('.settings-directory-group').count(),5);
  const version=page.locator('.settings-installed-version');
  if(query.includes('host')&&!query.includes('unknown')){
   await version.waitFor();
   assert.equal(await version.innerText(),query.includes('&en')?'Version 1.0.0 · Build 127.2':'版本 1.0.0 · 构建 127.2');
   if(!query.includes('&en'))await page.locator('.settings-context-strip').screenshot({path:'tmp/settings-installed-version.png'});
  }else assert.equal(await version.count(),0,'Web and unknown bundle metadata do not show a fake version');
  assert.equal(await page.locator('.settings-directory-item').count(),query.includes('local')?10:11);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  if(!query.includes('local'))assert.equal(await page.locator('.settings-directory a[href="/settings/app-appearance"]').count(),1);
  await page.screenshot({path:'tmp/settings-directory-'+(query.includes('en')?'en':'zh')+(query.includes('local')?'-local':'-web')+'.png',fullPage:true});
 }
 await page.goto('http://127.0.0.1:'+port+'?local&en',{waitUntil:'networkidle'});
 await ball.waitFor({state:'visible'});
 await page.getByRole('button',{name:/^App & Appearance/}).click();
 const toggle=page.getByRole('switch',{name:'Show floating ball',exact:true});
 assert.equal(await toggle.isChecked(),true);await toggle.uncheck();await ball.waitFor({state:'hidden'});
 assert.equal(await page.evaluate(()=>localStorage.getItem('eo:show-floating-ball')),'false');
 await page.screenshot({path:'tmp/settings-appearance-mobile.png',fullPage:true});
 await page.reload({waitUntil:'networkidle'});await ball.waitFor({state:'hidden'});
 await page.getByRole('button',{name:/^App & Appearance/}).click();assert.equal(await toggle.isChecked(),false);
 const other=await context.newPage();await other.goto('http://127.0.0.1:'+port+'?local&en',{waitUntil:'networkidle'});
 await toggle.check();await ball.waitFor({state:'visible'});await other.locator('[data-parlor-activity]').waitFor({state:'visible'});
 await other.close();await page.getByRole('button',{name:'Back to settings'}).click();
 await page.getByRole('button',{name:'Open spaces',exact:true}).click();
 const drawer=page.getByRole('dialog',{name:'All spaces',exact:true});await drawer.waitFor();
 assert.ok(await drawer.getByRole('region',{name:'Navigation items',exact:true}).getByRole('link').count()>=4);
 await drawer.getByRole('link',{name:'Parlor',exact:true}).waitFor();
 await page.screenshot({path:'tmp/settings-navigation-mobile.png'});
 await drawer.getByRole('link',{name:'Settings',exact:true}).click();await drawer.waitFor({state:'detached'});
 await page.setViewportSize({width:1440,height:1000});
 assert.equal(await page.locator('.main-nav a').first().getAttribute('href'),'/');
 await page.screenshot({path:'tmp/settings-directory-desktop.png',fullPage:true});
 await page.emulateMedia({colorScheme:'dark'});await page.screenshot({path:'tmp/settings-directory-dark.png',fullPage:true});
 assert.deepEqual(errors,[]);console.log('PASS: directory groups, Web/local entries, floating ball toggle/reload/cross-tab, navigation, mobile overflow.');
} finally {
 await browser?.close();await server.close();
 const net=await import('node:net');await new Promise((resolve,reject)=>{const probe=net.createConnection({host:'127.0.0.1',port});probe.once('connect',()=>{probe.destroy();reject(Error('Preview port remains open'));});probe.once('error',resolve);});
}
