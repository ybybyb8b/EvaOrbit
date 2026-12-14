// Fallback for unavailable Browser plugin; fresh ephemeral profile, loopback fixture only.
import {chromium} from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
const browser=await chromium.launch({channel:'msedge',headless:true});
let page;const errors=[];
try{
 const context=await browser.newContext({viewport:{width:402,height:874},acceptDownloads:true,colorScheme:'light'});page=await context.newPage();page.setDefaultTimeout(30000);page.on('pageerror',error=>errors.push(error.message));
 await page.goto('http://127.0.0.1:4396');await page.getByRole('button',{name:'创建加密备份',exact:true}).waitFor();
 await page.getByRole('button',{name:'创建加密备份',exact:true}).click();await page.getByText('请输入至少 12 个字符的密码并确认一致').waitFor();
 await page.getByLabel('备份密码',{exact:true}).fill('synthetic-ui-password-123');await page.getByLabel('确认密码（创建时）',{exact:true}).fill('synthetic-ui-password-123');
 await page.getByRole('button',{name:'创建加密备份',exact:true}).click();await page.getByRole('button',{name:'保存备份文件',exact:true}).waitFor({timeout:60000});await page.getByText(/完整性校验通过/).waitFor();
 const downloadEvent=page.waitForEvent('download');await page.getByRole('button',{name:'保存备份文件',exact:true}).click();const download=await downloadEvent;
 const directory=fs.mkdtempSync(path.resolve('tmp/backup-ui-download-')),filename=path.join(directory,'synthetic.eobak');await download.saveAs(filename);assert(fs.statSync(filename).size>0);
 const fileGroup=page.getByRole('group',{name:'选择备份文件',exact:true}),fileInput=fileGroup.locator('input[type="file"]');
 const choose=page.waitForEvent('filechooser');await fileGroup.getByRole('button',{name:'选择文件',exact:true}).press('Enter');await(await choose).setFiles(filename);
 await fileGroup.getByText('synthetic.eobak',{exact:true}).waitFor();assert.equal(await fileInput.inputValue(),'');
 // Clearing the native chooser on cancellation must preserve the selected file.
 await fileInput.setInputFiles([]);await fileGroup.getByText('synthetic.eobak',{exact:true}).waitFor();
 const replace=page.waitForEvent('filechooser');await fileGroup.getByRole('button',{name:'更换文件',exact:true}).click();await(await replace).setFiles(filename);
 await page.getByLabel('备份密码',{exact:true}).fill('wrong synthetic password');await page.getByRole('button',{name:'验证并预览',exact:true}).click();await page.getByText(/no identity matched|incorrect|decrypt|password/i).waitFor({timeout:60000});
 await page.getByLabel('备份密码',{exact:true}).fill('synthetic-ui-password-123');await page.getByRole('button',{name:'验证并预览',exact:true}).click();await page.getByText(/完整性校验通过/).waitFor({timeout:60000});
 const longName='这是一份用于检查文件选择按钮及较长文件名称换行的合成备份文件.eobak',longFile=path.join(directory,longName);fs.copyFileSync(filename,longFile);await fileInput.setInputFiles(longFile);await fileGroup.getByText(longName,{exact:true}).waitFor();
 for(const width of [402,1280]){await page.setViewportSize({width,height:874});assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));assert(await page.locator('input[type="file"]').evaluateAll(inputs=>inputs.every(input=>getComputedStyle(input).display==='none')));await page.screenshot({path:`tmp/backup-encrypted-${width}.png`,fullPage:true});}
 const spectrum=await browser.newContext({viewport:{width:402,height:874},colorScheme:'light'});await spectrum.addInitScript(()=>localStorage.setItem('evaorbit.localDesignTheme','spectrum'));const spectrumPage=await spectrum.newPage();await spectrumPage.goto('http://127.0.0.1:4396');const spectrumFiles=spectrumPage.getByRole('group',{name:'选择备份文件',exact:true});await spectrumFiles.getByRole('button',{name:'选择文件',exact:true}).waitFor();assert.equal(await spectrumPage.locator('html').getAttribute('data-theme'),'spectrum');await spectrumFiles.locator('input[type="file"]').setInputFiles(longFile);assert(await spectrumPage.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));await spectrumPage.screenshot({path:'tmp/backup-file-select-spectrum-402.png',fullPage:true});await spectrum.close();
 assert.deepEqual(errors,[]);console.log('PASS: themed hidden-input file controls, keyboard chooser, same-file reselection, cancellation preservation, long filenames, Vintage/Spectrum, 402/1280 and encrypted verification.');await context.close();fs.rmSync(directory,{recursive:true,force:true});
}catch(error){console.error(errors);if(page){console.error((await page.locator('body').innerText()).slice(0,3000));await page.screenshot({path:'tmp/backup-ui-error.png',fullPage:true});}throw error;}finally{await browser.close();}
