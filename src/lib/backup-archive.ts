import {createHash} from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import {Zip,ZipPassThrough,Unzip,UnzipInflate} from "fflate";
import {parseBackupDocument,type EvaOrbitBackup} from "./data-backup.ts";
import {businessAssetKey,collectBusinessAssets,describeBusinessAsset,type BusinessAssetReference,type BackupAvatarPreferences} from "./business-assets.ts";
import {detectAvatarImage,MAX_AVATAR_BYTES} from "./avatar.ts";

type ArchiveFile={path:string;bytes:number;sha256:string};
type ArchiveAsset=BusinessAssetReference & ArchiveFile;
export type BackupArchiveManifest={format:"evaorbit-backup-archive";archive_version:1;exported_at:string;data:ArchiveFile;assets:ArchiveAsset[];avatars?:BackupAvatarPreferences};
const digest=(data:Uint8Array)=>createHash("sha256").update(data).digest("hex");
const MAX_DATA_BYTES=128*1024*1024,MAX_MANIFEST_BYTES=16*1024*1024,MAX_TOTAL_BYTES=1024*1024*1024,MAX_FILES=20000;

/** Images remain original bytes; content hashes deduplicate files without losing bindings. */
export async function* generateBackupArchive(backup:EvaOrbitBackup,readAsset:(ref:BusinessAssetReference)=>Promise<Uint8Array>,avatars?:BackupAvatarPreferences){
  const refs=collectBusinessAssets(backup.resources,avatars),pending:Uint8Array[]=[],written=new Set<string>();
  const zip=new Zip((error,data)=>{if(error)throw error;pending.push(data);});
  let total=0,count=0;
  function add(name:string,bytes:Uint8Array){
    const limit=name==="data.json"?MAX_DATA_BYTES:name==="manifest.json"?MAX_MANIFEST_BYTES:MAX_AVATAR_BYTES;
    total+=bytes.length;
    if(bytes.length>limit||total>MAX_TOTAL_BYTES||++count>MAX_FILES)throw new Error("Backup exceeds the safe extraction limit");
    const file=new ZipPassThrough(name);zip.add(file);file.push(bytes,true);
  }
  const data=Buffer.from(JSON.stringify(backup));
  const manifest:BackupArchiveManifest={format:"evaorbit-backup-archive",archive_version:1,exported_at:backup.exported_at,data:{path:"data.json",bytes:data.length,sha256:digest(data)},assets:[],...(avatars?{avatars}:{})};
  add("data.json",data);while(pending.length)yield pending.shift()!;
  for(const ref of refs){
    const bytes=await readAsset(ref),description=describeBusinessAsset(ref);
    if(!bytes.length||bytes.length>MAX_AVATAR_BYTES||detectAvatarImage(bytes)?.mime!==description.mime)throw new Error(`Backup image is missing or invalid: ${businessAssetKey(ref)}`);
    const sha256=digest(bytes),name=`assets/${sha256}.${description.extension}`;
    if(!written.has(name)){add(name,bytes);written.add(name);while(pending.length)yield pending.shift()!;}
    manifest.assets.push({...ref,path:name,bytes:bytes.length,sha256});
  }
  add("manifest.json",Buffer.from(JSON.stringify(manifest)));
  zip.end();while(pending.length)yield pending.shift()!;
}

/** Extract only our known names, enforcing actual expanded sizes while streaming. */
export async function readBackupArchive(filename:string,directory:string){
  const files=new Map<string,ArchiveFile & {finished:boolean}>(),handles=new Set<number>();let total=0,count=0;
  const unzip=new Unzip(file=>{
    if(++count>MAX_FILES||files.has(file.name)||! /^(data\.json|manifest\.json|assets\/[a-f0-9]{64}\.(jpg|png|webp))$/.test(file.name))throw new Error("Invalid or duplicate archive entry");
    const target=path.join(directory,...file.name.split("/"));fs.mkdirSync(path.dirname(target),{recursive:true});
    const fd=fs.openSync(target,"wx",0o600),hash=createHash("sha256"),entry={path:file.name,bytes:0,sha256:"",finished:false};handles.add(fd);files.set(file.name,entry);
    const limit=file.name==="data.json"?MAX_DATA_BYTES:file.name==="manifest.json"?MAX_MANIFEST_BYTES:MAX_AVATAR_BYTES;
    file.ondata=(error,data,final)=>{
      if(error)throw error;
      entry.bytes+=data.length;total+=data.length;
      if(entry.bytes>limit||total>MAX_TOTAL_BYTES)throw new Error("Backup exceeds the safe extraction limit");
      hash.update(data);fs.writeFileSync(fd,data);
      if(final){fs.closeSync(fd);handles.delete(fd);entry.sha256=hash.digest("hex");entry.finished=true;}
    };
    file.start();
  });unzip.register(UnzipInflate);
  try{for await(const chunk of fs.createReadStream(filename,{highWaterMark:65536}))unzip.push(chunk);unzip.push(new Uint8Array(),true);}
  finally{for(const fd of handles)fs.closeSync(fd);}
  // A broken download must not be accepted just because some entries were readable.
  const fd=fs.openSync(filename,"r"),tail=Buffer.alloc(22),size=fs.fstatSync(fd).size;
  try{if(size<22||fs.readSync(fd,tail,0,22,size-22)!==22||tail.readUInt32LE(0)!==0x06054b50||tail.readUInt16LE(10)!==count)throw new Error("Backup ZIP is incomplete");}finally{fs.closeSync(fd);}
  if(!files.get("data.json")?.finished||!files.get("manifest.json")?.finished||[...files.values()].some(file=>!file.finished))throw new Error("Backup ZIP is incomplete");
  const manifest=JSON.parse(fs.readFileSync(path.join(directory,"manifest.json"),"utf8")) as BackupArchiveManifest;
  if(manifest?.format!=="evaorbit-backup-archive"||manifest.archive_version!==1||!Array.isArray(manifest.assets)||manifest.data?.path!=="data.json")throw new Error("Unsupported backup archive");
  const backup=parseBackupDocument(JSON.parse(fs.readFileSync(path.join(directory,"data.json"),"utf8")));
  if(manifest.exported_at!==backup.exported_at)throw new Error("Backup timestamps do not match");
  function verify(file:ArchiveFile){const actual=files.get(file.path);if(!actual||actual.bytes!==file.bytes||actual.sha256!==file.sha256)throw new Error(`Backup integrity check failed: ${file.path}`);}
  verify(manifest.data);
  const expected=new Map(collectBusinessAssets(backup.resources,manifest.avatars).map(ref=>[businessAssetKey(ref),ref]));
  const referenced=new Set(["data.json","manifest.json"]);
  const imageMimes=new Map<string,string|undefined>();
  for(const asset of manifest.assets){
    const key=businessAssetKey(asset),description=describeBusinessAsset(asset);
    if(!expected.delete(key)||asset.path!==`assets/${asset.sha256}.${description.extension}`)throw new Error("Image bindings do not match backup records");
    verify(asset);referenced.add(asset.path);
    if(!imageMimes.has(asset.path))imageMimes.set(asset.path,detectAvatarImage(fs.readFileSync(path.join(directory,asset.path)))?.mime);
    if(imageMimes.get(asset.path)!==description.mime)throw new Error("Backup contains invalid image bytes");
  }
  if(expected.size||referenced.size!==files.size)throw new Error("Backup images are missing or unexpected");
  return {backup,manifest};
}
