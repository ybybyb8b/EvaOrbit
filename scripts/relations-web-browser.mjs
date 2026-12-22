import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {spawn,spawnSync} from 'node:child_process';
import {pathToFileURL} from 'node:url';
import {freeLocalPort} from './local-navigation-browser.mjs';
const {chromium}=await import(process.env.EVAORBIT_PLAYWRIGHT_MODULE||'playwright');
const directory=await fs.mkdtemp(path.resolve('tmp/relations-web-')),env={...process.env,EVAORBIT_DATA_BACKEND:'sqlite',EVAORBIT_SQLITE_PATH:path.join(directory,'web.db'),EVAORBIT_RELATION_PHOTO_DIR:path.join(directory,'photos'),EVAORBIT_NEXT_DIST_DIR:path.relative(process.cwd(),path.join(directory,'next')).split(path.sep).join('/'),VERCEL:''};
const polish=process.argv.includes('--polish');
const clearFixtureAvatar=process.argv.includes('--meetup')?`const {getRepository}=await import('./src/lib/repositories/index.ts'); const repository=await getRepository();await repository.updateRelationPerson(1,{photoPath:null});
  ${polish?`for(const [name,relationLabel] of [['Mira Chen','Friend'],['Ren Wu','Family'],['June Park','Colleague']]) await repository.createRelationPerson({name,nickname:null,relationLabel,closenessRank:null,relationshipStatus:'active',birthday:null,likes:null,avoid:null,note:null});`:''}
`:'';
const seeded=spawnSync(process.execPath,['--experimental-loader',pathToFileURL(path.resolve('scripts/typescript-test-loader.mjs')).href,'--input-type=module','--eval',`import {seedRelations} from './scripts/relations-readonly-fixture.mjs';await seedRelations();${clearFixtureAvatar}`],{encoding:'utf8',env});assert.equal(seeded.status,0,seeded.stderr);
const generatedFiles = await Promise.all(['next-env.d.ts','tsconfig.json'].map(async file=>[file,await fs.readFile(file)]));
const port=await freeLocalPort(),server=spawn(process.execPath,['scripts/dev-local.mjs','--port',String(port)],{env,stdio:['ignore','pipe','pipe'],windowsHide:true});const exited=new Promise(resolve=>server.once('exit',resolve));let log='';server.stdout.on('data',c=>log+=c);server.stderr.on('data',c=>log+=c);console.log(JSON.stringify({pid:server.pid,port,isolated:true}));let browser;
try{
 for(let i=0;i<100&&!log.includes('Ready in');i++){if(server.exitCode!==null)throw Error(log);await new Promise(resolve=>setTimeout(resolve,200));}
 browser=await chromium.launch({channel:'chrome',headless:true});const context=await browser.newContext({baseURL:'http://127.0.0.1:'+port,viewport:{width:402,height:874},hasTouch:true,isMobile:true}),page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(String(e)));
 await page.route('**/api/preferences/appearance',r=>r.fulfill({json:{uiLanguage:'en',englishFont:'ibm',colorTheme:'editorial',appearanceMode:'system'}}));
 const save=async()=>{const submit=page.locator('.form-sheet-footer button.primary');assert(await submit.isEnabled());await submit.click();await page.locator('.form-sheet-layer').waitFor({state:'detached'});};
 if(process.argv.includes('--meetup')){
  await page.goto('http://127.0.0.1:'+port+'/relations/1',{waitUntil:'networkidle'});
  const day=await page.request.post('/api/important-dates',{data:{title:'Ali birthday',date:'1995-12-24',recurrence:'yearly',dualBirthday:true}});
  assert.equal(day.status(),201);const dayId=(await day.json()).id;
  assert.equal((await page.request.patch('/api/relations/people/1',{data:{birthdayDayId:dayId}})).status(),200);
  await page.reload({waitUntil:'networkidle'});
  const sheet=page.locator('.form-sheet-layer');
  async function openExchange(){await page.getByRole('button',{name:'Exchange',exact:true}).click();await sheet.locator('form').waitFor();}
  const chooseDate=async (label,shortcut)=>{await sheet.getByRole('button',{name:new RegExp('^'+label+':')}).click();await page.locator('[data-date-panel]').getByRole('button',{name:shortcut,exact:true}).click();await page.locator('[data-date-panel]').waitFor({state:'detached'});};
  await openExchange();
  const exchangeKinds=sheet.getByRole('group',{name:'Exchange type',exact:true});
  assert.deepEqual(await exchangeKinds.getByRole('button').allTextContents(),['Interaction','Gift']);
  assert.deepEqual(await exchangeKinds.getByRole('button').evaluateAll(nodes=>nodes.map(node=>getComputedStyle(node).borderTopWidth)),['0px','0px']);
  await page.locator('nextjs-portal').evaluateAll(nodes=>nodes.forEach(node=>node.style.display='none'));
  await page.screenshot({path:path.join(directory,'relation-types.png'),animations:'disabled'});
  const moreTrigger=exchangeKinds.locator('summary');
  await moreTrigger.click();
  const moreOptions=page.locator('.eo-select-results');
  await moreOptions.getByRole('button',{name:'Favor',exact:true}).waitFor();
  assert.deepEqual(await moreOptions.getByRole('button').allTextContents(),['Expense','Repayment','Favor']);
  await page.screenshot({path:path.join(directory,'relation-types-more.png'),animations:'disabled'});
  for(const name of ['Favor','Expense','Repayment']){
    await moreOptions.getByRole('button',{name,exact:true}).click();
    assert.match(await moreTrigger.getAttribute('aria-label'),new RegExp(name+'$'));
    assert.equal(await moreTrigger.getAttribute('aria-expanded'),'false');
    if(name!=='Repayment') await moreTrigger.click();
  }
  for(const width of [320,402,1024]){
    await page.setViewportSize({width,height:874});
    const widths=await exchangeKinds.locator(':scope > *').evaluateAll(nodes=>nodes.map(node=>node.getBoundingClientRect().width));
    assert.equal(widths.length,3);
    assert.ok(Math.max(...widths)-Math.min(...widths)<1);
  }
  await page.setViewportSize({width:402,height:874});
  await exchangeKinds.getByRole('button',{name:'Interaction',exact:true}).click();
  assert.equal(await moreTrigger.textContent(),'More');
  await sheet.getByRole('button',{name:'Gift',exact:true}).click();
  await sheet.getByLabel('Gift name 1',{exact:true}).fill('Birthday notebook');
  await chooseDate('Purchased','Yesterday');
  assert.equal(await sheet.getByRole('button',{name:'Occasion',exact:true}).count(),0);
  assert(await sheet.getByRole('textbox',{name:/^Title/}).isVisible());
  await sheet.getByRole('button',{name:'Show birthday dates',exact:true}).click();
  await sheet.locator('summary[aria-label="Birthday in Days"]').click();
  await page.getByRole('button',{name:/Ali birthday.*Gregorian/}).nth(1).click();
  await page.locator('nextjs-portal').evaluateAll(nodes=>nodes.forEach(node=>node.style.display='none'));
  await page.screenshot({path:path.join(directory,'relation-gift-form.png'),animations:'disabled'});
  await save();
  await page.getByText('Not sent',{exact:true}).waitFor();
  const [pending]=await (await page.request.get('/api/relations/events?pendingGifts=true')).json();
  assert.equal(pending.title,'Birthday notebook');assert.equal(pending.giftDayId,dayId);assert.ok(pending.giftOccasionOn);assert.ok(pending.giftPurchasedOn);assert.equal(pending.giftSentOn,null);
  if(polish){
   assert.deepEqual(await page.locator('.relation-section h2').allTextContents(),['Pending gifts','Timeline','Notes']);
   assert.equal(await page.getByRole('region',{name:'Pending gifts'}).getByRole('heading',{name:'Birthday notebook',exact:true}).count(),1);
   assert.equal(await page.locator('#person-timeline').getByRole('heading',{name:'Birthday notebook',exact:true}).count(),0);
   assert.equal(await page.locator('header.relation-profile-head').getByRole('link',{name:/Gregorian 12\/24 · Lunar/}).count(),1);
   assert(await page.locator('header.relation-profile-head').getByText('Ali',{exact:true}).isVisible());
   const advances=page.getByRole('button',{name:/Open advances/});await advances.click();
   assert(await page.getByRole('button',{name:'Record repayment',exact:true}).isEnabled());await advances.click();
   const style=async(theme,mode)=>page.evaluate(([theme,mode])=>{Object.assign(document.documentElement.dataset,{designTheme:theme,mode});document.querySelectorAll('nextjs-portal').forEach(node=>node.style.display='none');},[theme,mode]);
   const noOverflow=async()=>assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
   const balanceLayout=async(count)=>{
    assert.equal(await page.locator('.relation-summary > article').count(),count);
    const {header,cards}=await page.evaluate(()=>{
     const rect=node=>{const {left,right,top,width,height}=node.getBoundingClientRect();return {left,right,top,width,height};};
     return {header:rect(document.querySelector('header.relation-profile-head')),cards:[...document.querySelectorAll('.relation-summary > article')].map(rect)};
    });
    const close=(a,b)=>assert.ok(Math.abs(a-b)<=1,`Expected matching edges or dimensions: ${a}, ${b}`);
    close(cards[0].left,header.left);close(cards.at(-1).right,header.right);
    if(count===2){close(cards[0].width,cards[1].width);close(cards[0].top,cards[1].top);close(cards[0].height,cards[1].height);}
    await noOverflow();
   };
   for(const width of [320,402,1024]){await page.setViewportSize({width,height:874});await balanceLayout(2);}
   await page.setViewportSize({width:402,height:874});await style('vintage','light');
   await page.screenshot({path:path.join(directory,'relations-profile-vintage.png'),animations:'disabled'});
   await page.goto('/relations',{waitUntil:'networkidle'});await page.locator('.relation-person-row').first().waitFor();
   assert.equal(await page.getByText('Social balance',{exact:false}).count(),0);
   assert(await page.getByText('To collect ¥30.00',{exact:true}).isVisible());
   const metCard=page.locator('a.relation-person-row[href="/relations/1"]');
   const firstMeetingTag=metCard.locator('[data-relation-meeting]');
   await firstMeetingTag.getByText('Met today',{exact:true}).waitFor();
   assert.equal(await page.locator('.relation-person-row').filter({hasText:'Mira Chen'}).locator('[data-relation-meeting]').count(),0);
   for(const width of [320,402,1024]){
    await page.setViewportSize({width,height:874});
    assert(await firstMeetingTag.evaluate(tag=>{
      const photo=tag.parentElement.getBoundingClientRect(),badge=tag.getBoundingClientRect();
      return badge.top>=photo.top&&badge.right<=photo.right&&badge.height<32&&badge.width<photo.width&&tag.scrollWidth<=tag.clientWidth;
    }));
   }
   await page.setViewportSize({width:402,height:874});
   for(const [theme,mode] of [['vintage','light'],['spectrum','dark']]){
    await style(theme,mode); await noOverflow();
    await page.screenshot({path:path.join(directory,'relations-directory-'+theme+'.png'),animations:'disabled'});
   }
   for(const width of [320,1024]){await page.setViewportSize({width,height:874});await noOverflow();}
   await page.setViewportSize({width:402,height:874});
   const miraUrl=await page.locator('.relation-person-row').filter({hasText:'Mira Chen'}).getAttribute('href');
   await page.goto(miraUrl,{waitUntil:'networkidle'});
   for(const width of [320,402,1024]){await page.setViewportSize({width,height:874});await balanceLayout(1);}
   await page.setViewportSize({width:402,height:874});await style('vintage','light');
   await page.screenshot({path:path.join(directory,'relations-profile-one-balance.png'),animations:'disabled'});
   await page.goto('/relations',{waitUntil:'networkidle'});
   await page.getByRole('button',{name:'Sort and filter people'}).click();
   await page.locator('.form-sheet-layer').getByRole('radio',{name:'Closeness',exact:true}).check();
   assert.equal(await page.locator('.relation-person-closeness').count(),0);
   await page.locator('.form-sheet-layer').getByRole('button',{name:'Close',exact:true}).click();
   await page.locator('.form-sheet-layer').waitFor({state:'detached'});
   const search=page.getByRole('textbox',{name:'Search people'});await search.fill('Ali');
   assert.equal(await page.locator('.relation-person-row').count(),1);
   await page.locator('.relation-person-row').click();await page.locator('.relation-detail-page').waitFor();
   await style('spectrum','dark');
   await page.screenshot({path:path.join(directory,'relations-profile-spectrum.png'),animations:'disabled'});
   await page.setViewportSize({width:320,height:874});await noOverflow();
   await page.setViewportSize({width:402,height:874});
  }
  await openExchange();await sheet.getByRole('button',{name:'Met',exact:true}).click();
  await sheet.getByRole('button',{name:'Change people'}).click();
  const find=sheet.getByRole('searchbox',{name:'Search people'});await find.fill('Bob');
  await sheet.getByRole('checkbox',{name:'Bob Canary'}).click();await find.fill('');
  const bobChoice=sheet.getByRole('checkbox',{name:'Bob Canary'});
  assert.equal(await bobChoice.getAttribute('aria-checked'),'true');
  assert.equal(await sheet.getByText('Bob Canary',{exact:true}).filter({visible:true}).count(),1);
  await bobChoice.click();assert.equal(await bobChoice.getAttribute('aria-checked'),'false');
  await bobChoice.click();assert.equal(await bobChoice.getAttribute('aria-checked'),'true');
  await find.fill('Bob');
  await sheet.getByRole('button',{name:'Hide people picker'}).click();
  await sheet.getByText('Ali, Bob Canary',{exact:true}).waitFor();
  await sheet.getByRole('button',{name:'Change people'}).click();
  assert.equal(await find.inputValue(),'');
  assert.equal(await bobChoice.getAttribute('aria-checked'),'true');
  for(const width of [320,402]){await page.setViewportSize({width,height:874});assert(await sheet.evaluate(node=>node.scrollWidth<=node.clientWidth));}
  await sheet.locator('.form-sheet-body').evaluate(el=>{el.scrollTop=0;});
  const searchRing=()=>find.evaluate(input=>getComputedStyle(input.parentElement).boxShadow);
  assert.equal(await searchRing(),'none');
  await find.focus();
  assert.match(await searchRing(), /0px 0px 0px 1px inset$/);
  await page.screenshot({path:path.join(directory,'relation-people-picker.png'),animations:'disabled'});
  await find.blur();
  assert.equal(await searchRing(),'none');
  await sheet.getByLabel(/^Title/).fill('Dinner together');
  await sheet.getByRole('button',{name:'Hide people picker'}).click();
  await sheet.getByRole('button',{name:'Gifts sent at this meetup'}).click();
  await sheet.getByRole('checkbox',{name:/Birthday notebook.*Ali/}).click();
  await page.screenshot({path:path.join(directory,'relation-meetup-gifts.png'),animations:'disabled'});
  await save();
  const timeline=page.getByRole('heading',{name:'Timeline',exact:true}).locator('xpath=ancestor::section');
  const sentRow=timeline.locator('.relation-timeline > article').filter({hasText:'Birthday notebook'});
  await sentRow.getByText('Gift sent',{exact:true}).waitFor();
  assert.equal(await page.getByRole('heading',{name:'Birthday notebook',exact:true}).count(),1);
  if(polish)assert.deepEqual(await page.locator('.relation-section h2').allTextContents(),['Timeline','Notes']);
  const ali=await (await page.request.get('/api/relations/people/1')).json(), bob=await (await page.request.get('/api/relations/people/2')).json();
  const meetup=ali.events.find(event=>event.title==='Dinner together'), gift=ali.events.find(event=>event.id===pending.id);
  assert.ok(meetup);assert.equal(bob.events.find(event=>event.title==='Dinner together').id,meetup.id);
  assert.equal(bob.events.some(event=>event.id===pending.id),false);
  assert.equal(gift.giftPurchasedOn,pending.giftPurchasedOn);assert.ok(gift.giftSentOn>gift.giftPurchasedOn);assert.equal(gift.giftMeetingId,meetup.id);
  await page.locator('.relation-timeline > article').filter({hasText:'Dinner together'}).getByRole('button',{name:'Edit',exact:true}).click();
  await sheet.getByRole('button',{name:/Gifts sent at this meetup/}).click();
  assert.equal(await sheet.getByRole('checkbox',{name:/Birthday notebook.*Ali/}).getAttribute('aria-checked'),'true');
  await sheet.getByRole('button',{name:'Close',exact:true}).click();
  await sheet.waitFor({state:'detached'});
  assert.equal(await sentRow.locator('.relation-time time').getAttribute('datetime'),gift.giftSentOn);
  const giftParties=[{key:'self',partyType:'self',personId:null,shareAmountMinor:null,paidAmountMinor:null},{key:'friend',partyType:'person',personId:1,shareAmountMinor:null,paidAmountMinor:null}];
  const createGift=async(fields)=>{
    const response=await page.request.post('/api/relations/events',{data:{eventType:'gift',occurredAt:'2026-12-02T04:00:00.000Z',occurredHasExplicitTime:false,note:null,currency:'CNY',isInPerson:false,totalAmountMinor:null,parties:giftParties,items:[],flows:[],...fields}});
    assert.equal(response.status(),201,await response.text());
  };
  const flow=(fromKey,toKey)=>({fromKey,toKey,flowType:'gift',amountMinor:500,settlesFlowId:null,note:null});
  await createGift({title:'Received scarf',giftDirection:'in',items:[{label:'Scarf',amountMinor:null,sortOrder:0}]});
  await createGift({title:'Older received gift',flows:[flow('friend','self')]});
  await createGift({title:'Older sent gift',flows:[flow('self','friend')]});
  await createGift({title:'Older mutual gifts',flows:[flow('self','friend'),flow('friend','self')]});
  const legacyResponse=await page.request.post('/api/relations/events',{data:{
    eventType:'gift',giftDirection:'out',title:'Legacy birthday pen',occurredAt:'2026-12-01T02:45:00.000Z',
    occurredHasExplicitTime:true,note:null,currency:'CNY',isInPerson:false,totalAmountMinor:null,
    parties:[{key:'self',partyType:'self',personId:null,shareAmountMinor:null,paidAmountMinor:null},{key:'recipient',partyType:'person',personId:1,shareAmountMinor:null,paidAmountMinor:null}],
    items:[{label:'Legacy birthday pen',amountMinor:null,sortOrder:0}],flows:[],
  }});
  assert.equal(legacyResponse.status(),201);
  const legacy=await legacyResponse.json();
  const pendingIds=async()=>(await (await page.request.get('/api/relations/events?pendingGifts=true')).json()).map(event=>event.id);
  assert(!(await pendingIds()).includes(legacy.id));
  await page.reload({waitUntil:'networkidle'});
  assert.equal(await timeline.locator('.relation-timeline > article').count(),6);
  await timeline.getByRole('button',{name:'Show older exchanges',exact:true}).click();
  assert.ok(await timeline.locator('.relation-timeline > article').count()>6);
  await timeline.getByRole('button',{name:'Show recent only',exact:true}).click();
  assert.equal(await timeline.locator('.relation-timeline > article').count(),6);
  await timeline.getByRole('button',{name:'Show older exchanges',exact:true}).click();
  for(const [title,label] of [['Birthday notebook','Gift sent'],['Legacy birthday pen','Gift sent'],['Received scarf','Gift received'],['Older received gift','Gift received'],['Older sent gift','Gift sent'],['Older mutual gifts','Gift exchange']]){
    const row=timeline.locator('article').filter({has:page.getByRole('heading',{name:title,exact:true})});
    assert.equal(await row.locator('.relation-time span').textContent(),label);
  }
  for(const width of [320,402,1024]){
    await page.setViewportSize({width,height:874});
    assert(await timeline.locator('.relation-time').evaluateAll(nodes=>nodes.every(node=>node.scrollWidth<=node.clientWidth)));
  }
  await page.setViewportSize({width:402,height:874});
  const oldGift=page.locator('.relation-timeline > article').filter({hasText:'Legacy birthday pen'});
  await oldGift.getByRole('button',{name:'Edit',exact:true}).click();
  await sheet.getByRole('button',{name:'Mark as pending',exact:true}).click();
  await sheet.getByRole('button',{name:'Pending after saving · Undo',exact:true}).click();
  await sheet.getByRole('button',{name:'Mark as pending',exact:true}).click();
  await save();
  assert((await pendingIds()).includes(legacy.id));
  assert.equal(await timeline.getByRole('heading',{name:'Legacy birthday pen',exact:true}).count(),0);
  const upgraded=(await (await page.request.get('/api/relations/people/1')).json()).events.find(event=>event.id===legacy.id);
  assert.equal(upgraded.giftPurchasedOn,null);assert.equal(upgraded.giftSentOn,null);assert.equal(upgraded.occurredAt,legacy.occurredAt);
  await openExchange();await sheet.getByRole('button',{name:'Met',exact:true}).click();
  await sheet.getByRole('button',{name:'Change people'}).click();
  await sheet.getByRole('checkbox',{name:'Bob Canary'}).click();
  await sheet.getByRole('button',{name:'Hide people picker'}).click();
  await sheet.getByRole('button',{name:'Gifts sent at this meetup'}).click();
  await sheet.getByRole('checkbox',{name:/Legacy birthday pen.*Ali/}).waitFor();
  assert.deepEqual(errors,[]);console.log('PASS gift before meetup, linked birthday, responsive group picker, one meeting on both profiles, gift only for recipient, actual date and edit hydration, legacy gift marked pending and visible in group meetup; screenshots '+directory);
 } else if(process.argv.includes('--birthday')){
  await page.goto('http://127.0.0.1:'+port+'/relations/1',{waitUntil:'domcontentloaded'});
  const day=await page.request.post('http://127.0.0.1:'+port+'/api/important-dates',{data:{title:'Canary birthday',date:'1995-12-24',recurrence:'yearly',dualBirthday:true}});
  assert.equal(day.status(),201);const dayId=(await day.json()).id;
  await page.getByRole('button',{name:'Profile',exact:true}).click();await page.locator('.form-sheet-layer[data-state="open"]').waitFor();
  await page.getByRole('button',{name:'Link Days',exact:true}).click();
  await page.locator('summary[aria-label="Days birthday card"]').click();
  await page.getByRole('button',{name:'Canary birthday · Gregorian + lunar',exact:true}).click();
  await page.screenshot({path:path.join(directory,'relation-birthday-link.png'),timeout:7500});
  await save();const personUrl=page.url();await page.getByRole('link',{name:/Gregorian 12\/24 · Lunar/}).click();
  await page.waitForURL('**/days?preview='+dayId);
  await page.getByRole('dialog').getByRole('link',{name:'Ali',exact:true}).click();
  await page.waitForURL(personUrl);assert.deepEqual(errors,[]);
  assert.equal((await page.request.get('http://127.0.0.1:'+port+'/api/relations/people?birthdayDayId='+dayId)).status(),200);
  console.log('PASS birthday card linked from Relations and navigation is bidirectional; screenshot '+path.join(directory,'relation-birthday-link.png'));
 } else {
 await page.goto(`http://127.0.0.1:${port}/relations`);await page.locator('.relations-page').waitFor();await page.getByRole('button',{name:'Add person',exact:true}).click();await page.locator('.form-sheet-layer[data-state="open"]').waitFor();assert(await page.locator('input[type="file"]').isEnabled());await page.getByLabel('Name',{exact:true}).fill('Web person canary');await save();await page.locator('.relation-person-row').filter({hasText:'Web person canary'}).waitFor();
 await page.locator('.relation-person-row').filter({hasText:'Alice Canary'}).click();await page.locator('.relation-detail-page').waitFor();assert.equal(await page.locator('.back-link').count(),1);assert(await page.getByRole('button',{name:'Archive person',exact:true}).isEnabled());
 await page.getByRole('button',{name:'Profile',exact:true}).click();await page.locator('.form-sheet-layer[data-state="open"]').waitFor();await page.locator('.form-sheet-layer textarea').first().fill('Web profile updated');const profile=page.waitForResponse(r=>r.url().includes('/api/relations/people/')&&r.request().method()==='PATCH');await save();assert.equal((await profile).status(),200);await page.getByText('Web profile updated',{exact:true}).waitFor();assert.equal(await page.locator('.relation-open-advances > article').count(),1);
 await page.getByRole('button',{name:'Add note',exact:true}).click();await page.locator('.form-sheet-layer[data-state="open"]').waitFor();await page.locator('.form-sheet-layer textarea').fill('Web memory note canary');await save();await page.getByText('Web memory note canary',{exact:true}).waitFor();
 await page.getByRole('button',{name:/Open advances/}).click();await page.getByRole('button',{name:'Record repayment',exact:true}).first().click();await page.locator('.form-sheet-layer[data-state="open"]').waitFor();await page.locator('.form-sheet-layer input[inputmode="decimal"]').fill('10.00');const repayment=page.waitForResponse(r=>r.url().includes('/settle')&&r.request().method()==='POST');await save();assert.equal((await repayment).status(),201);await page.getByText('Outstanding ¥20.00',{exact:true}).waitFor();
 await page.getByRole('button',{name:'Exchange',exact:true}).click();await page.locator('.form-sheet-layer[data-state="open"]').waitFor();await page.getByRole('button',{name:'Interaction',exact:true}).click();await page.getByLabel(/^Title/).fill('Web exchange canary');await save();await page.locator('.relation-timeline > article').filter({hasText:'Web exchange canary'}).waitFor();

 const row=page.locator('.relation-timeline > article').filter({hasText:'Web exchange canary'});await row.getByRole('button',{name:'Edit',exact:true}).click();await page.locator('.form-sheet-layer[data-state="open"]').waitFor();await page.getByLabel(/^Title/).fill('Web exchange edited');await save();const edited=page.locator('.relation-timeline > article').filter({hasText:'Web exchange edited'});await edited.waitFor();await edited.getByRole('button',{name:'Delete',exact:true}).click();await page.locator('.eo-confirm-modal button[value=confirm]').click();await edited.waitFor({state:'detached'});
 for(const width of [402,1280]){await page.setViewportSize({width,height:874});assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));}
 await page.goto(`http://127.0.0.1:${port}/relations`);await page.locator('.relation-person-row').filter({hasText:'Web person canary'}).click();await page.getByRole('button',{name:'Archive person',exact:true}).click();await page.locator('.eo-confirm-modal button[value=confirm]').click();await page.locator('.relations-page').waitFor();await page.locator('.relation-person-row').filter({hasText:'Web person canary'}).waitFor({state:'detached'});
 assert.deepEqual(errors,[]);console.log('PASS original Web person create/edit, photos retained, current-person advances only, notes, flow-ID partial repayment, exchange create/full PUT/delete, mobile/desktop; isolated SQLite only');
 }
}catch(e){console.log(log.slice(-1500));if(browser)for(const c of browser.contexts())for(const p of c.pages()){console.log((await p.locator('body').innerText()).slice(-2200));console.log(String(e));}throw e;}
finally{
 await browser?.close();
 if(server.pid&&server.exitCode===null){
  if(process.platform==='win32')spawnSync('taskkill',['/PID',String(server.pid),'/T','/F'],{stdio:'ignore',windowsHide:true});
  else server.kill('SIGTERM');
 }
 await exited;
 for(const [file,bytes] of generatedFiles)if(!bytes.equals(await fs.readFile(file)))await fs.writeFile(file,bytes);
}
