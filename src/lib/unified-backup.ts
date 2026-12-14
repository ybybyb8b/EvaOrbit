import { Zip, ZipDeflate, ZipPassThrough, Unzip, UnzipInflate } from "fflate";
import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex } from "@noble/hashes/utils.js";
import { BACKUP_LIMITS } from "./backup-policy.ts";
import type {EvaOrbitBackup} from "./data-backup.ts";

export type BackupPartName = "business.zip" | "tracker.json" | "parlor.json" | "preferences.json" | "health-local.json";
export type BackupPart = { name: BackupPartName; stream: ReadableStream<Uint8Array> };
export type UnifiedManifest = {
  format: "evaorbit-unified-backup"; version: 1; exportedAt: string; accountId: string;
  parts: { name: BackupPartName; bytes: number; sha256: string }[];
  missing: string[]; excluded: string[]; restoreOrder: string[];
  restoreLimitations?:string[];
  business?:{version:number;schema:string;counts:Record<string,number>};
};
const names: readonly string[] = ["business.zip","tracker.json","parlor.json","preferences.json","health-local.json"];
export function jsonBackupPart(name: BackupPartName, value: unknown): BackupPart {
  const bytes = new TextEncoder().encode(JSON.stringify(value));
  return {name, stream:new ReadableStream({start(controller){controller.enqueue(bytes);controller.close();}})};
}
export async function* generateUnifiedBackup(parts: BackupPart[], accountId: string, missing: string[] = [], business?:UnifiedManifest["business"]) {
  if (!accountId || new Set(parts.map(part=>part.name)).size !== parts.length || !parts.some(part=>part.name === "business.zip")) throw new Error("Invalid backup parts");
  const pending: Uint8Array[] = [], zip = new Zip((error, data)=>{if(error)throw error;pending.push(data);});
  const manifest: UnifiedManifest = {format:"evaorbit-unified-backup",version:1,exportedAt:new Date().toISOString(),accountId,parts:[],missing,business,
    restoreLimitations:["Local SQLite keeps cloud Health/Hermes history in a pending archive", "Native Health and preference activation is not yet implemented", "Restored Tracker queues are paused pending reconciliation", "EventKit links require manual source matching; Apple writes are not replayed", "Parlor semantic references and native checksum are validated again on iPhone before writing"],
    excluded:["Authentication, credentials, keys, HealthKit anchors and reusable device identity (historical link IDs are retained only for reconciliation)", "Rebuildable caches", "Apple Health and Apple Calendar databases", "Retired Lucius: separate retirement archive"],
    restoreOrder:["authenticate-all","validate-all","isolated-business","assets","native-preview","explicit-promotion","reauthorize-integrations"]};
  let total = 0;
  for (const part of parts) {
    if(!names.includes(part.name))throw new Error("Unknown backup part");
    // STORE with unknown size is ambiguous when the payload is itself a ZIP.
    // DEFLATE has an explicit stream terminator and safely nests business.zip.
    const file=new ZipDeflate(part.name,{level:1}),hash=sha256.create();let bytes=0;zip.add(file);
    const reader=part.stream.getReader();
    try {
      while(true){const next=await reader.read();if(next.done)break;bytes+=next.value.length;total+=next.value.length;
        if(total>BACKUP_LIMITS.total||part.name!=="business.zip"&&bytes>BACKUP_LIMITS.native)throw new Error("Backup exceeds safe size limit");
        hash.update(next.value);file.push(next.value);while(pending.length)yield pending.shift()!;
      }
    } finally { await reader.cancel().catch(()=>{});reader.releaseLock(); }
    file.push(new Uint8Array(),true);while(pending.length)yield pending.shift()!;
    manifest.parts.push({name:part.name,bytes,sha256:bytesToHex(hash.digest())});
  }
  const file=new ZipPassThrough("manifest.json");zip.add(file);file.push(new TextEncoder().encode(JSON.stringify(manifest)),true);zip.end();
  while(pending.length)yield pending.shift()!;
}

/** Sink MUST be disposable staging. Never pass a live database or business directory. */
export async function readUnifiedBackup(input: ReadableStream<Uint8Array>, sink:(name:BackupPartName,bytes:Uint8Array,final:boolean)=>void|Promise<void>) {
  let writes: Promise<void>[] = [];
  const entries=new Map<string,{bytes:number;sha256:string;done:boolean}>(), manifestChunks:Uint8Array[]=[];
  let total=0,manifestSize=0,inputBytes=0,tail=new Uint8Array();
  const unzip=new Unzip(file=>{
    if(entries.has(file.name)||!names.includes(file.name)&&file.name!=="manifest.json"||entries.size>=6)throw new Error("Invalid or duplicate backup entry");
    const entry={bytes:0,sha256:"",done:false},hash=sha256.create();entries.set(file.name,entry);
    file.ondata=(error,bytes,final)=>{
      if(error)throw error;entry.bytes+=bytes.length;total+=bytes.length;
      const limit=file.name==="manifest.json"?BACKUP_LIMITS.manifest:file.name==="business.zip"?BACKUP_LIMITS.total:BACKUP_LIMITS.native;
      if(entry.bytes>limit||total>BACKUP_LIMITS.total)throw new Error("Backup exceeds safe size limit");
      hash.update(bytes);
      if(file.name==="manifest.json"){manifestSize+=bytes.length;manifestChunks.push(bytes);}else { const write=sink(file.name as BackupPartName,bytes,final);if(write)writes.push(write); }
      if(final){entry.done=true;entry.sha256=bytesToHex(hash.digest());}
    };file.start();
  });unzip.register(UnzipInflate);
  const reader=input.getReader();
  try { while(true){const next=await reader.read();if(next.done)break;
    inputBytes+=next.value.length;if(inputBytes>BACKUP_LIMITS.total+16*1024*1024)throw new Error("Backup input exceeds safe size limit");
    const combined=new Uint8Array(tail.length+next.value.length);combined.set(tail);combined.set(next.value,tail.length);tail=combined.slice(-22);
    unzip.push(next.value); await Promise.all(writes); writes=[];
  } unzip.push(new Uint8Array(),true); await Promise.all(writes); }
  finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
  if(tail.length!==22||new DataView(tail.buffer,tail.byteOffset,tail.byteLength).getUint32(0,true)!==0x06054b50||new DataView(tail.buffer,tail.byteOffset,tail.byteLength).getUint16(10,true)!==entries.size||[...entries.values()].some(entry=>!entry.done))throw new Error("Backup is truncated");
  const bytes=new Uint8Array(manifestSize);let offset=0;for(const chunk of manifestChunks){bytes.set(chunk,offset);offset+=chunk.length;}
  const manifest=JSON.parse(new TextDecoder().decode(bytes)) as UnifiedManifest;
  if(manifest.format!=="evaorbit-unified-backup"||manifest.version!==1||!manifest.accountId||!Number.isFinite(Date.parse(manifest.exportedAt))||!Array.isArray(manifest.parts)||!Array.isArray(manifest.missing)||!manifest.missing.every(x=>typeof x==="string"))throw new Error("Unsupported unified backup");
  const expected=new Set<string>();
  for(const part of manifest.parts){const actual=entries.get(part.name);if(expected.has(part.name)||!names.includes(part.name)||!actual||actual.bytes!==part.bytes||actual.sha256!==part.sha256)throw new Error("Backup integrity check failed");expected.add(part.name);}
  if(expected.size+1!==entries.size||!expected.has("business.zip"))throw new Error("Backup is incomplete");
  return manifest;
}

export function verifyUnifiedBusinessSummary(container:UnifiedManifest,backup:EvaOrbitBackup){
 const summary=container.business;if(!summary)return;
 if(summary.version!==backup.backup_version||summary.schema!==backup.schema.supabase_migration||!summary.counts||typeof summary.counts!=="object")throw new Error("Business summary/version mismatch");
 const resources={...backup.resources,...backup.supplemental};
 if(Object.keys(resources).length!==Object.keys(summary.counts).length||Object.entries(resources).some(([table,rows])=>summary.counts[table]!==rows.length))throw new Error("Business record counts do not match the manifest");
}
