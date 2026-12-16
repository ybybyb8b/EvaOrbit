import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import {createServer} from 'vite';
import {freeLocalPort} from './local-navigation-browser.mjs';

const {chromium,webkit}=await import(process.env.EVAORBIT_PLAYWRIGHT_MODULE||'playwright');
const engine=process.env.EVAORBIT_TEST_WEBKIT?'webkit':'chromium';
const executablePath=process.env.EVAORBIT_BROWSER_EXECUTABLE;
await fs.mkdir('tmp',{recursive:true});
const directory=await fs.mkdtemp(path.resolve('tmp/suggestions-browser-'));
await fs.writeFile(path.join(directory,'index.html'),'<html><head><meta name="viewport" content="width=device-width,initial-scale=1"/></head><body><div id="root"></div><script type="module" src="/main.tsx"></script></body></html>');
await fs.writeFile(path.join(directory,'link.tsx'),'export default function Link(props){return <a {...props}/>;}');
await fs.writeFile(path.join(directory,'main.tsx'),`
import {useState} from 'react';import{createRoot}from'react-dom/client';
import{FormSheet}from'@/components/form-sheet';import{SuggestedInput}from'@/components/suggested-input';
import{HealthRecordEditor}from'@/app/health/health-record-editor';
import{HealthDataProvider}from'@/components/health-data-context';
import{LocaleController}from'@/components/locale-controller';
import{TrainingExercises}from'@/app/health/training-exercises';
import{CatFoodPurchaseEditor}from'@/app/cats/food/cat-food-editors';import '@/app/globals.css';
if(location.search==='?health'){
  function ExampleLink(props){return <a {...props}/>;}
  const read=async (url,init)=>init?.method==='POST'
    ? Response.json({id:1,...JSON.parse(init.body)})
    : Response.json(['Example A','Example B','Example C'].map(title=>({title})));
  createRoot(document.getElementById('root')).render(<LocaleController localOnly defaults={{uiLanguage:'en'}}>
    <HealthDataProvider read={read} Link={ExampleLink}><FormSheet title="Add health record" onClose={()=>{}} formId="health" submitLabel="Add record">
      <HealthRecordEditor initialDate="2026-12-15" formId="health" onCancel={()=>{}} onSaved={record=>window.savedHealthRecord=record}/>
    </FormSheet></HealthDataProvider>
  </LocaleController>);
}else if(location.search==='?purchase'){
  createRoot(document.getElementById('root')!).render(<FormSheet title="添加购买记录" onClose={()=>{}}>
    <CatFoodPurchaseEditor itemId={42} formId="purchase" onSaved={()=>{}} onSavingChange={()=>{}}/>
    <button type="submit" form="purchase">保存购买记录</button>
  </FormSheet>);
}else{
function App(){const[value,setValue]=useState(''),[items,setItems]=useState([{id:'one',name:'',sets:null,target:'',completedSets:0,completed:false}]);
return <FormSheet title="训练候选填写" onClose={()=>{}}><form><div style={{height:200}}/><div className="field"><span>老师</span>
<SuggestedInput suggestionLabel="老师" value={value} onValueChange={setValue} suggestions={['王老师','王教练','李老师',...Array.from({length:20},(_,i)=>'老师'+i)]}/></div>
<TrainingExercises items={items} onChange={setItems} suggestions={['哑铃划船','哑铃深蹲']}/><div style={{height:400}}/></form></FormSheet>}
createRoot(document.getElementById('root')!).render(<App/>);}`);
const port=await freeLocalPort(),base='http://127.0.0.1:'+port;
const server=await createServer({configFile:false,root:directory,define:{"process.env":"{}"},resolve:{alias:{'@':path.resolve('src'),'next/link':path.join(directory,'link.tsx')}},esbuild:{jsx:'automatic'},server:{host:'127.0.0.1',port,strictPort:true,fs:{allow:[process.cwd()]}}});
let browser;
try{
  await server.listen();browser=await (engine==='webkit'?webkit:chromium).launch({headless:true,...(executablePath?{executablePath}:engine==='chromium'?{channel:'chrome'}:{})});
  for(const mobile of [false,true]){
    const context=await browser.newContext({viewport:mobile?{width:402,height:874}:{width:1280,height:900},isMobile:mobile,hasTouch:mobile});
    const page=await context.newPage(),errors=[];page.on('pageerror',e=>{errors.push(String(e));console.error(e);});page.on('console',m=>{if(m.type()==='error')console.error(m.text());});page.on('requestfailed',r=>console.error(r.url(),r.failure()));;page.setDefaultTimeout(10000);
    await page.goto(base,{waitUntil:'domcontentloaded',timeout:30000});await page.waitForSelector('.form-sheet-layer[data-state="open"]');
    const input=page.getByRole('combobox',{name:'老师',exact:true});
    const choose=async option=>mobile?option.tap():option.click();
    const waitValue=async(locator,value)=>page.waitForFunction(([field,expected])=>field.value===expected,[await locator.elementHandle(),value]);
    const bounds=async()=>{
      await page.waitForTimeout(150);
      const b=await page.locator('.eo-select-dropdown').evaluate(el=>{const r=el.getBoundingClientRect(),v=window.visualViewport,s=document.querySelector('.form-sheet-body').getBoundingClientRect();return {x:r.x,y:r.y,right:r.right,bottom:r.bottom,visible:getComputedStyle(el).visibility,fieldTop:el.parentElement.querySelector('.suggested-input-row').getBoundingClientRect().top,fieldBottom:el.parentElement.querySelector('.suggested-input-row').getBoundingClientRect().bottom,top:Math.max(v.offsetTop,s.top),end:Math.min(v.offsetTop+v.height,s.bottom),left:v.offsetLeft,width:v.width};});
      assert.equal(b.visible,'visible');assert(b.x>=b.left&&b.right<=b.left+b.width+1,JSON.stringify(b));assert(b.y>=b.top&&b.bottom<=b.end+1,JSON.stringify(b));assert(b.bottom<=b.fieldTop||b.y>=b.fieldBottom,JSON.stringify(b));
    };
    await input.fill('王');await bounds();await choose(page.getByRole('option',{name:'王老师',exact:true}));await waitValue(input,'王老师');assert.equal(await input.inputValue(),'王老师');assert.equal(await page.locator('.eo-select-dropdown').count(),0);
    await input.fill('王');await input.dispatchEvent('compositionstart');await choose(page.getByRole('option',{name:'王老师',exact:true}));await waitValue(input,'王老师');assert.equal(await input.inputValue(),'王老师');
    if(mobile){
      await input.fill('王');
      // Keep the real event target so the existing keyboard listeners receive this resize.
      await page.evaluate(()=>{const v=window.visualViewport;for(const [key,value]of Object.entries({width:402,height:350,offsetTop:120,offsetLeft:0}))Object.defineProperty(v,key,{value,configurable:true});v.dispatchEvent(new Event('resize'));});
      await bounds();
      // A partially clipped field still offers visible choices inside the sheet.
      await page.locator('.form-sheet-body').evaluate(el=>{const row=el.querySelector('.suggested-input-row').getBoundingClientRect(),bottom=el.getBoundingClientRect().bottom;el.scrollTop-=bottom-row.bottom+12;});
      await bounds();await choose(page.getByRole('option',{name:'王老师',exact:true}));await waitValue(input,'王老师');assert.equal(await input.inputValue(),'王老师');
    }
    await input.fill('');await bounds();const before=await page.locator('.form-sheet-body').evaluate(el=>el.scrollTop);
    await input.press('ArrowUp');await bounds();assert.equal(await page.locator('.form-sheet-body').evaluate(el=>el.scrollTop),before,'list navigation must not scroll the form');
    await page.screenshot({path:path.join(directory,mobile?'mobile-keyboard.png':'desktop.png')});
    await page.keyboard.press('Enter');assert.notEqual(await input.inputValue(),'');
    // Reuse the real exercise name component, not a teacher-only test control.
    const exercise=page.getByRole('combobox',{name:'动作 1',exact:true});await exercise.fill('哑');await bounds();await choose(page.getByRole('option',{name:'哑铃划船',exact:true}));await waitValue(exercise,'哑铃划船');assert.equal(await exercise.inputValue(),'哑铃划船');
    await page.evaluate(()=>{const v=window.visualViewport;for(const key of ['width','height','offsetTop','offsetLeft'])delete v[key];});
    let releaseHistory;
    const historyGate=new Promise(resolve=>{releaseHistory=resolve;});
    await page.route('**/api/cats/food/42',async route=>{
      await historyGate;
      await route.fulfill({json:{purchases:[{merchant:'天猫超市'},{merchant:'京东'}]}});
    });
    let submitted;
    await page.route('**/api/cats/food/42/purchases',async route=>{
      submitted=route.request().postDataJSON();
      await route.fulfill({json:{id:1}});
    });
    await page.goto(base+'/?purchase');
    await page.waitForSelector('.form-sheet-layer[data-state="open"]');
    const merchant=page.getByRole('textbox',{name:'购买渠道',exact:true});
    await choose(merchant);
    assert.equal(await merchant.inputValue(),'');
    assert.equal(await page.locator('.eo-select-dropdown').count(),0,'loading history should not show an empty popup');
    releaseHistory();
    const merchantField=page.getByRole('combobox',{name:'购买渠道',exact:true});
    const option=page.getByRole('option',{name:'天猫超市',exact:true});
    await option.waitFor();
    await bounds();
    if(mobile){
      const pointer={pointerId:1,pointerType:'touch',button:0,isPrimary:true,bubbles:true};
      // Touch scrolling cancels the gesture; losing focus must not commit the option.
      await option.dispatchEvent('pointerdown',pointer);
      await merchantField.evaluate(el=>el.blur());
      await option.dispatchEvent('pointercancel',pointer);
      await option.waitFor({state:'detached'});
      assert.equal(await merchantField.inputValue(),'');
      await merchantField.tap();
      await option.waitFor();
      // Reproduce the WebKit event ordering: null relatedTarget between down and click.
      await option.evaluate(el=>el.addEventListener('pointerdown',()=>queueMicrotask(()=>document.activeElement.blur()),{once:true}));
    }
    await choose(option);
    await waitValue(merchantField,'天猫超市');
    assert.equal(await merchantField.inputValue(),'天猫超市');
    await page.getByRole('spinbutton',{name:/单包规格/}).fill('400');
    await page.getByRole('spinbutton',{name:/实付总额/}).fill('29.9');
    const saved=page.waitForResponse(response=>response.url().endsWith('/42/purchases'));
    await choose(page.getByRole('button',{name:'保存购买记录'}));
    await saved;
    assert.equal(submitted.merchant,'天猫超市');
    if(mobile){
      for(const theme of ['vintage','spectrum']){
        await page.goto(base+'/?health');
        await page.locator('.form-sheet-layer[data-state="open"]').waitFor();
        await page.evaluate(theme=>{document.documentElement.dataset.designTheme=theme;document.documentElement.dataset.mode='dark';},theme);
        await page.getByRole('button',{name:'Symptom',exact:true}).tap();
        const symptom=page.getByRole('combobox',{name:'Symptom name',exact:true});
        await symptom.waitFor();
        await symptom.tap();
        // Simulate a keyboard-pan offset affecting the top layer but not its anchor.
        await page.addStyleTag({content:'.form-sheet-layer {padding-top:54px!important} .eo-select-dropdown {translate:0 -72px}'});
        await page.evaluate(()=>{
          const v=window.visualViewport;
          for(const [key,value] of Object.entries({width:402,height:390,offsetTop:40,offsetLeft:0})) Object.defineProperty(v,key,{value,configurable:true});
          v.dispatchEvent(new Event('resize'));
        });
        await bounds();
        const geometry=await page.locator('.eo-select-dropdown').evaluate(el=>{
          const r=el.getBoundingClientRect(),layer=document.querySelector('.form-sheet-layer');
          const anchor=el.parentElement.querySelector('.suggested-input-row').getBoundingClientRect();
          return {top:r.top,safe:layer.getBoundingClientRect().top+parseFloat(getComputedStyle(layer).paddingTop),gap:Math.max(anchor.top-r.bottom,r.top-anchor.bottom)};
        });
        assert(geometry.top>=geometry.safe&&geometry.gap>=5&&geometry.gap<=8, JSON.stringify(geometry));
        const symptomOption=page.getByRole('option',{name:'Example A',exact:true});
        // Select by touch, then verify the form's actual save payload.
        await symptomOption.tap();
        await waitValue(symptom,'Example A');
        await page.getByRole('button',{name:'Add record',exact:true}).tap();
        await page.waitForFunction(()=>window.savedHealthRecord?.title==='Example A');
      }
    }
    assert.deepEqual(errors,[]);await context.close();
  }
  console.log(JSON.stringify({result:'PASS mouse/touch, IME commit, exercise name, keyboard viewport/offset, partial clipping, long-list navigation, delayed purchase history, cancelled touch, blur before click, purchase payload, health keyboard anchor and saved symptom in Vintage/Spectrum',artifacts:directory,port}));
}finally{await browser?.close();await server.close();await assert.rejects(fetch(base),'temporary test listener must close');}
