import test from "node:test";
import assert from "node:assert/strict";
import {memoryDay,splitMemory,validMemoryDate} from "./day-memory.ts";
import {sanitizeExportRow} from "./data-backup.ts";

test("memory ordinal counts civil days through a leap year",()=>{
  assert.equal(memoryDay("2023-04-15","2023-04-15",false),"第 1 天");
  assert.equal(memoryDay("2023-04-15","2026-04-15",true),"Day 1,097");
  assert.equal(memoryDay("2023-04-15","2023-04-12",false),"纪念日前 3 天");
  assert.equal(validMemoryDate("2025-02-29"),false);
  assert.equal(validMemoryDate("2024-02-29"),true);
});
test("split groups retain capture dates and attach an excerpt once",()=>{
  const date="2024-02-29",photos=[date,"2024-03-01",null].map(taken=>({image:"test",taken}));
  const input={date,photos,note:"note",album:"",source:{id:8,excerpt:"quoted"}};
  const groups=splitMemory(input);
  assert.deepEqual(groups.map(g=>g.photos.length),[2,1]);
  assert.deepEqual(groups.map(g=>g.source),[input.source,null]);
  assert.equal(groups[0].photos[1].taken,null);
  assert.deepEqual(sanitizeExportRow("day_memories",{payload:JSON.stringify(input)}),{payload:input});
});
