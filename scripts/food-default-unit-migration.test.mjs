import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import {PGlite} from "@electric-sql/pglite";

test("food default quantity migration is additive, repeatable and leaves past portions untouched",async()=>{
  const db=new PGlite();
  try {
    await db.exec(`create table food_library(id bigint primary key,name text,updated_at timestamptz default '2026-01-01T00:00:00Z');
      create table food_logs(id bigint,food_library_items jsonb);
      insert into food_library(id,name) values(1,'耙耙柑'),(2,'包装食品');
      insert into food_logs values(1,'[{"foodLibraryId":1,"quantity":1,"unit":"serving"}]');`);
    const migration=readFileSync("supabase/migrations/202612240001_food_default_quantity_unit.sql","utf8");
    await db.exec(migration); await db.exec(migration);
    assert.deepEqual((await db.query("select default_quantity_unit from food_library order by id")).rows,[{default_quantity_unit:null},{default_quantity_unit:null}]);
    await db.exec("update food_library set default_quantity_unit='g' where id=1");
    await assert.rejects(()=>db.exec("update food_library set default_quantity_unit='kg' where id=2"));
    assert.equal((await db.query("select food_library_items from food_logs")).rows[0].food_library_items[0].unit,"serving");
    assert.equal((await db.query("select updated_at from food_library where id=2")).rows[0].updated_at.toISOString(),"2026-01-01T00:00:00.000Z");
  } finally { await db.close(); }
});
