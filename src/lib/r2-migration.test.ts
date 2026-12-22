import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {test} from "node:test";
import {PGlite} from "@electric-sql/pglite";
test("R2 migration changes only verified current row and preserves date crop metadata",async()=>{
 const db=new PGlite();
 try{
  await db.exec("create schema auth;create role authenticated;create role anon;create function auth.uid() returns uuid language sql as $$select '00000000-0000-4000-8000-000000000001'::uuid$$;create table public.day_memories(id bigint,user_id uuid,payload jsonb);create table public.important_dates(id bigint,user_id uuid,background jsonb,background_image text,background_image_version text);");
  await db.exec(readFileSync(new URL("../../supabase/migrations/202612220002_r2_day_background.sql",import.meta.url),"utf8"));
  await db.exec("create trigger important_date_background before insert or update on important_dates for each row execute function normalize_important_date_background();create trigger important_date_photo_budget before insert or update on important_dates for each row execute function enforce_important_date_photo_budget();");
  const account="00000000-0000-4000-8000-000000000001",crop={kind:"photo",x:51,y:49,shade:.35,zoom:2,largeCrop:{x:45,y:50,zoom:2.3}},old="data:image/jpeg;base64,AAAA",ref="r2-day:"+"a".repeat(64)+".jpg";
  await db.query("insert into important_dates values (1,$1,$2,$3,null)",[account,JSON.stringify(crop),old]);
  assert.equal((await db.query<{ok:boolean}>("select migrate_day_background_r2(1,$1,$2) ok",[old,ref])).rows[0].ok,true);
  assert.equal((await db.query<{ok:boolean}>("select migrate_day_background_r2(1,$1,$2) ok",[old,ref])).rows[0].ok,false);
  assert.deepEqual((await db.query("select background,background_image from important_dates")).rows[0],{background:crop,background_image:ref});
  await db.query("insert into day_memories values (1,$1,$2)",[account,JSON.stringify({note:"keep",photos:[{image:old}]})]);
  assert.equal((await db.query<{ok:boolean}>("select migrate_day_memory_r2(1,$1,$2) ok",[JSON.stringify({note:"wrong"}),JSON.stringify({note:"keep",photos:[{image:ref}]})])).rows[0].ok,false);
  assert.equal((await db.query<{ok:boolean}>("select migrate_day_memory_r2(1,$1,$2) ok",[JSON.stringify({note:"keep",photos:[{image:old}]}),JSON.stringify({note:"keep",photos:[{image:ref}]})])).rows[0].ok,true);
 }finally{await db.close();}
});
