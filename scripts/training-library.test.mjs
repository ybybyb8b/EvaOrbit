import assert from "node:assert/strict";
import { mkdtempSync, rmSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { register } from "node:module";
import test from "node:test";

const directory = mkdtempSync(path.join(tmpdir(),"eo-training-library-"));
process.env.EVAORBIT_DATA_BACKEND="sqlite";
process.env.EVAORBIT_SQLITE_PATH=path.join(directory,"library.db");
process.env.VERCEL="";
register("./typescript-test-loader.mjs",import.meta.url);
const { parseTrainingLibraryItem,copyTrainingLibraryCourse,searchTrainingLibrary,libraryVideos,appendTrainingVideos } = await import("../src/lib/training-library.ts");
const {applyTrainingCourse}=await import("../src/lib/training-course-application.ts");
const { getRepository } = await import("../src/lib/repositories/index.ts");
const { parseTrainingPlanWrite,trainingDayDraft,trainingTemplate }=await import("../src/lib/training-plan.ts");
const { parseNewTrainingLog }=await import("../src/lib/validation.ts");
const { normalizeBackupRowForSqlite,sanitizeExportRow,toSqliteValue }=await import("../src/lib/data-backup.ts");
const exercise=parseTrainingLibraryItem({kind:"exercise",name:" Plank ",exercise:{sets:3,target:"30s"}});
const course=parseTrainingLibraryItem({kind:"course",name:"Core flow",course:{trainingType:"strength",teacher:"Anna",durationMinutes:12,bodyParts:["核心"],exercises:[{id:"first",name:"Plank",sets:3,target:"30s"}],videos:[{url:"https://example.test/video",title:"Follow along"}]}});
test("custom video cover round-trips through storage and stays out of copied workouts", async () => {
  const coverImage="data:image/png;base64,iVBORw0KGgo=";
  const entry={kind:"course",name:"Video cover canary",course:{...course.course,videoEntry:true,coverImage,videos:[{url:"https://bili2233.cn/fQxReoK"}]}};
  assert.throws(()=>parseTrainingLibraryItem({...entry,course:{...entry.course,coverImage:"https://example.test/unsafe.png"}}));
  assert.throws(()=>parseTrainingLibraryItem({...entry,course:{...entry.course,coverImage:"data:image/png;base64,"+"A".repeat(120000)}}));
  const repo=await getRepository();
  const saved=await repo.saveTrainingLibraryItem(null,parseTrainingLibraryItem(entry));
  try {
    const item=(await repo.listTrainingLibrary()).find(row=>row.id===saved.id);
    const [video]=libraryVideos([item]);
    assert.equal(video.coverImage,coverImage);
    assert.equal(appendTrainingVideos([], [video])[0].coverImage,undefined);
    const cleared=await repo.saveTrainingLibraryItem(saved.id,parseTrainingLibraryItem({...entry,course:{...entry.course,coverImage:undefined}}));
    assert.equal(libraryVideos([cleared])[0].coverImage,undefined);
  } finally {await repo.deleteTrainingLibraryItem(saved.id);}
});

test("validates video-only courses, exercise limits and safe links",()=>{
  const videoOnly=parseTrainingLibraryItem({kind:"course",name:"Stretch",course:{videos:[{url:"https://example.test/stretch"}]}});
  assert.deepEqual(videoOnly.course.bodyParts,[]);
  assert.deepEqual(videoOnly.course.exercises,[]);
  assert.throws(()=>parseTrainingLibraryItem({kind:"course",name:"Unsafe",course:{videos:[{url:"javascript:alert(1)"}]}}));
  assert.throws(()=>parseTrainingLibraryItem({kind:"exercise",name:"Plank",exercise:{sets:51}}));
  assert.throws(()=>parseTrainingLibraryItem({kind:"course",name:"Bad minutes",course:{durationMinutes:1.5}}));
});

test("replacing a course removes its untouched values and preserves explicit edits, progress and Watch values",()=>{
  const base={trainingType:"mixed",teacher:"",durationMinutes:null,notes:"",bodyParts:[],exercises:[],videos:[]};
  const a=applyTrainingCourse(base,course.course);
  const next=parseTrainingLibraryItem({kind:"course",name:"Second",course:{trainingType:"cardio",teacher:"Bea",durationMinutes:24,bodyParts:["腿"],exercises:[{id:"second",name:"Step",sets:2,target:"30s"}],videos:[{url:"https://example.test/step"}]}});
  const changed=applyTrainingCourse(a.next,next.course,a.applied);
  assert.equal(changed.next.teacher,"Bea");
  assert.equal(changed.next.durationMinutes,24);
  assert.deepEqual(changed.next.bodyParts,["腿"]);
  assert.deepEqual(changed.next.exercises.map(row=>row.name),["Step"]);
  assert.equal(changed.next.videos[0].url,"https://example.test/step");
  const edited={...a.next,teacher:"My coach",durationMinutes:17,exercises:[{...a.next.exercises[0],completedSets:1}],videos:[{...a.next.videos[0],completed:true}]};
  const kept=applyTrainingCourse(edited,next.course,a.applied,true,true);
  assert.equal(kept.next.teacher,"My coach");
  assert.equal(kept.next.durationMinutes,17);
  assert.equal(kept.next.trainingType,edited.trainingType);
  assert.equal(kept.next.exercises[0].completedSets,1);
  assert.equal(kept.next.videos[0].completed,true);
  const optional=parseTrainingLibraryItem({kind:"course",name:"Optional",course:{trainingType:null}});
  assert.equal(optional.course.trainingType,null);
  assert.equal(applyTrainingCourse(changed.next,optional.course,changed.applied).next.teacher,"");
  assert.equal(applyTrainingCourse({...base,exercises:Array.from({length:30},(_,i)=>({id:String(i),name:"Manual "+i,sets:null,target:"",completed:false,completedSets:0}))},next.course),null);
});

test("independent videos keep one teacher, group explicitly and preserve snapshots",async()=>{
  const repository=await getRepository();
  const entry=(url,teacher,regularTeacher,caption="Same display title")=>parseTrainingLibraryItem({kind:"course",name:caption,course:{videoEntry:true,teacher,regularTeacher,videos:[{url}]}});
  const first=entry("https://www.bilibili.com/video/BV1xx411c7mD?spm=1","Coach A",true);
  const second=entry("https://example.test/discovery","Guest",false);
  const a=await repository.saveTrainingLibraryItem(null,first);
  const b=await repository.saveTrainingLibraryItem(null,second);
  await assert.rejects(repository.saveTrainingLibraryItem(null,entry("https://www.bilibili.com/video/BV1xx411c7mD","Other",true,"Different title")));
  const grouped=libraryVideos(await repository.listTrainingLibrary());
  assert.equal(grouped.find(row=>row.entryId===a.id).group,"coach a");
  assert.equal(grouped.find(row=>row.entryId===b.id).group,"");
  const additions=appendTrainingVideos([{url:"https://www.bilibili.com/video/BV1xx411c7mD"}],grouped);
  assert.deepEqual(additions,[{url:"https://example.test/discovery",title:"Same display title",teacher:"Guest"}]);
  const plan=trainingTemplate();
  plan.days[0]={...plan.days[0],videoUrls:["https://example.test/discovery"],videoTeachers:{"https://example.test/discovery":"Guest"}};
  const parsed=parseTrainingPlanWrite({...plan,expectedVersion:0});
  assert.equal(trainingDayDraft(parsed).sessionDetails.videos[0].teacher,"Guest");
  const log=parseNewTrainingLog({occurredAt:"2026-12-09T06:00:00Z",bodyParts:["核心"],sessionDetails:{plan:null,exercises:[],videos:additions}});
  assert.equal(log.sessionDetails.videos[0].teacher,"Guest");
  const teacher=await repository.saveTrainingLibraryItem(null,parseTrainingLibraryItem({kind:"course",name:"Coach A",course:{teacherEntry:true,regularTeacher:false}}));
  const updated=await repository.listTrainingLibrary();
  assert.deepEqual(teacher.course.videos,[]);
  assert(!searchTrainingLibrary(updated,"course","Coach A").some(row=>row.id===teacher.id));
  assert.equal(libraryVideos(updated).find(row=>row.entryId===a.id).group,"","Teacher group supersedes old per-video flags");
  await repository.deleteTrainingLibraryItem(teacher.id);
  await repository.deleteTrainingLibraryItem(a.id);await repository.deleteTrainingLibraryItem(b.id);
  assert.throws(()=>parseTrainingLibraryItem({kind:"exercise",name:"Bad photo",exercise:{image:"data:image/svg+xml;base64,AAAA"}}));
});

test("SQLite create, search, edit and delete leave copied sessions and plans intact",async()=>{
  const repository=await getRepository();
  const savedExercise=await repository.saveTrainingLibraryItem(null,exercise);
  await assert.rejects(repository.saveTrainingLibraryItem(null,{...exercise,name:"ＰＬＡＮＫ"}));
  const savedCourse=await repository.saveTrainingLibraryItem(null,course);
  assert.deepEqual(searchTrainingLibrary(await repository.listTrainingLibrary(),"course","ANNA"),[savedCourse]);
  assert.deepEqual(searchTrainingLibrary(await repository.listTrainingLibrary(),"course","plank"),[savedCourse]);
  assert.deepEqual(searchTrainingLibrary(await repository.listTrainingLibrary(),"exercise"," PlAnK "),[savedExercise]);
  const copy=copyTrainingLibraryCourse(savedCourse.course);
  assert.notEqual(copy.exercises[0].id,savedCourse.course.exercises[0].id);
  copy.exercises[0].sets=2; copy.videos[0].title="My edition";
  const day=trainingTemplate();
  day.days[0]={...day.days[0],courseName:savedCourse.name,courseTeacher:copy.teacher,exercises:copy.exercises,videoUrls:copy.videos.map(video=>video.url)};
  const plan=await repository.saveTrainingPlan(parseTrainingPlanWrite({...day,expectedVersion:0}));
  assert.equal(trainingDayDraft(plan).course,savedCourse.name);
  assert.equal(trainingDayDraft(plan).teacher,copy.teacher);
  const log=await repository.createTrainingLog(parseNewTrainingLog({occurredAt:"2026-12-09T06:00:00Z",bodyParts:copy.bodyParts,trainingType:copy.trainingType,course:savedCourse.name,durationMinutes:copy.durationMinutes,sessionDetails:{plan:null,exercises:copy.exercises,videos:copy.videos}}));
  assert.deepEqual(await repository.getTrainingPlan(),plan);
  await repository.saveTrainingLibraryItem(savedCourse.id,{...course,name:"Updated flow"});
  assert.equal((await repository.listTrainingLibrary()).find(item=>item.id===savedCourse.id).name,"Updated flow");
  assert.equal(await repository.deleteTrainingLibraryItem(savedCourse.id),true);
  assert.equal(await repository.deleteTrainingLibraryItem(savedCourse.id),false);
  assert.deepEqual(await repository.getTrainingPlan(),plan);
  const logAgain=await repository.getTrainingLog(log.id);
  assert.equal(logAgain.course,"Core flow");
  assert.equal(logAgain.sessionDetails.exercises[0].sets,2);
  assert.equal(logAgain.sessionDetails.videos[0].title,"My edition");
  assert.equal(savedCourse.course.exercises[0].sets,3);
  assert.equal(savedCourse.course.videos[0].title,"Follow along");
  const encoded=normalizeBackupRowForSqlite("training_library",{id:savedCourse.id,kind:"course",name_key:"core flow",payload:course});
  encoded.payload=toSqliteValue(encoded.payload);
  assert.equal(typeof encoded.payload,"string");
  assert.deepEqual(sanitizeExportRow("training_library",encoded).payload,JSON.parse(JSON.stringify(course)));
});

test("Postgres grants no anonymous access and scopes CRUD to the template owner",async()=>{
  const {PGlite}=await import("@electric-sql/pglite");
  const db=new PGlite();
  try {
    await db.exec("create role anon; create role authenticated; create schema auth; create table auth.users(id uuid primary key); create function auth.uid() returns uuid language sql as $$select current_setting('request.jwt.claim.sub',true)::uuid$$; grant usage on schema auth to authenticated; grant execute on function auth.uid() to authenticated;");
    await db.exec(readFileSync("supabase/migrations/202612090001_training_library.sql","utf8"));
    const owner=crypto.randomUUID(),other=crypto.randomUUID();
    await db.query("insert into auth.users values($1),($2)",[owner,other]);
    const as=async(id)=>{await db.exec("reset role");await db.query("select set_config('request.jwt.claim.sub',$1,false)",[id]);await db.exec("set role authenticated")};
    await as(owner);
    const insert="insert into training_library(kind,name_key,payload) values($1,$2,$3) returning id";
    const params=["exercise","plank",JSON.stringify(exercise)];
    const {id}=(await db.query(insert,params)).rows[0];
    await assert.rejects(db.query(insert,params),/duplicate key/);
    await as(other);
    assert.deepEqual((await db.query("select id from training_library")).rows,[]);
    assert.deepEqual((await db.query("delete from training_library where id=$1 returning id",[id])).rows,[]);
    await assert.rejects(db.query("insert into training_library(user_id,kind,name_key,payload) values($1,$2,$3,$4)",[owner,...params]),/row-level security/);
    await db.query(insert,params);
    await as(owner);
    assert.deepEqual((await db.query("select id from training_library")).rows,[{id}]);
    await db.exec("reset role; set role anon");
    await assert.rejects(db.query("select id from training_library"),/permission denied/);
  } finally {await db.close();}
});

test("linked plan fields update on both backends, and deletion keeps the latest snapshot",async()=>{
  const {PGlite}=await import("@electric-sql/pglite");
  const db=new PGlite();
  const owner=crypto.randomUUID();
  const image="data:image/png;base64,AAAA";
  const link="https://example.test/linked-plan-video";
  const video=parseTrainingLibraryItem({kind:"course",name:"Plan clip",course:{videoEntry:true,videos:[{url:link}]}});
  try {
    await db.exec("create role anon; create role authenticated; create schema auth; create table auth.users(id uuid primary key); create function auth.uid() returns uuid language sql as $$select current_setting('request.jwt.claim.sub',true)::uuid$$; grant usage on schema auth to authenticated; create table public.training_logs(id bigint primary key,user_id uuid);");
    for (const file of ["202610150001_training_plans.sql","202612090001_training_library.sql","202612100002_training_plan_library_links.sql"]) await db.exec(readFileSync("supabase/migrations/"+file,"utf8"));
    await db.query("insert into auth.users values($1)",[owner]);
    await db.query("select set_config('request.jwt.claim.sub',$1,false)",[owner]);
    await db.exec("set role authenticated");
    const sqlRepo={
      async saveTrainingLibraryItem(id,item){
        const params=[item.kind,item.name,JSON.stringify(item)];
        return (await db.query(id===null?"insert into training_library(kind,name_key,payload) values($1,$2,$3) returning id":"update training_library set kind=$1,name_key=$2,payload=$3 where id=$4 returning id",id===null?params:[...params,id])).rows[0];
      },
      async saveTrainingPlan(plan){ await db.query("select save_training_plan($1,$2,$3,$4)",[plan.expectedVersion,plan.name,JSON.stringify(plan.days),plan.currentDayId]);return this.getTrainingPlan(); },
      async getTrainingPlan(){return (await db.query('select name,days,version,current_day_id as "currentDayId" from training_plans')).rows[0];},
      async deleteTrainingLibraryItem(id){await db.query("delete from training_library where id=$1",[id]);},
    };
    for (const repository of [await getRepository(),sqlRepo]) {
      const nextExercise=await repository.saveTrainingLibraryItem(null,{...exercise,name:"Linked plank"});
      const nextVideo=await repository.saveTrainingLibraryItem(null,video);
      const draft=trainingTemplate();
      Object.assign(draft.days[0],{
        exercises:[{id:"plan-test-action",libraryId:Number(nextExercise.id),name:"Linked plank",sets:4,target:"35 s",phase:"warmup"}],
        videoUrls:[link],videoTitles:{[link]:"Plan clip"},videoLibraryIds:{[link]:Number(nextVideo.id)},
      });
      const plan=await repository.saveTrainingPlan(parseTrainingPlanWrite({...draft,expectedVersion:Number((await repository.getTrainingPlan())?.version??0)}));
      const oldSession=trainingDayDraft(plan).sessionDetails;
      await repository.saveTrainingLibraryItem(nextExercise.id,{...exercise,name:"Renamed plank",exercise:{...exercise.exercise,sets:10,image}});
      await repository.saveTrainingLibraryItem(nextVideo.id,{...video,name:"New title"});
      const synced=await repository.getTrainingPlan();
      assert.deepEqual(synced.days[0].exercises[0],{id:"plan-test-action",libraryId:Number(nextExercise.id),name:"Renamed plank",sets:4,target:"35 s",phase:"warmup",image});
      assert.equal(synced.days[0].videoTitles[link],"New title");
      assert.equal(synced.currentDayId,plan.currentDayId);
      assert.equal(Number(synced.version),Number(plan.version)+2);
      assert.equal(trainingDayDraft(synced).sessionDetails.exercises[0].libraryId,undefined);
      assert.equal(oldSession.exercises[0].name,"Linked plank");
      await repository.deleteTrainingLibraryItem(nextExercise.id);
      await repository.deleteTrainingLibraryItem(nextVideo.id);
      assert.deepEqual(await repository.getTrainingPlan(),synced);
    }
  } finally {await db.close();}
});

test.after(()=>{try{rmSync(directory,{recursive:true,force:true});}catch{/* Windows can keep the SQLite handle open until process exit. */}});
