import {validateDayAssetFiles} from "./day-r2-ref.ts";
import {Unzip,UnzipInflate} from "fflate";
import {sha256} from "@noble/hashes/sha2.js";
import {bytesToHex} from "@noble/hashes/utils.js";
import {parseBackupDocument} from "./data-backup.ts";
import {businessAssetKey,collectBusinessAssets,describeBusinessAsset} from "./business-assets.ts";
import {detectAvatarImage,MAX_AVATAR_BYTES} from "./avatar.ts";
import {BACKUP_LIMITS} from "./backup-policy.ts";
import {validateStoredFile} from "./backup-storage.ts";
import type {BackupArchiveManifest} from "./backup-archive.ts";

/** Full business archive validation without writing a byte into live storage. */
export async function verifyBusinessArchive(input:ReadableStream<Uint8Array>,signal?:AbortSignal){
 const files=new Map<string,{bytes:number;sha256:string;done:boolean;header:Uint8Array}>(),json=new Map<string,Uint8Array[]>();let total=0,inputBytes=0,tail=new Uint8Array();
 const unzip=new Unzip(file=>{
  if(files.has(file.name)||files.size>=BACKUP_LIMITS.entries||! /^(data\.json|manifest\.json|files\/[a-f0-9]{64}|assets\/[a-f0-9]{64}\.(jpg|png|webp))$/.test(file.name))throw new Error("Invalid or duplicate business archive entry");
  const entry={bytes:0,sha256:"",done:false,header:new Uint8Array()},hash=sha256.create();files.set(file.name,entry);
  if(file.name.endsWith(".json"))json.set(file.name,[]);
  file.ondata=(error,bytes,final)=>{
   if(error)throw error;entry.bytes+=bytes.length;total+=bytes.length;
   if(entry.bytes>(file.name==="data.json"?BACKUP_LIMITS.data:file.name==="manifest.json"?BACKUP_LIMITS.manifest:file.name.startsWith("files/")?32*1024*1024:MAX_AVATAR_BYTES)||total>BACKUP_LIMITS.total)throw new Error("Backup exceeds safe extraction limit");
   if(entry.header.length<12){const header=new Uint8Array(Math.min(12,entry.header.length+bytes.length));header.set(entry.header);header.set(bytes.subarray(0,header.length-entry.header.length),entry.header.length);entry.header=header;}
   hash.update(bytes);json.get(file.name)?.push(bytes);
   if(final){entry.done=true;entry.sha256=bytesToHex(hash.digest());}
  };file.start();
 });unzip.register(UnzipInflate);
 const reader=input.getReader();
 try{while(true){signal?.throwIfAborted();const next=await reader.read();if(next.done)break;inputBytes+=next.value.length;if(inputBytes>BACKUP_LIMITS.total+16*1024*1024)throw new Error("Backup input exceeds safe size limit");const joined=new Uint8Array(tail.length+next.value.length);joined.set(tail);joined.set(next.value,tail.length);tail=joined.slice(-22);unzip.push(next.value);}unzip.push(new Uint8Array(),true);}
 finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
 if(tail.length!==22||new DataView(tail.buffer).getUint32(0,true)!==0x06054b50||new DataView(tail.buffer).getUint16(10,true)!==files.size||[...files.values()].some(file=>!file.done))throw new Error("Business archive is truncated");
 function document(name:string){const file=files.get(name),chunks=json.get(name);if(!file||!chunks)throw new Error("Business archive is incomplete");const bytes=new Uint8Array(file.bytes);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length;}return JSON.parse(new TextDecoder().decode(bytes));}
 const manifest=document("manifest.json") as BackupArchiveManifest,backup=parseBackupDocument(document("data.json"));
 if(manifest.format!=="evaorbit-backup-archive"||![1,2].includes(manifest.archive_version)||!Array.isArray(manifest.assets)||manifest.exported_at!==backup.exported_at||manifest.data?.path!=="data.json"||manifest.archive_version===2&&!Array.isArray(manifest.storedFiles))throw new Error("Unsupported business archive");
 function verify(ref:{path:string;bytes:number;sha256:string}){const file=files.get(ref.path);if(!file||file.bytes!==ref.bytes||file.sha256!==ref.sha256)throw new Error("Business archive hash mismatch");}
 verify(manifest.data);
 const bindings=new Set(collectBusinessAssets(backup.resources,manifest.avatars).map(businessAssetKey)),referenced=new Set(["data.json","manifest.json"]);
 for(const asset of manifest.assets){const description=describeBusinessAsset(asset);if(!bindings.delete(businessAssetKey(asset))||asset.path!==`assets/${asset.sha256}.${description.extension}`||detectAvatarImage(files.get(asset.path)?.header??new Uint8Array())?.mime!==description.mime)throw new Error("Invalid asset binding");verify(asset);referenced.add(asset.path);}
 const storedKeys=new Set<string>();for(const ref of manifest.storedFiles??[]){const key=validateStoredFile(ref);if(storedKeys.has(key)||ref.path!==`files/${ref.sha256}`)throw new Error("Invalid Storage binding");storedKeys.add(key);verify(ref);referenced.add(ref.path);}
 validateDayAssetFiles(backup.resources,manifest.storedFiles??[]);
 if(bindings.size||referenced.size!==files.size)throw new Error("Missing or unexpected assets");
 return {backup,manifest};
}
