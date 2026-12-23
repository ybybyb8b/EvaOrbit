import { migrateFoodDrinkRecord } from "./food-drink-record-migration.ts";
import { assertMemorySourceNoNul } from "./memory-graph-validation.ts";
import { SUPPLEMENTAL_BACKUP_TABLES } from "./backup-policy.ts";
export const BACKUP_VERSION = 29 as const;
export const BACKUP_SCHEMA_VERSION = "202612230001_journal_mood_healthkit";

/**
 * Dependency-safe import order. This is deliberately an allowlist: adding a new
 * business table requires an explicit review before it can enter an export.
 */
export const BACKUP_TABLES = [
  "ui_preferences",
  "memories",
  "memory_entities",
  "memory_facts",
  "memory_sources",
  "memory_fact_candidates",
  "chat_sessions",
  "chat_messages",
  "inbox_items",
  "eva_jobs",
  "eva_calls",
  "food_places",
  "food_library",
  "food_dishes",
  "food_logs",
  "drink_logs",
  "drink_limits",
  "daily_nutrition_summaries",
  "trackers",
  "tracker_fields",
  "tracker_entries",
  "tracker_goals",
  "tracker_reminders",
  "pets",
  "cat_events",
  "cat_symptoms",
  "vet_visits",
  "cat_medications",
  "cat_measurements",
  "reminders",
  "cat_food_items",
  "cat_food_purchases",
  "tasks",
  "task_reminders",
  "subscriptions",
  "subscription_payments",
  "subscription_price_changes",
  "software_library",
  "important_dates",
  "day_memories",
  "important_date_categories",
  "cat_routines",
  "reminder_occurrences",
  "health_records",
  "training_logs",
  "training_plans",
  "training_suggestion_exclusions",
  "training_library",
  "weight_records",
  "weight_settings",
  "menstrual_periods",
  "menstrual_flow_records",
  "medication_presets",
  "medication_dose_events",
  "media_series",
  "media_items",
  "media_viewings",
  "chronicle_entries",
  "daily_journal_entries",
  "memos",
  "projects",
  "project_items",
  "relation_people",
  "relation_events",
  "relation_event_parties",
  "relation_event_items",
  "relation_event_flows",
  "person_memory_notes",
  "notification_deliveries",
  "meal_reminder_rules",
  "insight_reports",
  "insight_report_versions",
  "insight_runs",
  "insight_run_attempts",
] as const;

export type BackupTable = (typeof BACKUP_TABLES)[number];
export type BackupRow = Record<string, unknown>;
export type BackupResources = Record<BackupTable, BackupRow[]>;

export const EXCLUDED_BACKUP_TABLES = [
  "bark_notification_settings",
  "ai_settings",
  "eva_settings",
  "ai_providers",
  "ai_model_configs",
  "push_subscriptions",
  "native_devices",
  "migration_import_ledger",
] as const;

export interface EvaOrbitBackup {
  backup_version: 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14 | 15 | 16 | 17 | 18 | 19 | 20 | 21 | 22 | 23 | 24 | 25 | 26 | 27 | 28 | typeof BACKUP_VERSION;
  exported_at: string;
  schema: {
    supabase_migration: string;
    columns?:Record<string,string[]>;
    primary_keys?:Record<string,string[]>;
  };
  source: {
    backend: "supabase";
    account_id?: string;
  };
  resources: BackupResources;
  supplemental?: Partial<Record<(typeof SUPPLEMENTAL_BACKUP_TABLES)[number], BackupRow[]>>;
}

export function emptyBackupResources(): BackupResources {
  return Object.fromEntries(BACKUP_TABLES.map((table) => [table, []])) as unknown as BackupResources;
}

function normalizeBackupRow(table: BackupTable, source: BackupRow): BackupRow {
  const row = table === "food_logs" || table === "drink_logs" ? migrateFoodDrinkRecord(table, source) : { ...source };
  delete row.user_id;
  if(table==="important_dates"&&(row.dual_birthday===0||row.dual_birthday===1))row.dual_birthday=row.dual_birthday===1;
  // Provider/model records contain secrets and are intentionally excluded. Keep
  // conversation content useful locally without leaving dangling foreign keys.
  if (table === "chat_sessions" || table === "chat_messages") {
    row.provider_id = null;
    row.model_config_id = null;
  }
  if (table === "meal_reminder_rules" && typeof row.remind_at === "string") {
    row.remind_at = normalizeLocalTime(row.remind_at);
  }
  if (table === "weight_settings" && typeof row.reminder_time === "string") {
    row.reminder_time = normalizeLocalTime(row.reminder_time);
  }
  if (table === "subscriptions" && typeof row.reminder_time === "string") row.reminder_time = normalizeLocalTime(row.reminder_time);
  if (table === "tasks" && typeof row.due_time === "string") row.due_time = normalizeLocalTime(row.due_time);
  if (table === "task_reminders" && typeof row.absolute_time === "string") row.absolute_time = normalizeLocalTime(row.absolute_time);
  return row;
}

export function sanitizeExportRow(table: BackupTable, source: BackupRow): BackupRow {
  const row = normalizeBackupRow(table, source);
  if(table==="daily_journal_entries"&&typeof row.journal_payload==="string")row.journal_payload=JSON.parse(row.journal_payload);
  if((table==="training_library"||table==="day_memories")&&typeof row.payload==="string")row.payload=JSON.parse(row.payload);
  if(table==="important_dates"){if(typeof row.lunar_date==="string")row.lunar_date=JSON.parse(row.lunar_date);if(typeof row.background==="string")row.background=JSON.parse(row.background);}
  return row;
}

export function normalizeBackupRowForSqlite(table: BackupTable, source: BackupRow): BackupRow {
  const row = normalizeBackupRow(table, source);
  if (table === "daily_journal_entries") {
    const payload: unknown = typeof row.journal_payload === "string" ? JSON.parse(row.journal_payload) : row.journal_payload;
    // A restored note is not fresh consent to publish health data from a new installation.
    if (payload && typeof payload === "object" && "blocks" in payload && Array.isArray(payload.blocks)) {
      row.journal_payload = { ...payload, blocks: payload.blocks.map((block: unknown) => {
        if (!block || typeof block !== "object" || !("healthKitMirrorId" in block)) return block;
        const restored = { ...block };
        delete restored.healthKitMirrorId;
        return restored;
      }) };
    }
  }
  if (table === "memory_sources") {
    for (const field of ["id", "fact_id", "source_resource", "source_record_id", "source_url", "excerpt", "note"]) {
      assertMemorySourceNoNul(row[field], field);
    }
  }
  if (table === "eva_jobs") {
    if (row.status === "running" || row.status === "queued") row.status = "held";
    row.lease = null; row.lease_until = null;
  }
  if(table==="insight_runs"&&["running","waiting_data","waiting_retry"].includes(String(row.status))){
    row.status="failed";row.lease_until=null;row.next_retry_at=null;row.last_error="Restored; automatic retry disabled";
  }
  if(table==="insight_run_attempts"&&row.status==="running"){
    row.status="expired";row.finished_at=new Date().toISOString();
  }
  return row;
}

function normalizeLocalTime(value: string): string {
  const match = /^(\d{2}):(\d{2})(?::\d{2}(?:\.\d{1,6})?)?$/.exec(value);
  return match ? `${match[1]}:${match[2]}` : value;
}

export function toSqliteValue(value: unknown): string | number | null {
  if (value === null || value === undefined) return null;
  if (typeof value === "boolean") return Number(value);
  if (typeof value === "string" || typeof value === "number") return value;
  return JSON.stringify(value);
}

export function parseBackupDocument(value: unknown): EvaOrbitBackup {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("备份文件不是有效的 JSON 对象");
  const document = value as Record<string, unknown>;
  if (!Number.isInteger(document.backup_version) || Number(document.backup_version) < 1 || Number(document.backup_version) > BACKUP_VERSION) {
    throw new Error(`不支持的 backup_version：${String(document.backup_version)}（当前支持 1 至 ${BACKUP_VERSION}）`);
  }
  if (typeof document.exported_at !== "string" || Number.isNaN(Date.parse(document.exported_at))) {
    throw new Error("备份文件缺少有效的 exported_at");
  }
  if (!document.schema || typeof document.schema !== "object" || typeof (document.schema as Record<string, unknown>).supabase_migration !== "string") {
    throw new Error("备份文件缺少 schema.supabase_migration");
  }
  if (!document.resources || typeof document.resources !== "object" || Array.isArray(document.resources)) {
    throw new Error("备份文件缺少 resources");
  }
  const resources = { ...(document.resources as Record<string, unknown>) };
  // Archived Lucius data is restored only with its separately verified retirement archive.
  for (const key of ["lucius_cases", "lucius_state", "lucius_posts", "lucius_post_comments", "lucius_diary_entries"]) delete resources[key];
  if (Number(document.backup_version) < 17) { resources.eva_jobs ??= []; resources.eva_calls ??= []; }
  if (document.backup_version === 1) {
    resources.memory_entities ??= [];
    resources.memory_facts ??= [];
    resources.memory_sources ??= [];
  }
  if (document.backup_version === 1 || document.backup_version === 2) {
    resources.weight_records ??= [];
    resources.weight_settings ??= [];
  }
  if (document.backup_version === 1 || document.backup_version === 2 || document.backup_version === 3) {
    resources.menstrual_periods ??= [];
    resources.menstrual_flow_records ??= [];
    resources.medication_presets ??= [];
    resources.medication_dose_events ??= [];
  }
  if(Number(document.backup_version)<8){resources.subscriptions??=[];resources.subscription_payments??=[];resources.subscription_price_changes??=[];}
  if(Number(document.backup_version)<8)resources.memory_fact_candidates??=[];
  if(Number(document.backup_version)<8){resources.cat_food_items??=[];resources.cat_food_purchases??=[];}
  if(Number(document.backup_version)<8)resources.daily_journal_entries??=[];
  if(Number(document.backup_version)<9)resources.training_plans??=[];
  if(Number(document.backup_version)<16)resources.training_suggestion_exclusions??=[];
  if(Number(document.backup_version)<25)resources.training_library??=[];
  if(Number(document.backup_version)<10)resources.software_library??=[];
  if(Number(document.backup_version)<27)resources.day_memories??=[];
  if(Number(document.backup_version)<20)resources.important_dates??=[];
  if(Number(document.backup_version)<21)resources.important_date_categories??=[];
  if(Number(document.backup_version)<11){resources.insight_reports??=[];resources.insight_report_versions??=[];}
  if(Number(document.backup_version)<12){resources.insight_runs??=[];resources.insight_run_attempts??=[];}
  for (const table of BACKUP_TABLES) {
    if (!Array.isArray(resources[table])) throw new Error(`备份不完整：resources.${table} 缺失或格式错误`);
    if (!(resources[table] as unknown[]).every((row) => row && typeof row === "object" && !Array.isArray(row))) {
      throw new Error(`备份格式错误：resources.${table} 必须只包含对象`);
    }
  }
  for (const table of ["food_logs", "drink_logs"] as const) resources[table] = (resources[table] as BackupRow[]).map(row => migrateFoodDrinkRecord(table, row));
  const unknown = Object.keys(resources).filter(key => !(BACKUP_TABLES as readonly string[]).includes(key));
  if (unknown.length) throw new Error(`Unknown backup resources: ${unknown.join(", ")}`);
  if (document.supplemental !== undefined) {
    if (!document.supplemental || typeof document.supplemental !== "object" || Array.isArray(document.supplemental)) throw new Error("Invalid supplemental resources");
    for (const [table, rows] of Object.entries(document.supplemental)) {
      if (!(SUPPLEMENTAL_BACKUP_TABLES as readonly string[]).includes(table) || !Array.isArray(rows) || !rows.every(row => row && typeof row === "object" && !Array.isArray(row))) throw new Error(`Invalid supplemental resource: ${table}`);
    }
  }
  return { ...(value as EvaOrbitBackup), resources: resources as BackupResources };
}
