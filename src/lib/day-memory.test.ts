import {matchesChronicleSource,memorySourcePassages,memorySourceSummary,parseDayMemorySource} from "./day-memory.ts";
import test from "node:test";
import assert from "node:assert/strict";
import {chroniclePassages,memoryDay,memoryPhotoWall,splitMemory,validMemoryDate} from "./day-memory.ts";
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

test("photo wall uses capture date when known and falls back to memory date without changing the timeline",()=>{
  const rows=[
    {id:8,date:"2026-04-15",note:"text-only",album:"",source:null,photos:[]},
    {id:7,date:"2026-04-14",note:"same memory",album:"",source:null,photos:[{image:"example1",taken:"2023-04-09"},{image:"example2",taken:null}]},
    {id:6,date:"2024-04-15",note:"older memory",album:"",source:null,photos:[{image:"example3",taken:"2026-04-15"}]},
  ];
  const result=memoryPhotoWall(rows);
  assert.deepEqual(result.map(e=>[e.memoryId,e.index,e.date]),[[6,0,"2026-04-15"],[7,1,"2026-04-14"],[7,0,"2023-04-09"]]);
  assert.equal(memoryDay("2023-04-15",result[2].date,true),"6 days before");
  assert.equal(rows[1].date,"2026-04-14");
});

test("Chronicle picker offers original paragraphs without headings or selecting the entire entry",()=>{
  const source="### Chronicle · 2026.12.14\r\n\r\n第一段 **重点**。\r\n\r\n第二段。";
  const options=chroniclePassages(source);
  assert.deepEqual(options,["第一段 **重点**。","第二段。"]);
  assert.ok(options.every(value=>source.replaceAll("\r\n","\n").includes(value)));
  assert.deepEqual(chroniclePassages("Only one short sentence."),[]);
  assert.deepEqual(chroniclePassages("First sentence. Second sentence."),["First sentence.","Second sentence."]);
});

test("long unbroken paragraphs still yield exact bounded excerpts with intact emoji",()=>{
  const original="文".repeat(699)+"✨🌿".repeat(500);
  const items=chroniclePassages(original);
  assert.ok(items.length>1);
  assert.equal(items.join(""),original);
  assert.ok(items.every(value=>value.length<=700&&value===value.toWellFormed()));
});

test("multiple Chronicle excerpts keep exact text and show only a short teaser",()=>{
  const raw={id:123,excerpt:"Opening paragraph.",passages:["Opening paragraph.","Closing paragraph."]};
  const parsed=parseDayMemorySource(raw);
  assert.deepEqual(parsed,raw);
  assert.equal(matchesChronicleSource("Opening paragraph.\r\n\r\nSkipped paragraph.\r\n\r\nClosing paragraph.",raw),true);
  assert.equal(matchesChronicleSource("Opening paragraph.\n\nA different ending.",raw),false);
  assert.equal(memorySourceSummary(raw),"Opening paragraph.…");
  assert.equal(parseDayMemorySource({...raw,passages:[raw.excerpt,raw.excerpt]}),undefined);
  assert.equal(parseDayMemorySource({...raw,passages:["Injected text."]}),undefined);
  assert.equal(parseDayMemorySource({...raw,passages:[]}),undefined);
  const old={id:123,excerpt:"Opening paragraph."};
  assert.deepEqual(parseDayMemorySource(old),old);
  assert.deepEqual(memorySourcePassages(old),[old.excerpt]);
  assert.equal(matchesChronicleSource("Opening paragraph.\n\nClosing paragraph.",old),true);
  assert.equal(memorySourceSummary({id:123,excerpt:"🌙".repeat(122)}),"🌙".repeat(120)+"…");
});