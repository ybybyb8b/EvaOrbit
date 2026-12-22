import assert from "node:assert/strict";
import os from "node:os";
import path from "node:path";
import {mkdtemp} from "node:fs/promises";
import {register} from "node:module";
import test from "node:test";

register("./typescript-test-loader.mjs",import.meta.url);
process.env.EVAORBIT_DATA_BACKEND="sqlite";
process.env.EVAORBIT_SQLITE_PATH=path.join(await mkdtemp(path.join(os.tmpdir(),"eo-training-history-")),"history.db");
process.env.EVAORBIT_TIME_ZONE="Asia/Shanghai";
process.env.VERCEL="";
const repository=await import("../src/lib/db.ts");
const {getRecentTrainingHistory,getTrainingHistoryDay,getTrainingHistoryDays}=await import("../src/lib/services/training.ts");
const make=(course,occurredAt)=>repository.createTrainingLog({occurredAt,occurredHasExplicitTime:true,trainingType:"strength",bodyParts:["核心"],course,durationMinutes:15,teacher:"",notes:""});

test("marked months paginate, use the journal time zone, and include only days with records",async()=>{
  make("old","2025-01-01T03:00:00Z");
  for(let i=0;i<100;i++)make("a busy day","2025-01-02T16:05:00Z");
  make("another day","2025-01-29T03:00:00Z");
  make("next month in Shanghai","2025-01-31T16:15:00Z");
  assert.deepEqual(await getTrainingHistoryDays("2025-01"),["2025-01-01","2025-01-03","2025-01-29"]);
  assert.deepEqual(await getTrainingHistoryDays("2025-02"),["2025-02-01"]);
  assert.deepEqual(await getTrainingHistoryDay("2025-01-02"),[]);
  assert.equal((await getTrainingHistoryDay("2025-01-03")).length,100);
});
test("latest three ignore today's logs and are not limited to seven days",async()=>{
  const earlier=make("older than seven days","2025-03-03T08:00:00Z");
  const previous=make("previous day","2025-03-15T08:00:00Z");
  const last=make("evening","2025-03-16T10:00:00Z");
  make("today - excluded","2025-03-16T16:02:00Z");
  assert.deepEqual((await getRecentTrainingHistory("2025-03-17")).map(row=>row.id),[last.id,previous.id,earlier.id]);
});
