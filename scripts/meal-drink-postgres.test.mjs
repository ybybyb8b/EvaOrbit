import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import {PGlite} from "@electric-sql/pglite";

test("meal and drink save together under RLS; failure leaves no orphan and deleting either keeps the other",async()=>{
 const db=new PGlite(),owner="00000000-0000-4000-8000-000000000001",other="00000000-0000-4000-8000-000000000002";
 const migrate=name=>db.exec(readFileSync(new URL("../supabase/migrations/"+name+".sql",import.meta.url),"utf8"));
 const food={occurred_at:"2026-12-18T00:00:00Z",occurred_has_explicit_time:false,meal_type:"breakfast",title:"Toast",description:"",scene:"home",confidence:"medium",estimated_kcal:150,food_library_items:[],food_kcal_mode:"manual",food_dish_ids:[]};
 const drink={name:"Milk",occurred_at:"2026-01-01",drink_type:"other",estimated_kcal:90,consumed_volume_ml:200,drink_kcal_mode:"auto",sugar_level:"",confidence:"medium",notes:""};
 const pair=async (meal=food,beverage=drink)=>db.query("select create_food_with_drink($1::jsonb,$2::jsonb) as id",[JSON.stringify(meal),JSON.stringify(beverage)]);
 try{
  await db.exec(`create role authenticated; create role anon; create schema auth; grant usage on schema auth to authenticated;
   create table auth.users(id uuid primary key); insert into auth.users values ('${owner}'),('${other}');
   create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid',true),'')::uuid $$;
   create function public.set_updated_at() returns trigger language plpgsql as $$ begin new.updated_at=now(); return new; end; $$;`);
  await migrate("202608250002_core_life_food");
  await db.exec(`alter table food_logs add column occurred_has_explicit_time boolean not null default true,add column rating text,add column food_library_id bigint,add column food_library_items jsonb,add column food_kcal_mode text,add column consumed_weight_g real,add column food_place_id bigint,add column food_dish_id bigint,add column food_dish_ids jsonb;
   alter table drink_logs add column occurred_has_explicit_time boolean not null default true,add column consumed_volume_ml real,add column nutrition_reference jsonb,add column drink_kcal_mode text,add column temperature text,add column rating text,add column drink_menu_id bigint,add column food_place_id bigint;
   grant select,insert,update,delete on food_logs,drink_logs to authenticated;`);
  await migrate("202612180001_meal_drink");
  await db.exec(`select set_config('test.uid','${owner}',false); set role authenticated;`);
  const id=(await pair()).rows[0].id;
  const [{meal_drink_id,combined,shared_time,explicit}]=(await db.query("select f.meal_drink_id,f.estimated_kcal+d.estimated_kcal as combined,f.occurred_at=d.occurred_at as shared_time,d.occurred_has_explicit_time as explicit from food_logs f join drink_logs d on d.id=f.meal_drink_id")).rows;
  assert.deepEqual([combined,shared_time,explicit],[240,true,false]);
  await assert.rejects(pair({...food,title:null}),/not-null/);
  assert.equal((await db.query("select count(*)::int as count from drink_logs")).rows[0].count,1);
  const unlinked=(await db.query("insert into drink_logs(occurred_at,name) values(now(),'Standalone') returning id")).rows[0].id;
  await db.exec(`select set_config('test.uid','${other}',false);`);
  assert.equal((await db.query("select * from food_logs")).rows.length,0);
  await assert.rejects(db.query("insert into food_logs(occurred_at,meal_type,title,meal_drink_id) values(now(),'breakfast','Other',$1)",[unlinked]),/foreign key/);
  await db.exec(`select set_config('test.uid','${owner}',false);`);
  await db.query("delete from drink_logs where id=$1",[meal_drink_id]);
  assert.equal((await db.query("select meal_drink_id from food_logs where id=$1",[id])).rows[0].meal_drink_id,null);
  await db.query("delete from drink_logs where id=$1",[unlinked]);
  const second=(await pair()).rows[0].id;
  await db.query("delete from food_logs where id=$1",[second]);
  assert.equal((await db.query("select count(*)::int as count from drink_logs")).rows[0].count,1);
 }finally{await db.close();}
});
