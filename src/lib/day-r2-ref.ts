import type {BackupResources} from "./data-backup.ts";
const mimeByExtension={jpg:"image/jpeg",png:"image/png",webp:"image/webp"} as const;
type Extension=keyof typeof mimeByExtension;
export function parseDayAsset(value:unknown){
 if(typeof value!=="string")return null;
 const match=/^r2-day:([a-f0-9]{64})\.(jpg|png|webp)$/.exec(value);
 return match?{hash:match[1],extension:match[2] as Extension,mime:mimeByExtension[match[2] as Extension]}:null;
}
export function dayAssetPaths(asset:string){
 const info=parseDayAsset(asset);if(!info)throw new Error("Invalid Days photo reference");
 return {original:"days/"+info.hash+"."+info.extension,thumb:"days/"+info.hash+".thumb.jpg",mime:info.mime,hash:info.hash};
}
export function collectDayAssetFiles(resources:BackupResources){
 const files=new Map<string,{bucket:string;objectPath:string;mime:string}>();
 for(const row of resources.day_memories??[]){
  const payload=typeof row.payload==="string"?JSON.parse(row.payload):row.payload;
  for(const photo of (payload as {photos?:{image?:string}[]}|null)?.photos??[]){
   if(!parseDayAsset(photo.image))continue;
   const paths=dayAssetPaths(photo.image!);
   files.set(paths.original,{bucket:"r2-days",objectPath:paths.original,mime:paths.mime});
   files.set(paths.thumb,{bucket:"r2-days",objectPath:paths.thumb,mime:"image/jpeg"});
  }
 }
 for(const row of resources.important_dates??[]){
  if(!parseDayAsset(row.background_image))continue;
  const paths=dayAssetPaths(String(row.background_image));
  files.set(paths.original,{bucket:"r2-days",objectPath:paths.original,mime:paths.mime});
  files.set(paths.thumb,{bucket:"r2-days",objectPath:paths.thumb,mime:"image/jpeg"});
 }
 for(const row of resources.daily_journal_entries??[]){
  const payload=typeof row.journal_payload==="string"?JSON.parse(row.journal_payload):row.journal_payload;
  for(const block of (payload as {blocks?:{kind:string;photo?:{image?:string}}[]}|null)?.blocks??[]){
   if(block.kind!=="photo"||!parseDayAsset(block.photo?.image))continue;const paths=dayAssetPaths(String(block.photo?.image));
   files.set(paths.original,{bucket:"r2-days",objectPath:paths.original,mime:paths.mime});files.set(paths.thumb,{bucket:"r2-days",objectPath:paths.thumb,mime:"image/jpeg"});
  }
 }
 return [...files.values()];
}
export function validateDayAssetFiles(resources:BackupResources,files:readonly {bucket:string;objectPath:string;mime:string;sha256:string}[]){
 const expected=new Map(collectDayAssetFiles(resources).map(item=>[item.objectPath,item.mime]));
 for(const file of files){
  if(file.bucket!=="r2-days")continue;
  if(expected.get(file.objectPath)!==file.mime)throw new Error("Invalid Days photo backup binding");
  if(!file.objectPath.endsWith(".thumb.jpg")&&file.sha256!==file.objectPath.split("/")[1].split(".")[0])throw new Error("Days original hash mismatch");
  expected.delete(file.objectPath);
 }
 if(expected.size)throw new Error("Days photo backup is incomplete");
}
