import {encryptBackupStream,decryptBackupStream,iterableBackupStream} from "./backup-encryption.ts";
import {generateUnifiedBackup,readUnifiedBackup,jsonBackupPart,verifyUnifiedBusinessSummary,type BackupPart,type UnifiedManifest} from "./unified-backup.ts";
import {verifyBusinessArchive} from "./backup-archive-verify.ts";
import {validateNativeBackup,nativeBundleParts,nativeBackupMissing} from "./backup-native.ts";
import {browserBackupPreferences} from "./backup-preferences-browser.ts";
import {BACKUP_LIMITS,missingBackupScope} from "./backup-policy.ts";

export type BackupProgress=(stage:string,bytes:number)=>void;
async function requireCurrentAccount(accountId:string,signal:AbortSignal){
 const response=await fetch("/api/data-backup/export",{method:"HEAD",cache:"no-store",signal});
 if(!response.ok||response.headers.get("X-EvaOrbit-Account")!==accountId)throw new Error("Account changed during backup; no successful backup was recorded");
}
async function temporaryDirectory(){
 if(!navigator.storage?.getDirectory)throw new Error("This browser needs private file storage (OPFS). Use current Safari, Chrome or Edge, or the desktop recovery tool.");
 const root=await navigator.storage.getDirectory(),name=`eo-backup-${Date.now()}-${crypto.randomUUID()}`;
 return {directory:await root.getDirectoryHandle(name,{create:true}),async dispose(){await root.removeEntry(name,{recursive:true});}};
}
async function writeStream(directory:FileSystemDirectoryHandle,name:string,input:ReadableStream<Uint8Array>,signal:AbortSignal,progress:BackupProgress){
 const file=await directory.getFileHandle(name,{create:true}),writer=await file.createWritable(),reader=input.getReader();let bytes=0;
 try{while(true){signal.throwIfAborted();const next=await reader.read();if(next.done)break;bytes+=next.value.length;if(bytes>BACKUP_LIMITS.total+1024*1024)throw new Error("Backup exceeds 2 GiB safety limit");await writer.write(next.value as Uint8Array<ArrayBuffer>);progress(name,bytes);}await writer.close();return file;}
 catch(error){await writer.abort().catch(()=>{});throw error;}
 finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
}
export async function inspectBrowserBackup(file:File,password:string,signal:AbortSignal,progress:BackupProgress,retainNative=false){
 const temp=await temporaryDirectory(),writers=new Map<string,Promise<FileSystemWritableFileStream>>(),chains=new Map<string,Promise<void>>();let total=0;
 try{
  const decrypted=await decryptBackupStream(file.stream(),password);
  const container=await readUnifiedBackup(decrypted,(name,bytes,final)=>{
   signal.throwIfAborted();total+=bytes.length;progress("verify",total);
   let writer=writers.get(name);if(!writer){writer=temp.directory.getFileHandle(name,{create:true}).then(handle=>handle.createWritable());writers.set(name,writer);}
   const next=(chains.get(name)??Promise.resolve()).then(async()=>{const output=await writer;await output!.write(bytes as Uint8Array<ArrayBuffer>);if(final)await output!.close();});chains.set(name,next);return next;
  });
  signal.throwIfAborted();
  const businessFile=await(await temp.directory.getFileHandle("business.zip")).getFile();
  const {backup,manifest}=await verifyBusinessArchive(businessFile.stream(),signal);
  if(backup.source.account_id&&backup.source.account_id!==container.accountId)throw new Error("Backup account mismatch");
  verifyUnifiedBusinessSummary(container,backup);
  const nativeParts:Record<string,unknown>={};
  for(const part of container.parts)if(part.name!=="business.zip"){
   const local=await(await temp.directory.getFileHandle(part.name)).getFile();
   const document=validateNativeBackup(part.name,JSON.parse(await local.text()),container.accountId);container.missing.push(...nativeBackupMissing(part.name,document));if(retainNative)nativeParts[part.name]=document;
  }
  container.missing=[...new Set([...container.missing,...missingBackupScope(container.parts.map(part=>part.name),backup.supplemental)])];
  signal.throwIfAborted();
  return {container,nativeParts,exportedAt:backup.exported_at,records:Object.fromEntries(Object.entries(backup.resources).map(([table,rows])=>[table,rows.length])),supplemental:Object.fromEntries(Object.entries(backup.supplemental??{}).map(([table,rows])=>[table,rows.length])),images:manifest.assets.length,storedFiles:manifest.storedFiles?.length??0};
 }finally{
  await Promise.allSettled([...chains.values()]);await Promise.allSettled([...writers.values()].map(async writer=>(await writer).abort()));await temp.dispose();
 }
}
export type BrowserBackupPreview=Awaited<ReturnType<typeof inspectBrowserBackup>>;
export async function createBrowserBackup(password:string,phoneFiles:File[],signal:AbortSignal,progress:BackupProgress){
 const temp=await temporaryDirectory();
 try{
  const response=await fetch("/api/data-backup/export?format=archive",{cache:"no-store",signal});
  if(!response.ok){const payload=await response.json().catch(()=>null);throw new Error(payload?.error??"Backup export failed");}
  if(!response.body||response.headers.get("X-EvaOrbit-Backup-Consistency")!=="snapshot-verified")throw new Error("Update the server and apply the backup snapshot migration first");
  const business=await writeStream(temp.directory,"business.zip",response.body,signal,progress);
  const businessFile=await business.getFile(),{backup}=await verifyBusinessArchive(businessFile.stream(),signal);
  const accountId=backup.source.account_id;if(!accountId)throw new Error("Backup source account is missing");
  await requireCurrentAccount(accountId,signal);
  let preferences:Awaited<ReturnType<typeof browserBackupPreferences>> & {native?:unknown}=await browserBackupPreferences(accountId);
  const parts:BackupPart[]=[{name:"business.zip",stream:businessFile.stream()}];
  for(const file of phoneFiles){
   if(file.size>BACKUP_LIMITS.native)throw new Error("Phone part exceeds 256 MiB limit");
   const doc=JSON.parse(await file.text());
   if(doc.format==="evaorbit-native-parts"){
    const bundle=nativeBundleParts(doc,accountId);
    for(const name of ["tracker.json","parlor.json","health-local.json"] as const)parts.push(jsonBackupPart(name,bundle[name]));
    if(bundle.webPreferences)preferences=bundle.webPreferences as typeof preferences;
    preferences.native=bundle.nativePreferences;continue;
   }
   const name=String(doc.format).startsWith("eo-trackers-export")?"tracker.json":doc.format==="parlor-native-backup"?"parlor.json":null;
   if(!name)throw new Error("Select a Tracker or Parlor export");validateNativeBackup(name,doc,accountId);parts.push({name,stream:file.stream()});
  }
  parts.push(jsonBackupPart("preferences.json",preferences));
  const missing=missingBackupScope(parts.map(part=>part.name),backup.supplemental);
  signal.throwIfAborted();
  const encrypted=await encryptBackupStream(iterableBackupStream(generateUnifiedBackup(parts,accountId,missing,{version:backup.backup_version,schema:backup.schema.supabase_migration,counts:Object.fromEntries(Object.entries({...backup.resources,...backup.supplemental}).map(([table,rows])=>[table,rows.length]))})),password);
  const handle=await writeStream(temp.directory,"backup.eobak",encrypted,signal,progress),file=await handle.getFile();
  const preview=await inspectBrowserBackup(file,password,signal,progress);
  await requireCurrentAccount(accountId,signal);
  return {file,preview,dispose:temp.dispose};
 }catch(error){await temp.dispose();throw error;}
}
export function backupCoverageText(manifest:UnifiedManifest){return manifest.missing.length?manifest.missing.join("; "):"All declared parts present";}
