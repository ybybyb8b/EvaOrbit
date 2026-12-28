import assert from "node:assert/strict";
import fs from "node:fs";
import {PGlite} from "@electric-sql/pglite";

import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { test } from "node:test";
import { pathToFileURL } from "node:url";

test("Postgres variant migration preserves existing products and is repeatable",async()=>{
  const db=new PGlite();
  try{
    await db.exec("create table food_library(id int primary key,name text); insert into food_library values (1,'Fixture');");
    const sql=fs.readFileSync(new URL("../supabase/migrations/202612260002_drink_variants.sql",import.meta.url),"utf8");
    await db.exec(sql);
    await db.exec(sql);
    assert.deepEqual((await db.query("select name,drink_variants from food_library")).rows,[{name:"Fixture",drink_variants:null}]);
    await assert.rejects(db.exec("update food_library set drink_variants='{}'"));
    const rows=[{sugarLevel:"半糖",temperature:"less_ice",kcal:210}];
    assert.deepEqual((await db.query("update food_library set drink_variants=$1::jsonb returning drink_variants",[JSON.stringify(rows)])).rows[0].drink_variants,rows);
  }finally{await db.close();}
});
test("MCP drink variants resolve once and preserve historical estimates", () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "evaorbit-food-mcp-"));
  const loader = pathToFileURL(path.join(process.cwd(), "scripts/typescript-test-loader.mjs")).href;
  const program = String.raw`
    import assert from "node:assert/strict";
    import {mcpHandler} from "./scripts/mcp-business-fixture.mjs";
    import {withFixtureRepository as withMcpRequestRepository} from "./scripts/mcp-business-fixture.mjs";
    let requestId=0;
    async function rpc(method,params={}) {
      return withMcpRequestRepository({userId:"local",accessToken:"isolated-test"},async()=>{
        const response=await mcpHandler.fetch(new Request("http://localhost/api/mcp",{method:"POST",headers:{"Content-Type":"application/json",Accept:"application/json, text/event-stream","MCP-Protocol-Version":"2025-03-26"},body:JSON.stringify({jsonrpc:"2.0",id:++requestId,method,params})}));
        assert.equal(response.status,200,await response.clone().text());
        const raw=await response.text();
        const payload=JSON.parse(response.headers.get("content-type")?.includes("text/event-stream")?raw.split("\n").find(line=>line.startsWith("data:"))?.slice(5):raw);
        assert.equal(payload.error,undefined,JSON.stringify(payload));return payload.result;
      });
    }
    async function call(name,args={}){const result=await rpc("tools/call",{name,arguments:args});assert.notEqual(result.isError,true,JSON.stringify(result));return result.structuredContent;}
    try {
      const variant={sugar_level:"半糖",temperature:"less_ice",kcal:210,kcal_min:190,kcal_max:225,confidence:"medium",data_source:"official",serving_ml:500};
      const product={name:"TestTea",brand:"Fixture",category:"drink",drink_variants:[variant],serving_kcal:300};
      const {item:lib}=await call("eo_create",{resource:"food_library",data:product});
      const create=async patch=>(await call("eo_create",{resource:"drink_log",data:{name:"TestTea",library_brand:"Fixture",sugar_level:"半糖",temperature:"less_ice",...patch}})).item;
      const first=await create({});
      const {calculateDailyNutrition}=await import("./src/lib/nutrition.ts");
      const {getDrinkLog}=await import("./src/lib/db.ts");
      const saved=getDrinkLog(first.id);
      const daily=calculateDailyNutrition("2026-12-26",[],[saved],{restingEnergyKcal:null,activeEnergyKcal:null,notes:""});
      assert.deepEqual([daily.estimatedIntakeKcal,daily.intakeMin,daily.intakeMax],[210,190,225]);
      assert.equal(saved.nutritionReference.drinkProduct.variants[0].dataSource,"official");
      const legacy=await create({library_brand:"NoMatch"});
      const switched=(await call("eo_update",{resource:"drink_log",id:legacy.id,data:{food_library_id:lib.id}})).item;
      assert.equal(switched.estimated_kcal,210);
      const detached=(await call("eo_update",{resource:"drink_log",id:legacy.id,data:{food_library_id:null}})).item;
      assert.deepEqual([detached.estimated_kcal,detached.kcal_min,detached.kcal_max],[null,null,null]);
      assert.equal(first.food_library_id,lib.id);
      assert.deepEqual([first.estimated_kcal,first.kcal_min,first.kcal_max,first.confidence],[210,190,225,"medium"]);
      assert.equal((await create({temperature:"no_ice"})).estimated_kcal,null);
      assert.equal((await create({sugar_level:"无糖"})).estimated_kcal,null);
      assert.equal((await create({library_brand:"Other"})).food_library_id,null);
      assert.equal((await create({consumed_volume_ml:250})).estimated_kcal,null);
      assert.equal((await create({consumed_volume_ml:500})).estimated_kcal,210);
      const manual=await create({estimated_kcal:0,drink_kcal_mode:"auto"});
      assert.equal(manual.estimated_kcal,0);
      assert.equal(manual.kcal_min,null);
      const edit=async data=>(await call("eo_update",{resource:"drink_log",id:first.id,data})).item;
      const change=drink_variants=>call("eo_update",{resource:"food_library",id:lib.id,data:{drink_variants}});
      await change([{...variant,kcal:220}]);
      assert.equal((await create({})).estimated_kcal,220);
      assert.equal((await edit({notes:"test"})).estimated_kcal,210);
      assert.equal((await edit({temperature:"no_ice"})).estimated_kcal,null);
      assert.equal((await edit({temperature:"less_ice"})).estimated_kcal,210);
      assert.equal((await edit({estimated_kcal:180})).kcal_min,null);
      await assert.rejects(change([variant,variant]));
      await assert.rejects(change([{...variant,kcal_max:100}]));
      await change([]);
      assert.equal((await create({})).food_library_id,null);
    } finally {await mcpHandler.close();}
  `;
  try {
    const result = spawnSync(process.execPath, ["--conditions=react-server", "--experimental-loader", loader, "--input-type=module", "--eval", program], { cwd: process.cwd(), encoding: "utf8", timeout: 30000, env: { ...process.env, NODE_ENV: "development", EVAORBIT_DATA_BACKEND: "sqlite", EVAORBIT_SQLITE_PATH: path.join(directory, "food.db"), VERCEL: "" } });
    assert.equal(result.status, 0, result.stderr || result.stdout);
  } finally { fs.rmSync(directory, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 }); }
});
