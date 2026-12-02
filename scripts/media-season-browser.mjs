// Isolated SQLite fixture; never writes to the user's collection.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {spawn,spawnSync} from 'node:child_process';
import {pathToFileURL} from 'node:url';
import {createServer} from 'node:net';
const {chromium}=await import(process.env.EVAORBIT_PLAYWRIGHT_MODULE||'playwright');
await fs.mkdir('tmp',{recursive:true});
const directory=await fs.mkdtemp(path.resolve('tmp/media-season-'));
const env={...process.env,EVAORBIT_DATA_BACKEND:'sqlite',EVAORBIT_SQLITE_PATH:path.join(directory,'fixture.db'),EVAORBIT_MEDIA_COVER_DIR:path.join(directory,'covers'),VERCEL:'',EVAORBIT_SQLITE_LOOPBACK_LAUNCHER:'1'};
const seeded=spawnSync(process.execPath,['--experimental-loader',pathToFileURL(path.resolve('scripts/typescript-test-loader.mjs')).href,'--input-type=module','--eval',"import {seedMedia} from './scripts/media-readonly-fixture.mjs';await seedMedia();"],{env,encoding:'utf8'});
assert.equal(seeded.status,0,seeded.stderr);
const port=await new Promise(resolve=>{const server=createServer();server.listen(0,'127.0.0.1',()=>{const port=server.address().port;server.close(()=>resolve(port));});});
let web,browser,exited,log='';
try{
 web=spawn(process.execPath,['node_modules/next/dist/bin/next','dev','-H','127.0.0.1','-p',String(port)],{env,windowsHide:true,stdio:['ignore','pipe','pipe']});
 exited=new Promise(resolve=>web.once('exit',resolve));
 web.stdout.on('data',d=>log+=d);web.stderr.on('data',d=>log+=d);
 console.log(JSON.stringify({pid:web.pid,port,isolated:true}));
 for(let i=0;i<100&&!log.includes('Ready in');i++){if(web.exitCode!==null)throw Error(log);await new Promise(r=>setTimeout(r,200));}
 browser=await chromium.launch({channel:'chrome',headless:true});
 const context=await browser.newContext({viewport:{width:402,height:874},isMobile:true,hasTouch:true});
 const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(String(e)));
 await page.route('**/api/preferences/appearance',r=>r.fulfill({json:{uiLanguage:'en',englishFont:'ibm',appearanceMode:'light'}}));
 const sheet=page.locator('.form-sheet-layer[data-state="open"]');
 await page.goto(`http://127.0.0.1:${port}/media`);
 await page.locator('.home-quick-log-trigger').click();await sheet.waitFor();
 await sheet.getByRole('button',{name:'TV Shows',exact:true}).click();
 const disclosure=sheet.getByRole('button',{name:/Series & season/}),number=sheet.locator('input[type="number"]');
 assert.equal(await disclosure.getAttribute('aria-expanded'),'false');assert.equal(await number.inputValue(),'');
 const seriesChooser=sheet.locator('summary[aria-label="Series / Franchise"]');
 assert.equal(await seriesChooser.locator('xpath=ancestor::*[@aria-hidden][1]').getAttribute('aria-hidden'),'true','Series chooser is hidden for standalone TV shows');
 await page.addStyleTag({content:'nextjs-portal { display:none; }'});
 await page.locator('.form-sheet-body').evaluate(el=>{el.scrollTop=0;});
 await page.screenshot({path:path.join(directory,'tv-show-default.png'),animations:'disabled'});
 await sheet.getByLabel('Original title',{exact:true}).fill('A show without seasons');
 await sheet.getByLabel('Status',{exact:true}).selectOption('planned');
 const saved=page.waitForResponse(r=>r.request().method()==='POST'&&new URL(r.url()).pathname==='/api/media');
 await sheet.locator('.form-sheet-footer button.primary').click();
 const response=await saved;assert.equal(response.status(),201);
 const item=await response.json();assert.equal(item.seriesId,null);assert.equal(item.seasonNumber,null);assert.equal(item.seasonTitle,null);
 await sheet.waitFor({state:'detached'});
 await page.goto(`http://127.0.0.1:${port}/media/${item.id}`);
 await page.getByRole('button',{name:'Edit',exact:true}).click();await sheet.waitFor();
 assert.equal(await disclosure.getAttribute('aria-expanded'),'false');
 await disclosure.focus();await page.keyboard.press('Enter');
 assert.equal(await seriesChooser.locator('xpath=ancestor::*[@aria-hidden][1]').getAttribute('aria-hidden'),'false','Series chooser is available after expanding');
 await sheet.getByLabel('Season number',{exact:true}).fill('2');
 await sheet.getByLabel('Season title',{exact:true}).fill('The next chapter');
 await disclosure.click();assert.match(await disclosure.innerText(),/Season 2 · The next chapter/);
 await disclosure.click();assert.equal(await number.inputValue(),'2');
 for(const width of [402,1280]){
  await page.setViewportSize({width,height:874});
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await disclosure.scrollIntoViewIfNeeded();await page.screenshot({path:path.join(directory,`season-${width}.png`),animations:'disabled'});
 }
 await sheet.locator('.form-sheet-footer button.primary').click();await sheet.waitFor({state:'detached'});
 await page.getByRole('button',{name:'Edit',exact:true}).click();await sheet.waitFor();
 assert.equal(await disclosure.getAttribute('aria-expanded'),'true');assert.equal(await number.inputValue(),'2');
 assert.equal(await sheet.getByLabel('Season title',{exact:true}).inputValue(),'The next chapter');
 await sheet.getByRole('button',{name:'Movies',exact:true}).click();
 await sheet.getByRole('button',{name:'TV Shows',exact:true}).click();
 assert.equal(await disclosure.getAttribute('aria-expanded'),'false');assert.equal(await number.inputValue(),'');
 assert.deepEqual(errors,[]);console.log(JSON.stringify({passed:true,evidence:directory,checks:'optional season create/save; keyboard disclosure; retained values and summary; edit auto-open; type reset; mobile/desktop overflow'}));
}finally{
 await browser?.close();
 if(web){if(process.platform==='win32'&&web.exitCode===null)spawnSync('taskkill',['/PID',String(web.pid),'/T','/F'],{windowsHide:true,timeout:5000});web.kill();web.stdout.destroy();web.stderr.destroy();await exited;}
 await new Promise((resolve,reject)=>{const probe=createServer();probe.once('error',reject);probe.listen(port,'127.0.0.1',()=>probe.close(resolve));});
 console.log(JSON.stringify({closedPort:port}));
}
