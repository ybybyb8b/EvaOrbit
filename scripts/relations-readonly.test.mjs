import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {spawnSync} from 'node:child_process';
import test from 'node:test';

test('Relations reads actual people/photos/notes/ledger without writes, paginates complete ledgers and refuses corrupt balances',()=>{
 const dir=mkdtempSync(path.join(tmpdir(),'eo-relations-readonly-'));
 try{
  const result=spawnSync(process.execPath,['--experimental-loader',pathToFileURL(path.resolve('scripts/typescript-test-loader.mjs')).href,'--input-type=module','--eval',String.raw`
   import assert from 'node:assert/strict';
   import {DatabaseSync} from 'node:sqlite';
   import {seedRelations} from './scripts/relations-readonly-fixture.mjs';
   import {getRepository,withRelationsReadOnlyRepository} from './src/lib/repositories/index.ts';
   import {getRelationsReadonlySnapshot} from './src/lib/services/relations-readonly.ts';
   import {readRelationsSnapshot,validateRelationsSnapshot} from './src/lib/relations-readonly.ts';
   const {alice,bob,carol}=await seedRelations();
   const db=new DatabaseSync(process.env.EVAORBIT_SQLITE_PATH);
   for(const {name} of db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").all())for(const op of ['INSERT','UPDATE','DELETE'])db.exec('CREATE TRIGGER "rel_no_'+op+'_'+name+'" BEFORE '+op+' ON "'+name+'" BEGIN SELECT RAISE(ABORT,\'Relations readonly wrote business data\'); END;');
   const snapshot=await getRelationsReadonlySnapshot('a');
   assert.equal(snapshot.people.length,3);const a=snapshot.details.find(d=>d.person.id===alice.id),b=snapshot.details.find(d=>d.person.id===bob.id);
   assert.equal(a.balance.settlementMinor,3000);assert.equal(b.balance.settlementMinor,4000);assert.equal(a.balance.socialMinor,0);
   assert.equal(a.events.length,2);assert(a.events.every(e=>e.occurredHasExplicitTime===false));assert.match(a.person.photoPath,/^data:image\/png;base64,/);assert.match(a.memoryNotes[0].content,/<script>/);
   assert.equal((await readRelationsSnapshot(snapshot,'/api/relations/people').json()).length,2,'archived people stay hidden from the original list');
   assert.equal((await readRelationsSnapshot(snapshot,'/api/relations/people/'+carol.id).json()).person.name,'Carol Archived');
   assert.equal(readRelationsSnapshot(snapshot,'/api/relations/people/99999').status,404);
   for(const method of ['POST','PUT','PATCH','DELETE'])assert.throws(()=>readRelationsSnapshot(snapshot,'/api/relations/people',{method}),/refused a write/);
   assert.throws(()=>readRelationsSnapshot(snapshot,'/api/relations/people?includeArchived=true'),/path refused/);
   assert.throws(()=>validateRelationsSnapshot(snapshot,'b'),/cache preserved/);
   // Native bridges may enumerate object keys differently for separate copies of one shared event.
   const bridgeCopy=JSON.parse(JSON.stringify(snapshot));
   const copies=bridgeCopy.details.flatMap(detail=>detail.events);
   const duplicate=copies.find((event,index)=>copies.findIndex(other=>other.id===event.id)!==index);
   assert(duplicate);
   const reverseKeys=value=>Array.isArray(value)?value.map(reverseKeys):value&&typeof value==='object'?Object.fromEntries(Object.entries(value).reverse().map(([key,item])=>[key,reverseKeys(item)])):value;
   const reordered=reverseKeys(duplicate);
   const owner=bridgeCopy.details.find(detail=>detail.events.includes(duplicate));
   owner.events[owner.events.indexOf(duplicate)]=reordered;
   assert.equal(validateRelationsSnapshot(bridgeCopy,'a'),bridgeCopy);
   reordered.title+=': conflicting copy';
   assert.throws(()=>validateRelationsSnapshot(bridgeCopy,'a'),/cache preserved/);
   for(const change of [v=>v.people.push(v.people[0]),v=>v.details[0].balance.socialMinor++,v=>v.details[0].events[0].occurredHasExplicitTime=null,v=>v.people[0].photoPath='https://example.invalid/private.png',v=>v.details.pop(),v=>v.details[0].memoryNotes[0].personId=999]){const invalid=structuredClone(snapshot);change(invalid);assert.throws(()=>validateRelationsSnapshot(invalid,'a'));}
   await assert.rejects(withRelationsReadOnlyRepository(async()=>(await getRepository()).updateRelationPerson(alice.id,{name:'NO'})),/refused/);
   await assert.rejects(withRelationsReadOnlyRepository(async()=>(await getRepository()).createPersonMemoryNote(alice.id,'NO')),/refused/);
   for(const {name} of db.prepare("SELECT name FROM sqlite_master WHERE type='trigger' AND name LIKE 'rel_no_%'").all())db.exec('DROP TRIGGER "'+name+'"');
   const r=await getRepository();
   for(let i=0;i<498;i++)await r.createRelationEvent({eventType:'interaction',title:'Bounded ledger '+i,note:null,occurredAt:snapshot.capturedAt,occurredHasExplicitTime:true,currency:'CNY',totalAmountMinor:null,isInPerson:false,parties:[{key:'self',partyType:'self',personId:null,shareAmountMinor:null,paidAmountMinor:null},{key:'a',partyType:'person',personId:alice.id,shareAmountMinor:null,paidAmountMinor:null}],items:[],flows:[]});
   for(let i=0;i<1000;i++)await r.createPersonMemoryNote(alice.id,'Paged note '+i);
   const paged=await getRelationsReadonlySnapshot('a'),detail=paged.details.find(d=>d.person.id===alice.id);
   assert.equal(detail.events.length,500);assert.equal(new Set(paged.details.flatMap(d=>d.events.map(e=>e.id))).size,501);
   assert.equal(detail.memoryNotes.length,1001);assert.equal(detail.balance.settlementMinor,3000);
   assert.equal(new Set(detail.events.map(e=>e.id)).size,500);
   const sharp=(await import('sharp')).default,fs=await import('node:fs/promises'),path=await import('node:path'),{randomBytes}=await import('node:crypto');
   const originalPhoto=await sharp(randomBytes(512*512*3),{raw:{width:512,height:512,channels:3}}).png().toBuffer();
   assert(originalPhoto.length>64*1024);
   const photoFile=path.join(process.env.EVAORBIT_RELATION_PHOTO_DIR,alice.id+'.png');await fs.writeFile(photoFile,originalPhoto);
   const small=await getRelationsReadonlySnapshot('a'),image=small.people.find(p=>p.id===alice.id).photoPath;
   assert.match(image,/^data:image\/webp;base64,/);assert(Buffer.from(image.split(',')[1],'base64').length<=64*1024);
   assert.deepEqual(await fs.readFile(photoFile),originalPhoto,'original photos stay untouched');
   const {createRelationEvent}=await import('./src/lib/services/relations.ts');
   const {parseRelationEvent}=await import('./src/lib/relations-validation.ts');
   const prepared=await createRelationEvent(parseRelationEvent({eventType:'gift',giftDirection:'out',giftTracked:true,giftPurchasedOn:'2026-12-15',title:'Ready',occurredAt:'2026-12-15T04:00:00Z',occurredHasExplicitTime:false,parties:[{key:'self',partyType:'self'},{key:'a',partyType:'person',personId:alice.id}],items:[{label:'Book',amountMinor:null}],flows:[]}));
   const compact=await getRelationsReadonlySnapshot('a'), full=await getRelationsReadonlySnapshot('a',{giftProgress:true});
   const compactDetail=compact.details.find(d=>d.person.id===alice.id),fullDetail=full.details.find(d=>d.person.id===alice.id);
   assert(!compactDetail.events.some(e=>e.id===prepared.id));assert(fullDetail.events.some(e=>e.id===prepared.id));
   assert.equal(compactDetail.latestEvent.id,compactDetail.events[0].id);assert.equal(compactDetail.latestEvent.id,fullDetail.latestEvent.id);
   assert.deepEqual((await readRelationsSnapshot(full,'/api/relations/events?pendingGifts=true').json()).map(e=>e.id),[prepared.id]);
   assert.deepEqual(await readRelationsSnapshot(compact,'/api/relations/events?pendingGifts=true').json(),[]);
   await r.createPersonMemoryNote(alice.id,'x'.repeat(8*1024*1024));
   await assert.rejects(getRelationsReadonlySnapshot('a'),/cache limit/);
   db.close();
  `],{encoding:'utf8',env:{...process.env,EVAORBIT_DATA_BACKEND:'sqlite',EVAORBIT_SQLITE_PATH:path.join(dir,'test.db'),EVAORBIT_RELATION_PHOTO_DIR:path.join(dir,'photos'),VERCEL:''}});
  assert.equal(result.status,0,result.stderr||result.stdout);
 }finally{rmSync(dir,{recursive:true,force:true,maxRetries:5,retryDelay:50});}
});
