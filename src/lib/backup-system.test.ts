import assert from "node:assert/strict";
import test from "node:test";
import fs from "node:fs";
import {generateUnifiedBackup,readUnifiedBackup,jsonBackupPart} from "./unified-backup.ts";
import {encryptBackupStream,decryptBackupStream,iterableBackupStream} from "./backup-encryption.ts";
import {BACKUP_TABLES,BACKUP_VERSION,BACKUP_SCHEMA_VERSION,emptyBackupResources,normalizeBackupRowForSqlite} from "./data-backup.ts";
import {SUPPLEMENTAL_BACKUP_TABLES,assertBackupCoverage} from "./backup-policy.ts";
import {generateBackupArchive} from "./backup-archive.ts";
import {verifyBusinessArchive} from "./backup-archive-verify.ts";
import {zipSync} from "fflate";
import {BACKUP_STORAGE_BUCKETS} from "./backup-storage.ts";
import {NATIVE_TABLE_POLICY} from "./backup-native-policy.ts";

const password="synthetic-only correct horse battery",account="00000000-0000-4000-8000-000000000001";
const stream=(bytes:Uint8Array)=>new Blob([bytes as Uint8Array<ArrayBuffer>]).stream();
async function bytes(input:ReadableStream<Uint8Array>){return new Uint8Array(await new Response(input).arrayBuffer());}
async function archive(){return bytes(iterableBackupStream(generateBackupArchive({backup_version:BACKUP_VERSION,exported_at:new Date().toISOString(),schema:{supabase_migration:BACKUP_SCHEMA_VERSION},source:{backend:"supabase",account_id:account},resources:emptyBackupResources()},async()=>{throw new Error("unexpected asset");})));}
test("all migration tables require a backup policy; new business tables fail closed",()=>{
 const tables=new Set<string>();for(const filename of fs.readdirSync("supabase/migrations")){const sql=fs.readFileSync(`supabase/migrations/${filename}`,"utf8");for(const match of sql.matchAll(/create\s+table\s+(?:if\s+not\s+exists\s+)?public\.([a-z_]+)/gi))tables.add(match[1]);}
 assertBackupCoverage([...tables],[...BACKUP_TABLES,...SUPPLEMENTAL_BACKUP_TABLES]);
 assert.throws(()=>assertBackupCoverage([...tables,"new_business_records"],[...BACKUP_TABLES,...SUPPLEMENTAL_BACKUP_TABLES]),/new_business_records/);
 const snapshot=fs.readFileSync("supabase/migrations/202612150002_backup_snapshot.sql","utf8");
 for(const table of [...BACKUP_TABLES,...SUPPLEMENTAL_BACKUP_TABLES])assert(snapshot.includes(`public."${table}" r where r.user_id=auth.uid()`),table);
 assert(!snapshot.includes("select *"));assert(snapshot.includes("revoke all"));
 const sqlite=fs.readFileSync("src/lib/db.ts","utf8");
 const local=[...new Set([...sqlite.matchAll(/CREATE TABLE (?:IF NOT EXISTS )?([a-z_][a-z0-9_]*)/g)].map(match=>match[1]))].filter(name=>!new RegExp(`(?:DROP TABLE (?:IF EXISTS )?${name}\\b|ALTER TABLE ${name} RENAME TO)`).test(sqlite));
 assertBackupCoverage(local,[...BACKUP_TABLES,...SUPPLEMENTAL_BACKUP_TABLES]);
 const buckets=new Set<string>();
 for(const name of fs.readdirSync("supabase/migrations")){const sql=fs.readFileSync(`supabase/migrations/${name}`,"utf8");for(const match of sql.matchAll(/bucket_id\s*=\s*'([^']+)'/g))buckets.add(match[1]);}
 for(const bucket of buckets)assert((BACKUP_STORAGE_BUCKETS as readonly string[]).includes(bucket),`Storage policy missing: ${bucket}`);
 const nativeRoot="ios/EvaOrbitHost/Sources";
 for(const filename of fs.readdirSync(nativeRoot).filter(name=>name==="TrackerLocalDatabase.swift"||name==="HealthLocalStore.swift"||name.startsWith("AIStore")&&name.endsWith(".swift"))){const source=fs.readFileSync(`${nativeRoot}/${filename}`,"utf8"),scope=filename.startsWith("AIStore")?"AIStore":filename.replace(".swift","");for(const match of source.matchAll(/CREATE TABLE (?:IF NOT EXISTS )?([a-z_][a-z0-9_]*)/g))assert(Object.hasOwn(NATIVE_TABLE_POLICY[scope],match[1]),`Native backup policy missing: ${scope}.${match[1]}`);}
});
test("restored Journal content does not requeue Apple Health sharing",()=>{
 const manual={kind:"mood",source:"manual",score:0.3,energy:0.2,healthKitMirrorId:account};
 const imported={kind:"mood",source:"apple_health",score:0.2,healthKitSampleId:account};
 const journal_payload={blocks:[{kind:"markdown",text:"Synthetic note"},manual,imported]};
 for(const payload of [journal_payload,JSON.stringify(journal_payload)]){
  const result=normalizeBackupRowForSqlite("daily_journal_entries",{journal_payload:payload});
  assert.deepEqual(result.journal_payload,{blocks:[journal_payload.blocks[0],{kind:"mood",source:"manual",score:0.3,energy:0.2},imported]});
 }
 assert.equal(manual.healthKitMirrorId,account);
});
test("age encrypted unified backup authenticates all parts; wrong password, tampering and truncation reject",async()=>{
 const business=await archive();await verifyBusinessArchive(stream(business));
 const make=()=>iterableBackupStream(generateUnifiedBackup([{name:"business.zip",stream:stream(business)},jsonBackupPart("preferences.json",{format:"evaorbit-preferences",version:1,values:{}})],account,["Phone health missing"]));
 const encrypted=await bytes(await encryptBackupStream(make(),password));
 assert(!new TextDecoder().decode(encrypted).includes("business.zip"));
 const second=await bytes(await encryptBackupStream(make(),password));assert.notDeepEqual(encrypted,second);
 const parts=new Map<string,Uint8Array[]>();const manifest=await readUnifiedBackup(await decryptBackupStream(stream(encrypted),password),(name,data)=>{const chunks=parts.get(name)??[];chunks.push(data);parts.set(name,chunks);});assert.equal(manifest.parts.length,2);assert.deepEqual(manifest.missing,["Phone health missing"]);
 for(const corrupted of [encrypted.slice(0,-1),encrypted.slice(0,120),Uint8Array.from(encrypted,(v,i)=>i===encrypted.length-24?v^1:v)])await assert.rejects(async()=>{await readUnifiedBackup(await decryptBackupStream(stream(corrupted),password),()=>{});});
 await assert.rejects(async()=>{await bytes(await decryptBackupStream(stream(encrypted),"wrong password"));});
});
test("unified parser rejects hostile paths, unknown version, duplicate bindings and missing manifest",async()=>{
 const cases:Record<string,Uint8Array>[]=[{"../outside":new Uint8Array([1])},{"business.zip":new Uint8Array([1])},{"business.zip":new Uint8Array([1]),"manifest.json":new TextEncoder().encode(JSON.stringify({format:"evaorbit-unified-backup",version:99}))}];
 for(const files of cases)await assert.rejects(readUnifiedBackup(stream(zipSync(files)),()=>{}));
});
test("concurrent editing prevents an archive success footer",async()=>{
 const generated=generateBackupArchive({backup_version:BACKUP_VERSION,exported_at:new Date().toISOString(),schema:{supabase_migration:BACKUP_SCHEMA_VERSION},source:{backend:"supabase"},resources:emptyBackupResources()},async()=>new Uint8Array(),undefined,async()=>{throw new Error("concurrent edit");});
 await assert.rejects(bytes(iterableBackupStream(generated)),/concurrent edit/);
});
