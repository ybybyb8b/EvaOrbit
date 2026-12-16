import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { buildHistorySuggestions } from "./history-suggestions.ts";
import { buildTrainingPresets } from "./training-presets.ts";
import { parseNewTrainingLog, parseTrainingLogPatch, ValidationError } from "./validation.ts";

test("validates a date-only Training Log and trims free suggestion fields", () => {
  const log = parseNewTrainingLog({ occurredAt: "2026-08-31T04:00:00.000Z", trainingType: "strength", bodyParts: ["背", "手臂", "背"], teacher: "  Eva  ", course: "  Pull day  ", durationMinutes: 55, notes: " ok " });
  assert.equal(log.occurredHasExplicitTime, false);
  assert.deepEqual(log.bodyParts, ["背", "手臂"]);
  assert.equal(log.teacher, "Eva");
  assert.equal(log.course, "Pull day");
  assert.throws(() => parseNewTrainingLog({ occurredAt: "2026-08-31T04:00:00.000Z", trainingType: "cardio", bodyParts: [] }), /至少选择一个/);
  assert.throws(() => parseNewTrainingLog({ occurredAt: "2026-08-31T04:00:00.000Z", trainingType: "cardio", bodyParts: ["腰"] }), ValidationError);
  assert.deepEqual(parseTrainingLogPatch({ teacher: "  New teacher  " }), { occurredAt: undefined, occurredHasExplicitTime: undefined, trainingType: undefined, bodyParts: undefined, teacher: "New teacher", course: undefined, durationMinutes: undefined, notes: undefined });
});

test("shared history suggestions rank frequency before recency and keep free casing", () => {
  const records = [
    { value: " Eva ", at: "2026-08-28T00:00:00Z" },
    { value: "Mia", at: "2026-08-30T00:00:00Z" },
    { value: "eva", at: "2026-08-31T00:00:00Z" },
  ];
  assert.deepEqual(buildHistorySuggestions(records, (item) => item.value, (item) => item.at), ["eva", "Mia"]);
});

test("training presets group complete field snapshots and rank common combinations",()=>{
  const base={id:1,occurredAt:"2026-09-01T04:00:00Z",occurredHasExplicitTime:false,trainingType:"strength" as const,bodyParts:["背","核心"] as const,teacher:"Eva",course:"Core",durationMinutes:45,notes:"one-off",createdAt:"",updatedAt:""};
  const presets=buildTrainingPresets([{...base,bodyParts:[...base.bodyParts]},{...base,id:2,occurredAt:"2026-09-02T04:00:00Z",bodyParts:["核心","背"]},{...base,id:3,course:"Legs",bodyParts:["腿"]}],5,new Date("2026-09-10T04:00:00Z"));
  assert.equal(presets[0].useCount,2);
  assert.deepEqual(presets[0].bodyParts,["核心","背"]);
  assert.equal("notes" in presets[0],false);
  assert.equal("occurredAt" in presets[0],false);
});

test("training presets decay out of dynamic history and can re-enter after reuse",()=>{
  const base={id:1,occurredAt:"2026-09-09T04:00:00Z",occurredHasExplicitTime:false,trainingType:"strength" as const,bodyParts:["背"] as Array<"背">,teacher:"Eva",course:"Current",durationMinutes:45,notes:"",createdAt:"",updatedAt:""};
  const stale={...base,id:2,occurredAt:"2026-06-01T04:00:00Z",course:"Stale"};
  const frequent=[1,2,3].map(id=>({...base,id:id+2,occurredAt:`2026-09-0${id}T04:00:00Z`,course:"Frequent"}));
  const now=new Date("2026-09-10T04:00:00Z");
  const presets=buildTrainingPresets([base,stale,...frequent],5,now);
  assert.deepEqual(presets.map(item=>item.course),["Frequent","Current"]);
  assert.equal(presets.some(item=>item.course==="Stale"),false);
  const reused=buildTrainingPresets([{...stale,id:9,occurredAt:"2026-09-10T04:00:00Z"},base,...frequent],5,now);
  assert.equal(reused.some(item=>item.course==="Stale"),true);
});

test("Training migrations define independent owner-scoped storage for Supabase and SQLite", () => {
  const migration = readFileSync(new URL("../../supabase/migrations/202608310002_training_logs.sql", import.meta.url), "utf8");
  const sqlite = readFileSync(new URL("./db.ts", import.meta.url), "utf8");
  assert.match(migration, /create table if not exists public\.training_logs/);
  assert.match(migration, /occurred_has_explicit_time boolean not null default false/);
  assert.match(migration, /body_parts jsonb/);
  assert.match(migration, /enable row level security/);
  assert.match(migration, /to authenticated/);
  assert.match(sqlite, /CREATE TABLE training_logs/);
  assert.match(sqlite, /INSERT INTO migrations\(version\) VALUES\(24\)/);
});

test("Health overview links to daily energy and training while retaining CRUD", () => {
  const page = readFileSync(new URL("../app/health/page.tsx", import.meta.url), "utf8");
  const view = readFileSync(new URL("../app/health/health-view-content.tsx", import.meta.url), "utf8");
  const overview = readFileSync(new URL("../app/health/health-overview.tsx", import.meta.url), "utf8");
  const energy = readFileSync(new URL("../app/health/daily-energy-card.tsx", import.meta.url), "utf8");
  const collection = readFileSync(new URL("../app/api/health/training/route.ts", import.meta.url), "utf8");
  const item = readFileSync(new URL("../app/api/health/training/[id]/route.ts", import.meta.url), "utf8");
  assert.match(page, /getDailyNutritionSummary\(today\)/);
  assert.doesNotMatch(view, /AppleHealthSummary|apple-health-summary|health-current-icon/);
  assert.match(view, /<HealthOverview/);
  assert.match(overview, /href="\/health\?view=training"/);
  assert.match(overview, /href="\/health\?view=energy"/);
  assert.match(view, /view === "training" && <TrainingSection/);
  assert.match(view, /view === "energy" && <DailyEnergyCard/);
  assert.match(energy, /Resting[\s\S]*Active[\s\S]*sourceLabel/);
  assert.match(energy, /maximumFractionDigits:\s*0/);
  assert.match(energy, /formatKcalNumber\(value\)/);
  assert.doesNotMatch(energy, /daily-energy-summary|daily-energy-date-row/);
  assert.match(energy, /editing && <form[\s\S]*<DateTimeInput type="date"/);
  assert.match(collection, /export async function GET/);
  assert.match(collection, /export async function POST/);
  assert.match(item, /export async function PATCH/);
  assert.match(item, /export async function DELETE/);
});
