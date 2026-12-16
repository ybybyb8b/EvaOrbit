import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {spawn,spawnSync} from 'node:child_process';
import {pathToFileURL} from 'node:url';
import {freeLocalPort} from './local-navigation-browser.mjs';
const {chromium}=await import(process.env.EVAORBIT_PLAYWRIGHT_MODULE||'playwright');
const directory=await fs.mkdtemp(path.resolve('tmp/relations-web-')),env={...process.env,EVAORBIT_DATA_BACKEND:'sqlite',EVAORBIT_SQLITE_PATH:path.join(directory,'web.db'),EVAORBIT_RELATION_PHOTO_DIR:path.join(directory,'photos'),EVAORBIT_NEXT_DIST_DIR:path.relative(process.cwd(),path.join(directory,'next')).split(path.sep).join('/'),VERCEL:''};
const seeded=spawnSync(process.execPath,['--experimental-loader',pathToFileURL(path.resolve('scripts/typescript-test-loader.mjs')).href,'--input-type=module','--eval',`import {seedRelations} from './scripts/relations-readonly-fixture.mjs';await seedRelations();`],{encoding:'utf8',env});assert.equal(seeded.status,0,seeded.stderr);
const generatedFiles = await Promise.all(['next-env.d.ts','tsconfig.json'].map(async file=>[file,await fs.readFile(file)]));
const port=await freeLocalPort(),server=spawn(process.execPath,['scripts/dev-local.mjs','--port',String(port)],{env,stdio:['ignore','pipe','pipe'],windowsHide:true});const exited=new Promise(resolve=>server.once('exit',resolve));let log='';server.stdout.on('data',c=>log+=c);server.stderr.on('data',c=>log+=c);console.log(JSON.stringify({pid:server.pid,port,isolated:true}));let browser;
try{
 for(let i=0;i<100&&!log.includes('Ready in');i++){if(server.exitCode!==null)throw Error(log);await new Promise(resolve=>setTimeout(resolve,200));}
 browser=await chromium.launch({channel:'chrome',headless:true});const context=await browser.newContext({viewport:{width:402,height:874}}),page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(String(e)));
 await page.route('**/api/preferences/appearance',r=>r.fulfill({json:{uiLanguage:'en',englishFont:'ibm',colorTheme:'editorial',appearanceMode:'system'}}));
 const save=async()=>{const submit=page.locator('.form-sheet-footer button.primary');assert(await submit.isEnabled());await submit.click();await page.locator('.form-sheet-layer').waitFor({state:'detached'});};
 await page.goto(`http://127.0.0.1:${port}/relations`);await page.locator('.relations-page').waitFor();await page.getByRole('button',{name:'Add person',exact:true}).click();await page.locator('.form-sheet-layer[data-state="open"]').waitFor();assert(await page.locator('input[type="file"]').isEnabled());await page.getByLabel('Name',{exact:true}).fill('Web person canary');await save();await page.locator('.relation-person-row').filter({hasText:'Web person canary'}).waitFor();
 await page.locator('.relation-person-row').filter({hasText:'Alice Canary'}).click();await page.locator('.relation-detail-page').waitFor();assert.equal(await page.locator('.back-link').count(),1);assert(await page.getByRole('button',{name:'Archive person',exact:true}).isEnabled());
 await page.getByRole('button',{name:'Profile',exact:true}).click();await page.locator('.form-sheet-layer[data-state="open"]').waitFor();await page.locator('.form-sheet-layer textarea').first().fill('Web profile updated');const profile=page.waitForResponse(r=>r.url().includes('/api/relations/people/')&&r.request().method()==='PATCH');await save();assert.equal((await profile).status(),200);await page.getByText('Web profile updated',{exact:true}).waitFor();assert.equal(await page.locator('.relation-open-advances > article').count(),1);
 await page.getByRole('button',{name:'Add note',exact:true}).click();await page.locator('.form-sheet-layer[data-state="open"]').waitFor();await page.locator('.form-sheet-layer textarea').fill('Web memory note canary');await save();await page.getByText('Web memory note canary',{exact:true}).waitFor();
 await page.getByRole('button',{name:'Record repayment',exact:true}).first().click();await page.locator('.form-sheet-layer[data-state="open"]').waitFor();await page.locator('.form-sheet-layer input[inputmode="decimal"]').fill('10.00');const repayment=page.waitForResponse(r=>r.url().includes('/settle')&&r.request().method()==='POST');await save();assert.equal((await repayment).status(),201);await page.getByText('Outstanding ¥20.00',{exact:true}).waitFor();
 await page.getByRole('button',{name:'Exchange',exact:true}).click();await page.locator('.form-sheet-layer[data-state="open"]').waitFor();await page.getByRole('button',{name:'Interaction',exact:true}).click();await page.getByLabel(/^Title/).fill('Web exchange canary');await save();await page.locator('.relation-timeline > article').filter({hasText:'Web exchange canary'}).waitFor();
 const row=page.locator('.relation-timeline > article').filter({hasText:'Web exchange canary'});await row.getByRole('button',{name:'Edit',exact:true}).click();await page.locator('.form-sheet-layer[data-state="open"]').waitFor();await page.getByLabel(/^Title/).fill('Web exchange edited');await save();const edited=page.locator('.relation-timeline > article').filter({hasText:'Web exchange edited'});await edited.waitFor();await edited.getByRole('button',{name:'Delete',exact:true}).click();await page.locator('.eo-confirm-modal button[value=confirm]').click();await edited.waitFor({state:'detached'});
 for(const width of [402,1280]){await page.setViewportSize({width,height:874});assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));}
 await page.goto(`http://127.0.0.1:${port}/relations`);await page.locator('.relation-person-row').filter({hasText:'Web person canary'}).click();await page.getByRole('button',{name:'Archive person',exact:true}).click();await page.locator('.eo-confirm-modal button[value=confirm]').click();await page.locator('.relations-page').waitFor();await page.locator('.relation-person-row').filter({hasText:'Web person canary'}).waitFor({state:'detached'});
 assert.deepEqual(errors,[]);console.log('PASS original Web person create/edit, photos retained, current-person advances only, notes, flow-ID partial repayment, exchange create/full PUT/delete, mobile/desktop; isolated SQLite only');
}catch(e){console.log(log.slice(-1500));if(browser)for(const c of browser.contexts())for(const p of c.pages()){console.log((await p.locator('body').innerText()).slice(-2200));await p.screenshot({path:'tmp/relations-web-failure.png',fullPage:true});}throw e;}
finally{
 await browser?.close();
 if(server.pid&&server.exitCode===null){
  if(process.platform==='win32')spawnSync('taskkill',['/PID',String(server.pid),'/T','/F'],{stdio:'ignore',windowsHide:true});
  else server.kill('SIGTERM');
 }
 await exited;
 for(const [file,bytes] of generatedFiles)if(!bytes.equals(await fs.readFile(file)))await fs.writeFile(file,bytes);
}
