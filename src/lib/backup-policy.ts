export const SUPPLEMENTAL_BACKUP_TABLES = [
  "calendar_events", "eventkit_links", "eventkit_logical_links", "eventkit_preferences",
  "healthkit_daily_energy", "healthkit_read_samples", "healthkit_weight_merged_samples", "healthkit_workout_tombstones",
  "hermes_conversations", "hermes_messages", "hermes_reads",
] as const;
export const BACKUP_TABLE_EXCLUSIONS: Record<string, { category: "C" | "D"; reason: string }> = {
  ai_settings: {category:"D",reason:"Secret-bearing settings; avatar appearance is separately allowlisted"},
  eva_settings: {category:"D",reason:"AI routing configuration"}, ai_providers: {category:"D",reason:"Provider credentials"}, ai_model_configs: {category:"D",reason:"Credential associations"},
  bark_notification_settings: {category:"D",reason:"Delivery credentials"}, push_subscriptions: {category:"D",reason:"Push credentials"}, native_devices: {category:"D",reason:"Device authentication and installation identity"},
  hermes_connections: {category:"D",reason:"Pairing token hash and device identity"}, agent_connections: {category:"D",reason:"External agent credentials"},
  agent_access_history: {category:"C",reason:"Access audit"}, migration_import_ledger: {category:"C",reason:"Import bookkeeping"},
  native_sync_mutations: {category:"C",reason:"Old-device receipts; never replay"}, tracker_sync_receipts: {category:"C",reason:"Old-device receipts"}, tracker_sync_heads: {category:"C",reason:"Rebuild sync heads"},
  journal_mood_healthkit_queue: {category:"C",reason:"Apple Health installation sync queue, leases and revisions; never replay on restore"},
  healthkit_read_receipts: {category:"C",reason:"Old-device receipts; sample revisions/tombstones retained"}, hermes_push_receipts: {category:"C",reason:"Delivery deduplication; never replay"},
  migrations:{category:"C",reason:"Local schema migration ledger; schema version is recorded instead"},
  evaorbit_schema_migrations:{category:"C",reason:"Deployment migration checksums; never restore as business rows"},
};
export const RETIRED_BACKUP_TABLES = ["lucius_cases","lucius_state","lucius_posts","lucius_post_comments","lucius_diary_entries"];
export const BACKUP_LIMITS = {data:128*1024*1024, manifest:16*1024*1024, native:256*1024*1024, file:4*1024*1024, total:2*1024*1024*1024, entries:20000} as const;
export function missingBackupScope(parts:readonly string[], supplemental:Record<string,unknown>|undefined){
  const missing:string[]=[];
  for(const name of ["tracker.json","parlor.json","health-local.json","preferences.json"])if(!parts.includes(name))missing.push(`${name} not included`);
  for(const table of SUPPLEMENTAL_BACKUP_TABLES)if(!supplemental||!Array.isArray(supplemental[table]))missing.push(`${table} not included`);
  return missing;
}
export function assertBackupCoverage(tables: readonly string[], included: readonly string[]) {
  const unknown = tables.filter(table => !included.includes(table) && !Object.hasOwn(BACKUP_TABLE_EXCLUSIONS,table) && !RETIRED_BACKUP_TABLES.includes(table));
  if (unknown.length) throw new Error(`Backup policy missing for: ${unknown.join(", ")}`);
}
