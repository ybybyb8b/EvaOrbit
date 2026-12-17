import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import {PGlite} from "@electric-sql/pglite";
import {defaultRelationPhotoCrop,dragRelationPhoto,parseRelationPhotoCrop,relationPhotoStyle} from "../src/lib/relation-photo-crop.ts";

test("portrait panning follows the drag, clamps at the edge and zoom enables movement on both axes",()=>{
  const crop=defaultRelationPhotoCrop, frame={width:150,height:150}, portrait={width:200,height:400};
  assert.deepEqual(dragRelationPhoto(crop,20,30,frame,portrait),{x:50,y:30,zoom:1});
  assert.deepEqual(dragRelationPhoto(crop,20,-300,frame,portrait),{x:50,y:100,zoom:1});
  const zoomed=dragRelationPhoto({...crop,zoom:2},30,30,frame,frame);
  assert.deepEqual(zoomed,{x:30,y:30,zoom:2});
  assert.deepEqual(relationPhotoStyle(zoomed),{objectPosition:"30% 30%",transformOrigin:"30% 30%",transform:"scale(2)"});
  for(const value of [{x:"50",y:50,zoom:1},{x:101,y:50,zoom:1},{x:50,y:50,zoom:Infinity},{x:0,y:0}])assert.equal(parseRelationPhotoCrop(value),null);
});

test("crop migration leaves existing photos unchanged, bounds the values and keeps account isolation",async()=>{
  const db=new PGlite(), owner="00000000-0000-4000-8000-000000000001", outsider="00000000-0000-4000-8000-000000000002";
  async function migrate(file){await db.exec(readFileSync(new URL("../supabase/migrations/"+file+".sql",import.meta.url),"utf8"));}
  try {
    await db.exec(`create role authenticated; create schema auth; grant usage on schema auth to authenticated;
      create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid',true),'')::uuid $$;
      create function public.set_updated_at() returns trigger language plpgsql as $$ begin new.updated_at=now(); return new; end; $$;`);
    await migrate("202608300001_relations");
    await db.exec(`select set_config('test.uid','${owner}',false); set role authenticated; insert into relation_people(name,photo_path) values('Friend','/photo'); reset role;`);
    await migrate("202612170003_relation_photo_crop");
    await db.exec("set role authenticated");
    assert.deepEqual((await db.query("select photo_path,photo_crop from relation_people")).rows,[{photo_path:"/photo",photo_crop:null}]);
    const crop={x:33,y:100,zoom:1.5};
    await db.query("update relation_people set photo_crop=$1::jsonb",[JSON.stringify(crop)]);
    assert.deepEqual((await db.query("select photo_crop from relation_people")).rows,[{photo_crop:crop}]);
    for(const invalid of [{x:-1,y:50,zoom:1},{x:50,zoom:1},{x:50,y:50,zoom:4},{x:"50",y:50,zoom:1},[]])
      await assert.rejects(db.query("update relation_people set photo_crop=$1::jsonb",[JSON.stringify(invalid)]),/relation_people_photo_crop_valid/);
    await db.query("select set_config('test.uid',$1,false)",[outsider]);
    assert.equal((await db.query("update relation_people set photo_crop=null returning id")).rows.length,0);
  } finally {await db.close();}
});
