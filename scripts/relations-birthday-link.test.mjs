import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {spawnSync} from 'node:child_process';
import test from 'node:test';
import {PGlite} from '@electric-sql/pglite';

test('linked Days birthday uses the same card id and deletion preserves legacy birthday',()=>{
 const directory=mkdtempSync(path.join(tmpdir(),'eo-birthday-link-'));
 try{
  const r=spawnSync(process.execPath,['--experimental-loader',pathToFileURL(path.resolve('scripts/typescript-test-loader.mjs')).href,'--input-type=module','--eval',`
   import assert from 'node:assert/strict';
   import {getRepository} from './src/lib/repositories/index.ts';
   import {parseImportantDate} from './src/lib/important-dates-validation.ts';
   import {createRelationPerson,updateRelationPerson,listBirthdayDayPeople,getRelationPersonDetail} from './src/lib/services/relations.ts';
   import {getRelationsReadonlySnapshot} from './src/lib/services/relations-readonly.ts';
   import {relationBirthdayLabel} from './src/lib/relation-birthday-days.ts';
   import {parseRelationPerson,parseRelationPersonPatch} from './src/lib/relations-validation.ts';
   const repo=await getRepository();
   const birth=await repo.saveImportantDate(null,parseImportantDate({title:'Test birthday',date:'1995-12-24',recurrence:'yearly',dualBirthday:true}));
   const vacation=await repo.saveImportantDate(null,parseImportantDate({title:'Holiday',date:'2026-12-24',recurrence:'none'}));
   const person=await createRelationPerson(parseRelationPerson({name:'Person',birthday:'1995-12-23'}));
   const unrelated=await createRelationPerson(parseRelationPerson({name:'Another attendee'}));
   assert.equal(person.birthdayDayId,undefined);
   await assert.rejects(()=>updateRelationPerson(person.id,parseRelationPersonPatch({birthdayDayId:vacation.id})),/生日卡/);
   assert.throws(()=>parseRelationPersonPatch({birthdayDayId:'1'}),/ID/);
   assert.equal((await updateRelationPerson(person.id,parseRelationPersonPatch({birthdayDayId:birth.id}))).birthdayDayId,birth.id);
   assert.equal((await updateRelationPerson(person.id,parseRelationPersonPatch({nickname:'Birthday friend'}))).birthdayDayId,birth.id);
   assert.deepEqual(await listBirthdayDayPeople(birth.id),[{id:person.id,name:'Person',nickname:'Birthday friend'}]);
   assert.equal((await repo.getRelationPerson(unrelated.id)).birthdayDayId,undefined);
   assert.equal((await repo.listImportantDates()).find(day=>day.id===birth.id).date,'1995-12-24');
   const detail=await getRelationPersonDetail(person.id,true);
   assert.equal(detail.birthdayDate.date,'1995-12-24');
   assert.match(relationBirthdayLabel(detail.birthdayDate,false),/^公历 12 月 24 日 · 农历 /);
   assert.equal(relationBirthdayLabel({...detail.birthdayDate,dualBirthday:false},true),'12/24');
   assert.equal((await getRelationPersonDetail(person.id)).birthdayDate,undefined,'no extra Days fields in MCP detail');
   assert.equal((await getRelationsReadonlySnapshot('a')).details.find(d=>d.person.id===person.id).birthdayDate,undefined);
   const snapshot=await getRelationsReadonlySnapshot('a',{giftProgress:true});
   assert.deepEqual(snapshot.details.find(d=>d.person.id===person.id).birthdayDate,detail.birthdayDate);
   assert.equal(snapshot.details.find(d=>d.person.id===unrelated.id).birthdayDate,undefined);
   await repo.deleteImportantDate(birth.id);
   assert.equal((await repo.getRelationPerson(person.id)).birthdayDayId,undefined);
   assert.equal((await repo.getRelationPerson(person.id)).birthday,'1995-12-23');
   assert.deepEqual(await listBirthdayDayPeople(birth.id),[]);
  `],{encoding:'utf8',env:{...process.env,EVAORBIT_DATA_BACKEND:'sqlite',EVAORBIT_SQLITE_PATH:path.join(directory,'test.db'),VERCEL:''}});
  assert.equal(r.status,0,r.stderr||r.stdout);
 }finally{rmSync(directory,{recursive:true,force:true});}
});

test('Postgres birthday foreign key enforces account and unlinks without removing the person',async()=>{
 const db=new PGlite();
 try{
  await db.exec("create table important_dates (id bigint primary key,user_id uuid not null); create table relation_people (id bigint primary key,user_id uuid not null,birthday date)");
  const migration=readFileSync(new URL('../supabase/migrations/202612170001_relation_birthday_days.sql',import.meta.url),'utf8');
  await db.exec(migration);
  await db.exec(migration);
  const alice='00000000-0000-4000-8000-000000000001',bob='00000000-0000-4000-8000-000000000002';
  await db.query("insert into important_dates values(1,$1),(2,$2)",[alice,bob]);
  await db.query("insert into relation_people values(1,$1,'1995-12-23',1)",[alice]);
  await assert.rejects(()=>db.query("update relation_people set birthday_day_id=2 where id=1"),{code:'23503'});
  await db.exec("delete from important_dates where id=1");
  assert.deepEqual((await db.query("select birthday::text birthday,birthday_day_id from relation_people where id=1")).rows,[{birthday:'1995-12-23',birthday_day_id:null}]);
 }finally{await db.close();}
});
