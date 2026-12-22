import {collectDayAssetFiles} from "../src/lib/day-r2-ref.ts";
import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { DatabaseSync, backup as backupDatabase } from "node:sqlite";
import { describeBusinessAsset } from "../src/lib/business-assets.ts";
import { BACKUP_TABLES, normalizeBackupRowForSqlite, parseBackupDocument, toSqliteValue } from "../src/lib/data-backup.ts";
import {readBackupArchive} from "../src/lib/backup-archive.ts";
import {installBackupAssets} from "../src/lib/restore-backup-assets.ts";

let staging;
function cleanup(){if(staging)fs.rmSync(staging,{recursive:true,force:true,maxRetries:5,retryDelay:50});}

function fail(message) {
  cleanup();
  console.error(`Restore refused: ${message}`);
  process.exit(1);
}

if (process.env.NODE_ENV === "production" || process.env.VERCEL) fail("production/hosted environments are never valid restore targets");
if (process.env.EVAORBIT_DATA_BACKEND?.trim().toLowerCase() !== "sqlite") {
  fail("EVAORBIT_DATA_BACKEND must be explicitly set to sqlite");
}

const input = process.argv[2];
if (!input) fail("usage: npm run data:restore -- <backup-file>");
const backupPath = path.resolve(input);
if (!fs.existsSync(backupPath) || !fs.statSync(backupPath).isFile()) fail(`backup file not found: ${backupPath}`);

const legacyDatabasePath = path.join(process.cwd(), "data", "personal-hub.db");
const defaultDatabasePath = fs.existsSync(legacyDatabasePath) ? legacyDatabasePath : path.join(process.cwd(), "data", "eva-orbit.db");
const resolvedDatabasePath = process.env.EVAORBIT_SQLITE_PATH
  ? path.resolve(process.env.EVAORBIT_SQLITE_PATH)
  : process.env.PERSONAL_HUB_DB_PATH
    ? path.resolve(process.env.PERSONAL_HUB_DB_PATH)
    : defaultDatabasePath;
if (resolvedDatabasePath === backupPath) fail("backup file and SQLite target must be different files");

if (!fs.existsSync(resolvedDatabasePath)) fail(`SQLite target does not exist: ${resolvedDatabasePath}. Run npm run dev once to initialize it.`);
let backup,manifest,presentTables;
try {
  const handle=fs.openSync(backupPath,"r"),header=Buffer.alloc(4);try{fs.readSync(handle,header,0,4,0);}finally{fs.closeSync(handle);}
  if(header.readUInt32LE(0)===0x04034b50){staging=fs.mkdtempSync(path.join(path.dirname(resolvedDatabasePath),".eo-backup-restore-"));({backup,manifest,presentTables}=await readBackupArchive(backupPath,staging));}
  else {const raw=JSON.parse(fs.readFileSync(backupPath,"utf8"));presentTables=Object.keys(raw.resources??{});backup=parseBackupDocument(raw);}
} catch (error) {
  fail(error instanceof Error ? error.message : "invalid backup file");
}
const database = new DatabaseSync(resolvedDatabasePath);
database.exec("PRAGMA busy_timeout = 5000; PRAGMA foreign_keys = ON;");
const existingTables = new Set(database.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map((row) => row.name));
const missingTables = BACKUP_TABLES.filter((table) => !existingTables.has(table));
if (missingTables.length) {
  database.close();
  fail(`SQLite schema is not current; missing tables: ${missingTables.join(", ")}. Run npm run dev once to apply local schema migrations.`);
}

if(collectDayAssetFiles(backup.resources).length&&!manifest){database.close();throw new Error("R2 photos require a complete archive, not bare JSON");}
const counts = {};
let rollbackAssets;
const existingCount=[...BACKUP_TABLES,"calendar_events"].filter(table=>existingTables.has(table)).reduce((total,table)=>total+Number(database.prepare(`SELECT count(*) n FROM "${table}"`).get().n),0);
if(backup.supplemental?.calendar_events&&!existingTables.has("calendar_events")){database.close();fail("SQLite schema lacks calendar_events; initialize the current schema in an isolated target first");}
const replacing=process.argv.includes("--replace");
if(existingCount&&!replacing){database.close();fail("target contains business data; restore into a fresh isolated environment (or explicitly use --replace after preview)");}
// Explicit paths are mandatory even for a fresh database: never fall back to production image directories.
for(const kind of manifest?.assets.length?["tracker","cat","relation","media","subscription","software","avatar"]:[]){
  const description=describeBusinessAsset({kind,id:kind==="avatar"?"user":1,key:(kind==="subscription"||kind==="software")?"00000000-0000-4000-8000-000000000001.png":"png"});
  if(!process.env[description.directoryEnv]){database.close();fail(`${description.directoryEnv} must be explicitly isolated from existing files`);}
}
let safety;
if(manifest?.storedFiles?.length&&!process.env.EVAORBIT_RESTORED_FILES_DIR){database.close();fail("EVAORBIT_RESTORED_FILES_DIR must be explicitly isolated");}
if(replacing){
  safety=fs.mkdtempSync(path.join(path.dirname(resolvedDatabasePath),"eo-restore-safety-"));
  await backupDatabase(database,path.join(safety,"database.sqlite"));
  const verified=new DatabaseSync(path.join(safety,"database.sqlite"),{readOnly:true});
  if(verified.prepare("PRAGMA integrity_check").get().integrity_check!=="ok")throw new Error("Safety database verification failed");verified.close();
  const directories={};
  for(const kind of ["tracker","cat","relation","media","subscription","software","avatar"]){const asset=describeBusinessAsset({kind,id:kind==="avatar"?"user":1,key:(kind==="subscription"||kind==="software")?"00000000-0000-4000-8000-000000000001.png":"png"});if(!process.env[asset.directoryEnv])continue;const source=path.resolve(process.env[asset.directoryEnv]);directories[asset.directoryEnv]=source;if(fs.existsSync(source))fs.cpSync(source,path.join(safety,asset.directory),{recursive:true,dereference:false});}
  if(process.env.EVAORBIT_RESTORED_FILES_DIR){const source=path.resolve(process.env.EVAORBIT_RESTORED_FILES_DIR);directories.EVAORBIT_RESTORED_FILES_DIR=source;if(fs.existsSync(source))fs.cpSync(source,path.join(safety,"storage"),{recursive:true,dereference:false});}
  fs.writeFileSync(path.join(safety,"recovery.json"),JSON.stringify({database:resolvedDatabasePath,directories,createdAt:new Date().toISOString()},null,2),{mode:0o600});
  console.log(`Verified safety copy retained: ${safety}`);
}
database.exec("BEGIN IMMEDIATE");
try {
  database.exec("PRAGMA defer_foreign_keys = ON");
  for (const table of [...BACKUP_TABLES].reverse()) if(presentTables.includes(table))database.exec(`DELETE FROM "${table}"`);
  for (const table of BACKUP_TABLES) {
    const availableColumns = new Set(database.prepare(`PRAGMA table_info("${table}")`).all().map((column) => column.name));
    let inserted = 0;
    for (const sourceRow of backup.resources[table]) {
      const normalizedRow = normalizeBackupRowForSqlite(table, sourceRow);
      const unknown=Object.keys(normalizedRow).filter(column=>!availableColumns.has(column));
      if(unknown.length)throw new Error(`Unsupported SQLite columns in ${table}: ${unknown.join(", ")}; no data was discarded`);
      const columns = Object.keys(normalizedRow).filter((column) => availableColumns.has(column));
      if (!columns.length) throw new Error(`resources.${table} contains a row with no restorable columns`);
      const quotedColumns = columns.map((column) => `"${column}"`).join(",");
      const placeholders = columns.map(() => "?").join(",");
      database.prepare(`INSERT INTO "${table}" (${quotedColumns}) VALUES (${placeholders})`)
        .run(...columns.map((column) => toSqliteValue(normalizedRow[column])));
      inserted += 1;
    }
    counts[table] = inserted;
  }
  const violations = database.prepare("PRAGMA foreign_key_check").all();
  if (violations.length) throw new Error(`Foreign-key validation failed: ${JSON.stringify(violations.slice(0, 5))}`);
  if(backup.supplemental){
    database.exec("CREATE TABLE IF NOT EXISTS eo_backup_pending(table_name TEXT PRIMARY KEY,payload TEXT NOT NULL,reason TEXT NOT NULL)");
    for(const [table,rows] of Object.entries(backup.supplemental)){
      if(table==="calendar_events"){
        database.exec("DELETE FROM calendar_events");
        const available=new Set(database.prepare("PRAGMA table_info(calendar_events)").all().map(column=>column.name));
        for(const source of rows){const row={...source};delete row.user_id;const columns=Object.keys(row);if(columns.some(column=>!available.has(column)))throw new Error("Unsupported Calendar fields; no data was discarded");database.prepare(`INSERT INTO calendar_events (${columns.map(column=>'"'+column+'"').join(',')}) VALUES (${columns.map(()=>'?').join(',')})`).run(...columns.map(column=>toSqliteValue(row[column])));}
        counts.calendar_events=rows.length;
      }
      database.prepare("INSERT OR REPLACE INTO eo_backup_pending VALUES(?,?,?)").run(table,JSON.stringify(rows),"Retained for isolated cloud restore; device integrations require explicit reconciliation");
    }
  }
  if(manifest){
    if(manifest.avatars)for(const subject of ["user","assistant"]){
      const preference=manifest.avatars[subject];
      if(preference)database.prepare(`UPDATE ai_settings SET ${subject}_avatar_type=?,${subject}_avatar_value=? WHERE id=1`).run(preference.type,preference.value);
    }
    rollbackAssets=installBackupAssets(manifest,staging);
  }
  database.exec("COMMIT");
} catch (error) {
  try{database.exec("ROLLBACK");}catch{/* Some SQLite failures already rolled back. File recovery must still run. */}
  if(error?.preserveStaging)staging=undefined;
  try{rollbackAssets?.();}catch(rollbackError){console.error("Image rollback failed; recovery copies retained at "+staging);staging=undefined;console.error(rollbackError instanceof Error?rollbackError.message:"Image rollback failed");}
  database.close();
  fail(error instanceof Error ? error.message : "restore failed");
}
database.close();
cleanup();
const total = Object.values(counts).reduce((sum, count) => sum + count, 0);
console.log(`Restored ${total} rows into ${resolvedDatabasePath}`);
console.log(`Backup version ${backup.backup_version}; exported ${backup.exported_at}; schema ${backup.schema.supabase_migration}`);
console.log(manifest?`Restored and verified ${manifest.assets.length} image references` : "Legacy JSON backup: uploaded image files are absent; image recovery is not guaranteed.");
if(backup.supplemental)console.log("EO Calendar events restored; remaining supplemental Health/Hermes and Apple links retained in eo_backup_pending, not replayed to Apple/external systems.");
