import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import {PGlite} from "@electric-sql/pglite";
import {journalFields,parseJournalDraft} from "../src/lib/journal.ts";

const owner="00000000-0000-4000-8000-000000000001",other="00000000-0000-4000-8000-000000000002";
const mirror="14111111-2222-4333-8444-555555555555";
const date="2026-12-22";
const manual={kind:"mood",label:"开心",associations:"朋友",score:2/3,energy:-1,moodKind:"momentaryEmotion",time:"16:50",labelCodes:["happy"],associationCodes:["friends"],source:"manual"};
const opted={...manual,healthKitMirrorId:mirror};
const imported={...manual,source:"apple_health",healthKitSampleId:"21111111-2222-4333-8444-555555555555"};

test("mirror opt-in requires a manual timed moment or day, never an imported sample",()=>{
 const block=value=>parseJournalDraft({date,blocks:[value]}).blocks[0];
 assert.equal(block(opted).healthKitMirrorId,mirror);
 assert.equal(block(imported).healthKitSampleId,imported.healthKitSampleId);
 assert.equal(block(manual).healthKitMirrorId,undefined);
 assert.throws(()=>block({...imported,healthKitMirrorId:mirror}));
 assert.throws(()=>block({...opted,time:undefined}));
 assert.throws(()=>block({...opted,score:null}));
 assert.throws(()=>parseJournalDraft({date,blocks:[opted,opted]}));
 assert.throws(()=>parseJournalDraft({date,blocks:[imported,imported]}));
 const daily=block({...opted,moodKind:"dailyMood",time:undefined});
 assert.equal(daily.time,undefined);
 assert.equal(daily.healthKitMirrorId,mirror);
});

test("only saved opted-in entries produce owner-bound, resumable State of Mind writes",async()=>{
 const db=new PGlite();
 const migrate=name=>db.exec(readFileSync(new URL("../supabase/migrations/"+name+".sql",import.meta.url),"utf8"));
 const draft=(blocks, day=date, time=null)=>journalFields(parseJournalDraft({date:day,time,title:"Personal journal content",blocks}));
 const insert=async (blocks, day=date, time=null)=>{
  const row=draft(blocks,day,time);
  return (await db.query("insert into daily_journal_entries(date,content,journal_time,journal_end_date,journal_payload) values($1,$2,$3,$4,$5) returning id",[row.date,row.content,row.journal_time,row.journal_end_date,row.journal_payload])).rows[0].id;
 };
 const update=async(id,blocks,day=date,time=null)=>{
  const row=draft(blocks,day,time);
  await db.query("update daily_journal_entries set date=$2, journal_end_date=$3, journal_time=$4, journal_payload=$5 where id=$1",[id,row.date,row.journal_end_date,row.journal_time,row.journal_payload]);
 };
 const claim=async(user=owner)=>(await db.query("select claim_journal_mood_healthkit($1) as c",[user])).rows[0].c;
 const ack=async (item,success=true,user=owner)=>(await db.query("select ack_journal_mood_healthkit($1,$2,$3,$4) as ok",[user,item.id,item.leaseToken,success])).rows[0].ok;
 try{
  await db.exec(`create role authenticated; create role anon; create role service_role bypassrls; create schema auth; grant usage on schema auth to authenticated;
    create table auth.users(id uuid primary key); insert into auth.users values ('${owner}'),('${other}');
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid',true),'')::uuid $$;
    create function public.set_updated_at() returns trigger language plpgsql as $$ begin new.updated_at=now(); return new; end; $$;`);
  await migrate("202610010002_daily_journal_entries");
  await migrate("202612220003_journal_documents");
  await migrate("202612230001_journal_mood_healthkit");
  await db.exec(`select set_config('test.uid','${owner}',false);set role authenticated;`);
  await insert([manual,imported]);
  const id=await insert([opted]);
  await assert.rejects(insert([opted]),/another document/);
  await assert.rejects(claim(),/permission denied/);
  await assert.rejects(db.query("select * from journal_mood_healthkit_queue"),/permission denied/);
  await db.exec("reset role; set role service_role;");
  assert.deepEqual(await claim(other),{items:[],waiting:0});
  const first=(await claim()).items[0];
  assert.equal(first.id,mirror);
  assert.equal(first.revision,1);
  assert.deepEqual(first.desired,{date,time:"16:50",kind:"momentaryEmotion",score:2/3,labels:["happy"],associations:["friends"]});
  assert.deepEqual(await claim(),{items:[],waiting:1});
  assert.equal(await ack(first,true,other),false);
  // Edit while a device holds the prior write: the older success cannot acknowledge the new contents.
  await db.exec("reset role; set role authenticated;");
  await update(id,[{...opted,score:-1/3,labelCodes:["sad"],time:"22:30"}],"2026-12-23");
  await db.exec("reset role; set role service_role;");
  assert.equal(await ack(first),false);
  const second=(await claim()).items[0];
  assert.equal(second.id,mirror);
  assert.equal(second.revision,2);
  assert.equal(second.desired.time,"22:30");
  assert.equal(second.desired.date,"2026-12-23");
  assert.equal(second.desired.score,-1/3);
  // Retry without changing identity/version (write succeeded but acknowledgement could be lost).
  assert.equal(await ack(second,false),false);
  assert.deepEqual(await claim(),{items:[],waiting:1});
  await db.query("update journal_mood_healthkit_queue set available_at=now()-interval '1 second' where mirror_id=$1",[mirror]);
  const same=(await claim()).items[0];
  assert.equal(same.revision,second.revision);
  assert.notEqual(same.leaseToken,second.leaseToken);
  assert.equal(await ack(second),false);
  assert.equal(await ack(same),true);
  // Energy-only edits must not send an Apple Health update.
  await db.exec("reset role; set role authenticated;");
  await update(id,[{...opted,score:-1/3,labelCodes:["sad"],time:"22:30",energy:2}],"2026-12-23");
  await db.exec("reset role; set role service_role;");
  assert.deepEqual(await claim(),{items:[],waiting:0});
  // On delete, retain a tombstone until Apple Health removes only the matching own record.
  await db.exec("reset role; set role authenticated;");
  await db.query("delete from daily_journal_entries where id=$1",[id]);
  await db.exec("reset role; set role service_role;");
  const deleted=(await claim()).items[0];
  assert.deepEqual([deleted.id,deleted.revision,deleted.desired],[mirror,3,null]);
  assert.equal(await ack(deleted),true);
  assert.deepEqual(await claim(),{items:[],waiting:0});
 }finally{await db.close();}
});

test("native mood integration is gated, date-scoped, uses versioned HealthKit writes, and does not ask in the background",()=>{
 const file=path=>readFileSync(new URL("../"+path,import.meta.url),"utf8");
 const settings=file("ios/EvaOrbitHost/Sources/HealthKitClient.swift");
 const mood=file("ios/EvaOrbitHost/Sources/JournalMoodHealthKit.swift");
 const bridge=file("ios/EvaOrbitHost/Sources/NativeBridge.swift");
 const view=file("src/app/journal/journal-view.tsx");
 assert.match(settings,/if #available\(iOS 18.0, \*\)[\s\S]*?read\.insert\(stateOfMind\)\s*share\.insert\(stateOfMind\)/);
 assert.match(mood,/requestAuthorization\(toShare: \[\], read: \[type\]\)/);
 assert.match(mood,/store\.authorizationStatus\(for: HKObjectType\.stateOfMindType\(\)\) == \.sharingAuthorized/);
 assert.match(mood,/HKMetadataKeySyncIdentifier: identifier, HKMetadataKeySyncVersion: revision/);
 assert.match(mood,/deleteObjects\(of: type, predicate: predicate\)/);
 assert.doesNotMatch(mood,/\["energy"\]/);
 assert.match(bridge,/if target == "healthkit.syncJournalMood"[\s\S]*?arguments\.isEmpty[\s\S]*?beginNativeOperation[\s\S]*?requireAIAccount/);
 const save=view.slice(view.indexOf("async function save("),view.indexOf("async function loadMore("));
 assert.match(save,/path="\/api\/journal"[\s\S]*?await request\(path[\s\S]*?if\(!response.ok\)[\s\S]*?throw cause[\s\S]*?showSavedWithMoodSync/);
});
