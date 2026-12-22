import assert from "node:assert/strict";
import test from "node:test";
import fs from "node:fs/promises";
import syncFs from "node:fs";
import path from "node:path";
import {tmpdir} from "node:os";
import {zipSync,unzipSync} from "fflate";
import {generateBackupArchive,readBackupArchive} from "./backup-archive.ts";
import {collectBusinessAssets} from "./business-assets.ts";
import {BACKUP_VERSION,BACKUP_SCHEMA_VERSION,emptyBackupResources,type EvaOrbitBackup} from "./data-backup.ts";
import {installBackupAssets} from "./restore-backup-assets.ts";
import {verifyBusinessArchive} from "./backup-archive-verify.ts";

const png=Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a6hUAAAAASUVORK5CYII=","base64");
function fixture():EvaOrbitBackup{
 const resources=emptyBackupResources(),key="10000000-0000-4000-8000-000000000001.png";
 resources.trackers=[{id:1,icon_type:"image",icon_value:"png"}];resources.pets=[{id:2,avatar_url:"/api/cats/pets/2/avatar?type=png&v=1"}];
 resources.relation_people=[{id:3,photo_path:"/api/relations/people/3/photo?type=png&v=1"}];resources.media_items=[{id:4,cover_url:"/api/media/4/cover?type=png&v=1"}];
 resources.subscriptions=[{id:5,icon_path:key}];resources.software_library=[{id:6,icon_path:key}];
 resources.important_dates=[{id:7,background_image:`data:image/png;base64,${png.toString("base64")}`}];
 return {backup_version:BACKUP_VERSION,exported_at:"2026-12-03T00:00:00Z",schema:{supabase_migration:BACKUP_SCHEMA_VERSION},source:{backend:"supabase"},resources};
}
async function bytes(backup:EvaOrbitBackup){const chunks=[];for await(const chunk of generateBackupArchive(backup,async()=>png))chunks.push(chunk);return Buffer.concat(chunks);}

test("image archive preserves all six upload types and inline images, with original-byte deduplication",async(context)=>{
 const dir=await fs.mkdtemp(path.join(tmpdir(),"eo-backup-archive-"));
 try{
  const backup=fixture(),archive=await bytes(backup),filename=path.join(dir,"backup.zip");await fs.writeFile(filename,archive);
  const readFile = syncFs.readFileSync;
  const reads: string[] = [];
  const spy = context.mock.method(syncFs, "readFileSync", (...args: Parameters<typeof syncFs.readFileSync>) => {
    reads.push(String(args[0]));
    return readFile(...args);
  });
  const result=await readBackupArchive(filename,path.join(dir,"unpacked"));
  spy.mock.restore();
  assert.equal(reads.filter(file=>path.dirname(file)===path.join(dir,"unpacked","assets")).length,1);
  assert.deepEqual(result.backup,backup);assert.equal(result.manifest.assets.length,6);assert.equal(new Set(result.manifest.assets.map(a=>a.path)).size,1);
  assert.deepEqual(await fs.readFile(path.join(dir,"unpacked",result.manifest.assets[0].path)),png);
  for(const asset of result.manifest.assets)assert.equal(asset.bytes,png.length);
 }finally{await fs.rm(dir,{recursive:true,force:true});}
});

test("corrupt, incomplete, missing, foreign-path and mismatched image archives are refused",async()=>{
 const dir=await fs.mkdtemp(path.join(tmpdir(),"eo-backup-invalid-"));
 try{
  const archive=await bytes(fixture()),original=unzipSync(archive),name=Object.keys(original).find(name=>name.startsWith("assets/"))!;
  const cases:Uint8Array[]=[archive.subarray(0,archive.length-8)];
  for(const alter of [(files:Record<string,Uint8Array>)=>{files[name]=new Uint8Array([1,2,3]);},(files:Record<string,Uint8Array>)=>{delete files[name];},(files:Record<string,Uint8Array>)=>{files["../outside.png"]=png;},(files:Record<string,Uint8Array>)=>{const manifest=JSON.parse(Buffer.from(files["manifest.json"]).toString());manifest.assets[0].id=99;files["manifest.json"]=Buffer.from(JSON.stringify(manifest));}]){const files={...original};alter(files);cases.push(zipSync(files));}
  for(let i=0;i<cases.length;i++){const filename=path.join(dir,`${i}.zip`);await fs.writeFile(filename,cases[i]);await assert.rejects(readBackupArchive(filename,path.join(dir,`case-${i}`)));}
  // A repeated physical image still needs every logical binding checked.
  for (const field of ["bytes", "sha256", "id"] as const) {
    const files = {...original};
    const manifest = JSON.parse(Buffer.from(files["manifest.json"]).toString());
    manifest.assets.at(-1)[field] = field === "sha256" ? "0".repeat(64) : 999;
    files["manifest.json"] = Buffer.from(JSON.stringify(manifest));
    const filename = path.join(dir,field+".zip");
    await fs.writeFile(filename,zipSync(files));
    await assert.rejects(readBackupArchive(filename,path.join(dir,field)));
  }
  const missing=generateBackupArchive(fixture(),async()=>new Uint8Array());await assert.rejects(async()=>{for await(const chunk of missing)void chunk;},/missing or invalid/);
  const unsafe=fixture();unsafe.resources.media_items[0].cover_url="https://example.invalid/private.png";assert.throws(()=>collectBusinessAssets(unsafe.resources),/not an owned upload/);
 }finally{await fs.rm(dir,{recursive:true,force:true});}
});

test("archive v2 preserves orphan managed files, nested attachments and exact Storage paths independently of original Storage",async()=>{
 const dir=await fs.mkdtemp(path.join(tmpdir(),"eo-backup-files-"));
 try{
  const backup=fixture(),attachment=zipSync({"nested.txt":new TextEncoder().encode("original attachment")}),chunks:Uint8Array[]=[];
  const files=[{bucket:"avatars",objectPath:"history/original.zip",mime:"application/zip"},{bucket:"avatars",objectPath:"history/same.zip",mime:"application/zip"}];
  for await(const chunk of generateBackupArchive(backup,async()=>png,undefined,undefined,{files,read:async()=>attachment}))chunks.push(chunk);
  const archive=Buffer.concat(chunks),filename=path.join(dir,"backup.zip");await fs.writeFile(filename,archive);
  const result=await readBackupArchive(filename,path.join(dir,"staging"));assert.equal(result.manifest.archive_version,2);assert.equal(result.manifest.storedFiles?.length,2);assert.equal(new Set(result.manifest.storedFiles?.map(ref=>ref.path)).size,1);
  await verifyBusinessArchive(new Blob([archive]).stream());
  installBackupAssets(result.manifest,path.join(dir,"staging"),path.join(dir,"new-assets"));
  assert.deepEqual(await fs.readFile(path.join(dir,"new-assets/storage/avatars/history/original.zip")),Buffer.from(attachment));
  const unsafe=generateBackupArchive(backup,async()=>png,undefined,undefined,{files:[{...files[0],objectPath:"../other/private.zip"}],read:async()=>attachment});await assert.rejects(async()=>{for await(const chunk of unsafe)void chunk;},/Storage object/);
 }finally{await fs.rm(dir,{recursive:true,force:true});}
});

test("R2 Days archive requires associated original and thumbnail and restores both",async()=>{
 const dir=await fs.mkdtemp(path.join(tmpdir(),"eo-backup-r2-"));
 try{
  const {r2Digest}=await import("./r2-store.ts"),{collectDayAssetFiles}=await import("./day-r2-ref.ts");
  const backup=fixture(),asset="r2-day:"+r2Digest(png)+".png";
  backup.resources.important_dates[0].background_image=asset;
  backup.resources.day_memories=[{id:8,payload:{photos:[{image:asset,taken:null}]}}];
  const refs=collectDayAssetFiles(backup.resources),chunks:Uint8Array[]=[];
  for await(const chunk of generateBackupArchive(backup,async()=>png,undefined,undefined,{files:refs,read:async()=>png}))chunks.push(chunk);
  const archive=Buffer.concat(chunks),filename=path.join(dir,"r2.zip");await fs.writeFile(filename,archive);
  const result=await readBackupArchive(filename,path.join(dir,"unpack"));await verifyBusinessArchive(new Blob([archive]).stream());
  assert.equal(result.manifest.storedFiles?.length,2);
  installBackupAssets(result.manifest,path.join(dir,"unpack"),path.join(dir,"restore"));
  assert.deepEqual(await fs.readFile(path.join(dir,"restore","storage","r2-days",refs[0].objectPath)),png);
  await assert.rejects(async()=>{for await(const chunk of generateBackupArchive(backup,async()=>png,undefined,undefined,{files:refs.slice(1),read:async()=>png}))void chunk;},/incomplete/);
 }finally{await fs.rm(dir,{recursive:true,force:true});}
});
