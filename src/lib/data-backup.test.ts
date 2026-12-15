import assert from "node:assert/strict";
import test from "node:test";
import {SUPPLEMENTAL_BACKUP_TABLES} from "./backup-policy.ts";
import {
  BACKUP_SCHEMA_VERSION,
  BACKUP_TABLES,
  BACKUP_VERSION,
  EXCLUDED_BACKUP_TABLES,
  emptyBackupResources,
  normalizeBackupRowForSqlite,
  parseBackupDocument,
  sanitizeExportRow,
  toSqliteValue,
} from "./data-backup.ts";

test("backup allowlist excludes credentials and separately includes HealthKit history", () => {
  assert.ok(BACKUP_TABLES.includes("eva_jobs"));
  assert.ok(BACKUP_TABLES.includes("eva_calls"));
  assert.ok(EXCLUDED_BACKUP_TABLES.includes("eva_settings"));
  assert.ok(BACKUP_TABLES.includes("training_suggestion_exclusions"));
  assert.ok(BACKUP_TABLES.includes("software_library"));
  assert.ok(BACKUP_TABLES.includes("food_logs"));
  assert.ok(BACKUP_TABLES.includes("relation_event_flows"));
  assert.ok(!BACKUP_TABLES.some(table => table.startsWith("lucius_")));
  assert.ok(BACKUP_TABLES.includes("memory_entities"));
  assert.ok(BACKUP_TABLES.includes("memory_facts"));
  assert.ok(BACKUP_TABLES.includes("memory_sources"));
  assert.ok(BACKUP_TABLES.includes("memory_fact_candidates"));
  assert.ok(BACKUP_TABLES.includes("cat_food_items"));
  assert.ok(BACKUP_TABLES.includes("cat_food_purchases"));
  assert.ok(BACKUP_TABLES.includes("daily_journal_entries"));
  assert.ok(BACKUP_TABLES.indexOf("reminders") < BACKUP_TABLES.indexOf("cat_food_items"));
  assert.ok(BACKUP_TABLES.indexOf("cat_food_items") < BACKUP_TABLES.indexOf("cat_food_purchases"));
  assert.ok(BACKUP_TABLES.indexOf("reminders") < BACKUP_TABLES.indexOf("tasks"));
  assert.ok(EXCLUDED_BACKUP_TABLES.includes("ai_providers"));
  assert.ok(EXCLUDED_BACKUP_TABLES.includes("push_subscriptions"));
  assert.ok(EXCLUDED_BACKUP_TABLES.includes("native_devices"));
  assert.ok(SUPPLEMENTAL_BACKUP_TABLES.includes("healthkit_daily_energy"));
});

test("Days category colors survive backup and older backups default to an empty category palette",()=>{
  const resources=emptyBackupResources();
  resources.important_date_categories=[{user_id:"owner",name:"Life",color:"#75846F"}];
  assert.deepEqual(sanitizeExportRow("important_date_categories",resources.important_date_categories[0]),{name:"Life",color:"#75846F"});
  const older={...resources};delete (older as Partial<typeof resources>).important_date_categories;
  const document={backup_version:20,exported_at:"2026-11-26T00:00:00Z",schema:{supabase_migration:"old"},source:{backend:"sqlite"},resources:older};
  assert.deepEqual(parseBackupDocument(document).resources.important_date_categories,[]);
  assert.throws(()=>parseBackupDocument({...document,backup_version:BACKUP_VERSION}),/important_date_categories/);
});

test("lunar dates use the same backup shape for SQLite and Postgres and old solar backups remain readable",()=>{
  const lunar={year:2025,month:6,day:1,leap:true},base={id:1,calendar_type:"lunar",lunar_leap_policy:"skip",date:"2025-07-25"};
  assert.deepEqual(sanitizeExportRow("important_dates",{...base,lunar_date:JSON.stringify(lunar)}),sanitizeExportRow("important_dates",{...base,lunar_date:lunar}));
  assert.equal(toSqliteValue(normalizeBackupRowForSqlite("important_dates",{...base,lunar_date:lunar}).lunar_date),JSON.stringify(lunar));
  const resources=emptyBackupResources();resources.important_dates=[{id:2,date:"2026-01-01"}];
  const parsed=parseBackupDocument({backup_version:21,exported_at:"2026-11-27T00:00:00Z",schema:{supabase_migration:"old"},source:{backend:"sqlite"},resources});
  assert.deepEqual(parsed.resources.important_dates,resources.important_dates);
});

test("photo settings, bytes and ordinal counting survive SQLite/Postgres backup conversion",()=>{
  const background={kind:"photo",x:30,y:40,shade:.4,zoom:1.8},base={id:1,date:"2016-05-28",count_mode:"ordinal",display_mode:"elapsed",recurrence:"monthly",background_image:"data:image/png;base64,example",background_image_version:"version"};
  const fromSqlite=sanitizeExportRow("important_dates",{...base,background:JSON.stringify(background)});
  assert.deepEqual(fromSqlite,sanitizeExportRow("important_dates",{...base,background}));
  assert.equal(toSqliteValue(normalizeBackupRowForSqlite("important_dates",fromSqlite).background),JSON.stringify(background));
  const resources=emptyBackupResources();resources.important_dates=[fromSqlite];
  const restored=parseBackupDocument({backup_version:BACKUP_VERSION,exported_at:"2026-11-27T00:00:00Z",schema:{supabase_migration:BACKUP_SCHEMA_VERSION},source:{backend:"sqlite"},resources});
  assert.deepEqual(restored.resources.important_dates,[fromSqlite]);
});

test("paper backups retain audit and usage but never resume an interrupted worker on restore", () => {
  const resources = { ...emptyBackupResources() };
  delete (resources as Partial<typeof resources>).eva_jobs;
  delete (resources as Partial<typeof resources>).eva_calls;
  assert.deepEqual(parseBackupDocument({ backup_version: 16, exported_at: "2026-11-04T04:00:00Z", schema: { supabase_migration: "old" }, source: { backend: "supabase" }, resources }).resources.eva_jobs, []);
  assert.deepEqual(normalizeBackupRowForSqlite("eva_jobs", { id: "paper", user_id: "owner", status: "running", lease: "old", lease_until: "old" }), { id: "paper", status: "held", lease: null, lease_until: null });
  const run=normalizeBackupRowForSqlite("insight_runs",{status:"waiting_retry",lease_until:"old",next_retry_at:"future"});assert.equal(run.status,"failed");assert.equal(run.next_retry_at,null);
  const attempt=normalizeBackupRowForSqlite("insight_run_attempts",{status:"running"});assert.equal(attempt.status,"expired");assert(Number.isFinite(Date.parse(String(attempt.finished_at))));
});

test("version 15 backups remain readable without training exclusions", () => {
  const resources = { ...emptyBackupResources() };
  delete (resources as Partial<typeof resources>).training_suggestion_exclusions;
  assert.deepEqual(parseBackupDocument({ backup_version: 15, exported_at: "2026-11-02T04:00:00Z", schema: { supabase_migration: "old" }, source: { backend: "supabase" }, resources }).resources.training_suggestion_exclusions, []);
});

test("software backups preserve date-only absence and accept previous version 9",()=>{
  const resources=emptyBackupResources();
  resources.software_library=[{id:1,name:"Tool",platforms:["macOS"],acquired_on:null,user_id:"private"}];
  assert.deepEqual(sanitizeExportRow("software_library",resources.software_library[0]),{id:1,name:"Tool",platforms:["macOS"],acquired_on:null});
  assert.equal(toSqliteValue(["macOS"]),'["macOS"]');
  const document={backup_version:9,exported_at:"2026-10-24T12:00:00Z",schema:{supabase_migration:"old"},source:{backend:"supabase"},resources:{...resources}};
  delete (document.resources as Partial<typeof resources>).software_library;
  assert.deepEqual(parseBackupDocument(document).resources.software_library,[]);
  assert.throws(()=>parseBackupDocument({...document,backup_version:BACKUP_VERSION}),/software_library/);
});

test("export sanitation removes account identity and dangling provider references", () => {
  assert.deepEqual(sanitizeExportRow("food_logs", { id: 7, user_id: "private", title: "Lunch" }), { id: 7, title: "Lunch" });
  assert.deepEqual(sanitizeExportRow("chat_messages", { id: 8, user_id: "private", provider_id: 2, model_config_id: 3, content: "hello" }), {
    id: 8,
    provider_id: null,
    model_config_id: null,
    content: "hello",
  });
});

test("backup parser requires a complete current-version document", () => {
  const backup = {
    backup_version: BACKUP_VERSION,
    exported_at: "2026-09-05T08:00:00.000Z",
    schema: { supabase_migration: BACKUP_SCHEMA_VERSION },
    source: { backend: "supabase" },
    resources: emptyBackupResources(),
  };
  assert.deepEqual(parseBackupDocument(backup), backup);
  assert.throws(() => parseBackupDocument({ ...backup, backup_version: BACKUP_VERSION + 1 }), /不支持/);
  const incomplete = { ...backup, resources: { ...backup.resources } };
  delete (incomplete.resources as Partial<typeof incomplete.resources>).projects;
  assert.throws(() => parseBackupDocument(incomplete), /备份不完整/);
});

test("backup version 1 restores missing Memory Graph resources as empty arrays", () => {
  const resources=emptyBackupResources() as Record<string,unknown>;
  delete resources.memory_entities;
  delete resources.memory_facts;
  delete resources.memory_sources;
  const parsed=parseBackupDocument({backup_version:1,exported_at:"2026-09-01T00:00:00Z",schema:{supabase_migration:"legacy"},source:{backend:"supabase"},resources});
  assert.deepEqual(parsed.resources.memory_entities,[]);
  assert.deepEqual(parsed.resources.memory_facts,[]);
  assert.deepEqual(parsed.resources.memory_sources,[]);
});

test("backup version 2 remains restorable before Weight resources existed", () => {
  const resources=emptyBackupResources() as Record<string,unknown>;
  delete resources.weight_records;
  delete resources.weight_settings;
  const parsed=parseBackupDocument({backup_version:2,exported_at:"2026-09-01T00:00:00Z",schema:{supabase_migration:"legacy-v2"},source:{backend:"supabase"},resources});
  assert.deepEqual(parsed.resources.weight_records,[]);
  assert.deepEqual(parsed.resources.weight_settings,[]);
});

test("backup version 5 restores without the v0.2 candidate queue", () => {
  const resources=emptyBackupResources() as Record<string,unknown>;
  delete resources.memory_fact_candidates;
  const parsed=parseBackupDocument({backup_version:5,exported_at:"2026-09-19T00:00:00Z",schema:{supabase_migration:"legacy-v5"},source:{backend:"supabase"},resources});
  assert.deepEqual(parsed.resources.memory_fact_candidates,[]);
});

test("SQLite conversion preserves scalars and serializes structured values", () => {
  assert.equal(toSqliteValue(true), 1);
  assert.equal(toSqliteValue(false), 0);
  assert.equal(toSqliteValue(null), null);
  assert.equal(toSqliteValue(["a", "b"]), '["a","b"]');
  assert.equal(toSqliteValue({ value: 3 }), '{"value":3}');
});

test("training plans are backed up with their cursor, while v8 restores with an empty plan", () => {
  assert.ok(BACKUP_TABLES.includes("training_plans"));
  const resources = emptyBackupResources();
  const row = { user_id: "owner", name: "Plan", days: [{ id: "day-1" }], current_day_id: "day-1", version: 4, updated_at: "2026-10-15T04:00:00Z" };
  resources.training_plans.push(sanitizeExportRow("training_plans", row));
  const backup = { backup_version: BACKUP_VERSION, exported_at: "2026-10-15T04:00:00Z", schema: { supabase_migration: BACKUP_SCHEMA_VERSION }, source: { backend: "supabase" }, resources };
  const plan = parseBackupDocument(backup).resources.training_plans[0];
  assert.equal(plan.current_day_id, "day-1");
  assert.equal(plan.version, 4);
  assert.equal(plan.user_id, undefined);
  assert.equal(toSqliteValue(plan.days), '[{"id":"day-1"}]');
  const oldResources = { ...resources } as Record<string, unknown>;
  delete oldResources.training_plans;
  assert.deepEqual(parseBackupDocument({ ...backup, backup_version: 8, resources: oldResources }).resources.training_plans, []);
  assert.throws(() => parseBackupDocument({ ...backup, resources: oldResources }), /training_plans/);
  assert.equal(normalizeBackupRowForSqlite("training_logs", { plan_completion_key: "request" }).plan_completion_key, "request");
});

test("Postgres time values are compatible with the local minute-only reminder schema", () => {
  assert.equal(sanitizeExportRow("meal_reminder_rules", { remind_at: "10:30:00" }).remind_at, "10:30");
  assert.equal(normalizeBackupRowForSqlite("meal_reminder_rules", { remind_at: "20:15:00.000000" }).remind_at, "20:15");
  assert.equal(normalizeBackupRowForSqlite("meal_reminder_rules", { remind_at: "08:05" }).remind_at, "08:05");
  assert.equal(sanitizeExportRow("weight_settings", { reminder_time: "08:30:00" }).reminder_time, "08:30");
  assert.equal(sanitizeExportRow("tasks", { due_time: "09:45:00" }).due_time, "09:45");
  assert.equal(normalizeBackupRowForSqlite("tasks", { due_time: "21:05:00.000000" }).due_time, "21:05");
});

test("memory audit survives export and SQLite normalization; version 17 remains accepted",()=>{
  const row={id:"candidate",user_id:"owner",review_mode:"user_confirmed",written_by:"declared-user",actor:"original-owner",client:"mcp:client",review_client:"web",request_id:"request"};
  const exported=sanitizeExportRow("memory_fact_candidates",row);
  assert.equal(exported.user_id,undefined);
  assert.equal(exported.actor,"original-owner");
  assert.deepEqual(normalizeBackupRowForSqlite("memory_fact_candidates",exported),exported);
  const resources=emptyBackupResources();resources.memory_fact_candidates=[exported];
  const old=parseBackupDocument({backup_version:17,exported_at:"2026-11-07T04:00:00Z",schema:{supabase_migration:"old"},source:{backend:"supabase"},resources});
  assert.equal(old.resources.memory_fact_candidates[0].review_mode,"user_confirmed");
});

test("shared conversion preserves source rows and keeps export/restore-specific rules", () => {
  for (const [table,field] of [["meal_reminder_rules","remind_at"],["weight_settings","reminder_time"],["subscriptions","reminder_time"],["tasks","due_time"],["task_reminders","absolute_time"]] as const) {
    const source={user_id:"owner",[field]:"09:30:45.123"};
    for(const normalize of [sanitizeExportRow,normalizeBackupRowForSqlite]) {
      assert.deepEqual(normalize(table,source),{[field]:"09:30"});
      assert.equal(source[field],"09:30:45.123");
      assert.equal(source.user_id,"owner");
    }
  }
  const date={lunar_date:'{"month":1}',background:'{"type":"paper"}'};
  assert.deepEqual(sanitizeExportRow("important_dates",date),{lunar_date:{month:1},background:{type:"paper"}});
  assert.deepEqual(normalizeBackupRowForSqlite("important_dates",date),date);
  const job={status:"running",lease:"old",lease_until:"later"};
  assert.deepEqual(sanitizeExportRow("eva_jobs",job),job);
  assert.deepEqual(normalizeBackupRowForSqlite("eva_jobs",job),{status:"held",lease:null,lease_until:null});
  assert.throws(()=>normalizeBackupRowForSqlite("memory_sources",{note:"bad\u0000note"}));
  assert.equal(sanitizeExportRow("memory_sources",{note:"bad\u0000note"}).note,"bad\u0000note");
});

test("dual birthdays keep a canonical boolean across local and cloud backup",()=>{
  const row={id:1,date:"1996-12-26",recurrence:"yearly",dual_birthday:1};
  assert.equal(sanitizeExportRow("important_dates",row).dual_birthday,true);
  assert.equal(normalizeBackupRowForSqlite("important_dates",{...row,dual_birthday:true}).dual_birthday,true);
});