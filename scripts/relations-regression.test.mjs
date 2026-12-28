import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {spawnSync} from 'node:child_process';
import test from 'node:test';

test('person advances exclude other participants, count linked repayments, and support both directions',()=>run(String.raw`
 const {alice,bob,advance}=await seedRelations();
 const {personOpenAdvances}=await import('./src/lib/relations.ts');
 const {getRelationPersonDetail,createRelationEvent,settleAdvance}=await import('./src/lib/services/relations.ts');
 let detail=await getRelationPersonDetail(alice.id);
 assert.deepEqual(personOpenAdvances(detail.events,alice.id).map(row=>[row.flow.id,row.outstanding]),[[advance.id,3000]]);
 const b=await getRelationPersonDetail(bob.id);assert.deepEqual(personOpenAdvances(b.events,bob.id).map(row=>row.outstanding),[4000]);
 assert.deepEqual(personOpenAdvances(detail.events,99999),[]);
 const when=detail.events[0].occurredAt;
 await settleAdvance(advance.id,{amountMinor:500,occurredAt:when,occurredHasExplicitTime:false,note:null});
 detail=await getRelationPersonDetail(alice.id);assert.equal(personOpenAdvances(detail.events,alice.id)[0].outstanding,2500);
 await settleAdvance(advance.id,{amountMinor:2500,occurredAt:when,occurredHasExplicitTime:false,note:null});
 detail=await getRelationPersonDetail(alice.id);assert.deepEqual(personOpenAdvances(detail.events,alice.id),[]);
 const reverse=await createRelationEvent({eventType:'expense',title:'Alice advanced for me',note:null,occurredAt:when,occurredHasExplicitTime:false,currency:'CNY',totalAmountMinor:5000,isInPerson:true,parties:[{key:'self',partyType:'self',personId:null,shareAmountMinor:2500,paidAmountMinor:0},{key:'a',partyType:'person',personId:alice.id,shareAmountMinor:2500,paidAmountMinor:5000}],items:[],flows:[{fromKey:'a',toKey:'self',flowType:'advance',amountMinor:2500,settlesFlowId:null,note:null}]});
 const thirdParty=await createRelationEvent({eventType:'expense',title:'Bob advanced for Alice',note:null,occurredAt:when,occurredHasExplicitTime:false,currency:'CNY',totalAmountMinor:9000,isInPerson:true,parties:[{key:'self',partyType:'self',personId:null,shareAmountMinor:3000,paidAmountMinor:3000},{key:'a',partyType:'person',personId:alice.id,shareAmountMinor:3000,paidAmountMinor:0},{key:'b',partyType:'person',personId:bob.id,shareAmountMinor:3000,paidAmountMinor:6000}],items:[],flows:[{fromKey:'b',toKey:'a',flowType:'advance',amountMinor:3000,settlesFlowId:null,note:null}]});
 detail=await getRelationPersonDetail(alice.id);assert.deepEqual(personOpenAdvances(detail.events,alice.id).map(row=>[row.flow.id,row.outstanding]),[[reverse.flows[0].id,2500]]);assert(!personOpenAdvances(detail.events,alice.id).some(row=>row.flow.id===thirdParty.flows[0].id));
`));

test('SQLite person PATCH preserves omitted fields/photo/archive and supports explicit clearing and direct callers',()=>run(String.raw`
 const {alice,carol}=await seedRelations();
 const {parseRelationPersonPatch}=await import('./src/lib/relations-validation.ts');
 const {updateRelationPerson,getRelationPersonDetail}=await import('./src/lib/services/relations.ts');
 const before=(await getRelationPersonDetail(alice.id)).person;
 const patch=parseRelationPersonPatch({name:'Alice updated',nickname:'Ali 2',relationLabel:'Colleague',closenessRank:3,relationshipStatus:'active',birthday:'2000-01-02',likes:'Tea',avoid:'Noise',note:'Profile updated'});
 const saved=await updateRelationPerson(alice.id,patch);
 assert.equal(saved.name,'Alice updated');assert.equal(saved.likes,'Tea');assert.equal(saved.photoPath,before.photoPath);assert.equal(saved.archivedAt,before.archivedAt);assert.equal(saved.birthday,'2000-01-02');
 const renamed=await updateRelationPerson(alice.id,parseRelationPersonPatch({name:'Alice renamed'}));
 for(const key of ['nickname','relationLabel','closenessRank','relationshipStatus','birthday','likes','avoid','note','photoPath','archivedAt'])assert.deepEqual(renamed[key],saved[key],key);
 const cleared=await updateRelationPerson(alice.id,parseRelationPersonPatch({nickname:null,birthday:null,likes:null,closenessRank:null}));
 for(const key of ['nickname','birthday','likes','closenessRank'])assert.equal(cleared[key],null,key);assert.equal(cleared.photoPath,before.photoPath);
 const direct=await updateRelationPerson(alice.id,{name:undefined,note:'Direct service patch',archivedAt:undefined});assert.equal(direct.name,'Alice renamed');assert.equal(direct.note,'Direct service patch');
 const archived=(await getRelationPersonDetail(carol.id)).person;
 const editedArchive=await updateRelationPerson(carol.id,parseRelationPersonPatch({note:'Archived profile edited'}));assert.equal(editedArchive.archivedAt,archived.archivedAt);
 const restored=await updateRelationPerson(carol.id,parseRelationPersonPatch({archivedAt:null}));assert.equal(restored.archivedAt,null);assert.equal(restored.name,archived.name);
 const ended=await updateRelationPerson(alice.id,parseRelationPersonPatch({relationshipStatus:'ended'}));assert.equal(ended.relationshipStatus,'ended');assert.equal(ended.photoPath,before.photoPath);
 const unknown=await updateRelationPerson(99999,parseRelationPersonPatch({name:'Missing'}));assert.equal(unknown,null);
`));

test('itemized gifts round-trip optional prices and direction without changing legacy gifts',()=>run(String.raw`
 const {alice,bob}=await seedRelations();
 const {parseRelationEvent}=await import('./src/lib/relations-validation.ts');
 const {createRelationEvent,updateRelationEvent,getRelationPersonDetail}=await import('./src/lib/services/relations.ts');
 const parties=[{key:'self',partyType:'self',personId:null},{key:'other',partyType:'person',personId:alice.id}];
 const base={eventType:'gift',title:'Housewarming',occurredAt:'2026-11-20T04:00:00.000Z',occurredHasExplicitTime:false,parties,items:[],flows:[]};
 const payment={fromKey:'other',toKey:'self',flowType:'gift',amountMinor:12000};
 const old=await createRelationEvent(parseRelationEvent({...base,flows:[payment]}));
 assert.equal(old.giftDirection,undefined);
 const items=[{label:'Book',amountMinor:12000},{label:'Tea',amountMinor:null}];
 const saved=await createRelationEvent(parseRelationEvent({...base,giftDirection:'in',items,flows:[payment]}));
 assert.equal(saved.giftDirection,'in');
 assert.deepEqual(saved.items.map(item=>item.amountMinor),[12000,null]);
 await assert.rejects(updateRelationEvent(saved.id,parseRelationEvent({...base,flows:[payment]})),/礼物明细/);
 const edited=await updateRelationEvent(saved.id,parseRelationEvent({...base,giftDirection:'in',items:[{label:'Tea',amountMinor:null}]}));
 assert.equal(edited.giftDirection,'in');
 assert.equal(edited.items[0].amountMinor,null);
 assert.deepEqual(edited.flows,[]);
 const detail=await getRelationPersonDetail(alice.id);
 assert.equal(detail.events.find(event=>event.id===old.id).flows[0].amountMinor,12000);
 assert.equal(detail.events.find(event=>event.id===saved.id).items[0].label,'Tea');
 assert.throws(()=>parseRelationEvent({...base,giftDirection:'out',items,flows:[payment]}),/不一致/);
 const guests=[...parties,{...parties[1],key:'second',personId:bob.id}];
 const sent={...base,title:'Travel souvenirs',giftDirection:'out',parties:guests,items:[{label:'Magnet',amountMinor:3500}],
   flows:guests.slice(1).map(party=>({fromKey:'self',toKey:party.key,flowType:'gift',amountMinor:3500}))};
 const group=await createRelationEvent(parseRelationEvent(sent));
 assert.deepEqual(group.flows.map(flow=>flow.amountMinor),[3500,3500]);
 assert.equal(group.items.length,1);
 const {derivePersonBalance}=await import('./src/lib/relations.ts');
 for(const person of [alice,bob])assert.equal(derivePersonBalance([group],person.id).socialMinor,3500);
 assert.throws(()=>parseRelationEvent({...sent,flows:[sent.flows[0],sent.flows[0]]}),/不一致/);
`));

test('A meetup keeps independent social items, including unknown values, across edits and deletion',()=>run(String.raw`
 const {alice,bob}=await seedRelations();
 const {parseRelationEvent}=await import('./src/lib/relations-validation.ts');
 const {createRelationEvent,getRelationEvent,updateRelationEvent,deleteRelationEvent,getRelationPersonDetail}=await import('./src/lib/services/relations.ts');
 const {recentCourtesies}=await import('./src/lib/relation-courtesies.ts');
 const {buildRelationTimelineEvents}=await import('./src/lib/timeline.ts');
 const self={key:'self',partyType:'self',personId:null,shareAmountMinor:null,paidAmountMinor:null};
 const base={eventType:'interaction',isInPerson:true,title:'Dinner',occurredAt:'2026-12-22T04:00:00Z',occurredHasExplicitTime:false,
  parties:[self,...[alice,bob].map(p=>({...self,key:'p'+p.id,partyType:'person',personId:p.id}))],items:[],flows:[],totalAmountMinor:null};
 const rows=[{personId:alice.id,direction:'in',category:'meal',label:'Lunch',amountMinor:12000},
   {personId:alice.id,direction:'out',category:'drink',label:'Coffee',amountMinor:2800},
   {personId:bob.id,direction:'out',category:'gift',label:'Book',amountMinor:null}];
 for(const bad of [{personId:999999},{category:'cash'},{direction:'none'},{amountMinor:-1},{label:' '}])
   assert.throws(()=>parseRelationEvent({...base,courtesies:[{...rows[0],...bad}]}));
 const before=(await getRelationPersonDetail(alice.id)).balance;
 const saved=await createRelationEvent(parseRelationEvent({...base,courtesies:rows}));
 const found=await getRelationEvent(saved.id);
 assert.deepEqual(found.courtesies,rows);
 assert.deepEqual((await getRelationPersonDetail(alice.id)).balance,before);
 assert.deepEqual(recentCourtesies([found],alice.id)[0].rows,rows.slice(0,2));
 assert.deepEqual(recentCourtesies([found],bob.id)[0].rows,[rows[2]]);
 const timeline=buildRelationTimelineEvents([found],[alice,bob]);
 assert.equal(timeline.length,1);assert.match(timeline[0].detail,/Lunch.*Coffee.*Book/);
 assert.match(timeline[0].metadata.exchangeEn,/treated me.*I treated.*Gift to/);
 await assert.rejects(updateRelationEvent(saved.id,parseRelationEvent(base)));
 await updateRelationEvent(saved.id,parseRelationEvent({...base,courtesies:[rows[0]]}));
 assert.deepEqual((await getRelationEvent(saved.id)).courtesies,[rows[0]]);
 await deleteRelationEvent(saved.id);assert.equal(await getRelationEvent(saved.id),null);
`));

function run(program){
 const dir=mkdtempSync(path.join(tmpdir(),'eo-relations-regression-'));
 try{
  const result=spawnSync(process.execPath,['--experimental-loader',pathToFileURL(path.resolve('scripts/typescript-test-loader.mjs')).href,'--input-type=module','--eval',`import assert from 'node:assert/strict';import {seedRelations} from './scripts/relations-readonly-fixture.mjs';${program}`],{encoding:'utf8',env:{...process.env,EVAORBIT_DATA_BACKEND:'sqlite',EVAORBIT_SQLITE_PATH:path.join(dir,'test.db'),EVAORBIT_RELATION_PHOTO_DIR:path.join(dir,'photos'),VERCEL:''}});
  assert.equal(result.status,0,result.stderr||result.stdout);
 }finally{rmSync(dir,{recursive:true,force:true,maxRetries:5,retryDelay:50});}
}

test('gift purchase and delivery survive separate group meetup edits atomically',()=>run(String.raw`
 const {alice,bob,carol}=await seedRelations();
 const {parseRelationEvent}=await import('./src/lib/relations-validation.ts');
 const {createRelationEvent,updateRelationEvent,getRelationPersonDetail,listRelationEvents,getRelationEvent,deleteRelationEvent}=await import('./src/lib/services/relations.ts');
 const person=x=>({key:'person'+x.id,partyType:'person',personId:x.id});
 const self={key:'self',partyType:'self',personId:null};
 const dto={title:'Recipe book',occurredAt:'2026-12-15T04:00:00.000Z',occurredHasExplicitTime:false,parties:[self,person(alice)],items:[{label:'Book',amountMinor:null}],flows:[],giftDirection:'out',eventType:'gift',giftTracked:true,giftPurchasedOn:'2026-12-15'};
 const gift=await createRelationEvent(parseRelationEvent(dto));
 const missing=await createRelationEvent(parseRelationEvent({...dto,parties:[self,person(carol)]}));
 assert.equal(gift.giftSentOn,null);
 assert.notEqual((await getRelationPersonDetail(alice.id)).latestEvent?.id,gift.id);
 assert((await listRelationEvents({pendingGifts:true})).some(row=>row.id===gift.id));
 const meet={title:'Birthday lunch',occurredAt:'2026-12-18T00:30:00.000Z',occurredHasExplicitTime:true,eventType:'interaction',isInPerson:true,parties:[self,person(alice),person(bob)],items:[],flows:[],meetingOn:'2026-12-17',sentGiftIds:[gift.id]};
 await assert.rejects(createRelationEvent(parseRelationEvent({...meet,sentGiftIds:[gift.id,missing.id]})));
 assert.equal((await getRelationEvent(gift.id)).giftSentOn,null);
 assert(!(await listRelationEvents()).some(row=>row.title===meet.title));
 const meeting=await createRelationEvent(parseRelationEvent(meet));
 assert.deepEqual(meeting.sentGiftIds,[gift.id]);
 const sent=await getRelationEvent(gift.id);assert.equal(sent.giftPurchasedOn,'2026-12-15');assert.equal(sent.giftSentOn,'2026-12-17');assert.equal(sent.giftMeetingId,meeting.id);
 assert((await listRelationEvents({pendingGifts:true,includeMeetingId:meeting.id})).some(row=>row.id===gift.id));
 assert(!(await listRelationEvents({pendingGifts:true})).some(row=>row.id===gift.id));
 for(const attendee of [alice,bob])assert.equal((await getRelationPersonDetail(attendee.id)).events.filter(row=>row.id===meeting.id).length,1);
 assert(!(await getRelationPersonDetail(bob.id)).events.some(row=>row.id===gift.id));
 await assert.rejects(createRelationEvent(parseRelationEvent(meet)));
 await assert.rejects(updateRelationEvent(meeting.id,parseRelationEvent({...meet,parties:[self,person(bob)]})));
 const {sentGiftIds,meetingOn,...legacy}=meet;
 await updateRelationEvent(meeting.id,parseRelationEvent({...legacy,title:'Edited lunch'}));assert.equal((await getRelationEvent(gift.id)).giftSentOn,'2026-12-17');
 await updateRelationEvent(meeting.id,parseRelationEvent({...meet,occurredAt:'2026-12-18T19:00:00Z',meetingOn:'2026-12-19'}));
 assert.equal((await getRelationEvent(gift.id)).giftSentOn,'2026-12-19');
 await deleteRelationEvent(meeting.id);
 assert.equal((await getRelationEvent(gift.id)).giftMeetingId,null);assert.equal((await getRelationEvent(gift.id)).giftSentOn,'2026-12-19');
 await assert.rejects(createRelationEvent(parseRelationEvent(meet)));
`));
