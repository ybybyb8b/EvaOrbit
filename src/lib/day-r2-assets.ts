import sharp from "sharp";
import {configuredR2Store,ownedR2Key,r2ImageMime,r2Digest,stagedImageKey,MAX_R2_IMAGE_BYTES,type R2ImageMime} from "./r2-store.ts";
import {validMemoryDate,type DayPhoto} from "./day-memory.ts";
const prefix="r2-day:";
const mimeByExtension={jpg:"image/jpeg",png:"image/png",webp:"image/webp"} as const;

const imagePrefix="data:image/jpeg;base64,";
export const DAY_R2_PART_BYTES=2*1024*1024;
export {parseDayAsset,dayAssetPaths} from "./day-r2-ref.ts";
import {dayAssetPaths} from "./day-r2-ref.ts";
function store(){const result=configuredR2Store();if(!result)throw new Error("R2 is not configured");return result;}
function stageKey(account:string,id:string){if(!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(id))throw new Error("Invalid photo upload");return "staging/"+ownedR2Key(account,id);}
function partKey(account:string,id:string,index:number){if(!Number.isInteger(index)||index<0||index>=MAX_R2_IMAGE_BYTES/DAY_R2_PART_BYTES)throw new Error("Invalid photo part");return stageKey(account,id)+"/"+index;}
function checkedMime(mime:unknown):R2ImageMime{if(!r2ImageMime(mime)||!Object.values(mimeByExtension).some(value=>value===mime))throw new Error("Choose JPEG, PNG or WebP");return mime;}
export async function startDayUpload(account:string,mime:unknown){
 const key=stagedImageKey(account),type=checkedMime(mime);
 return {id:key.split("/").at(-1)!,url:await store().signUpload(key,type)};
}
export async function uploadDayPart(account:string,id:string,index:number,data:string){
 if(typeof data!=="string"||data.length>Math.ceil(DAY_R2_PART_BYTES/3)*4||! /^[A-Za-z0-9+/]+=*$/.test(data))throw new Error("Invalid photo part");
 const bytes=Buffer.from(data,"base64");if(!bytes.length||bytes.length>DAY_R2_PART_BYTES)throw new Error("Invalid photo part size");
 // Parts are pieces of an image; the final file is fully decoded and verified.
 await store().putVerified(partKey(account,id,index),bytes,"image/jpeg");
}
export async function saveDayR2Bytes(account:string,bytes:Uint8Array,taken:string|null):Promise<DayPhoto>{
 if((taken!==null&&!validMemoryDate(taken))||!bytes.length||bytes.length>MAX_R2_IMAGE_BYTES)throw new Error("Invalid photo");
 const image=sharp(bytes,{failOn:"error",limitInputPixels:72_000_000}),metadata=await image.metadata();
 const ext=metadata.format==="jpeg"?"jpg":metadata.format==="png"?"png":metadata.format==="webp"?"webp":null;
 if(!ext||!metadata.width||!metadata.height)throw new Error("Unsupported photo");
 const hash=r2Digest(bytes),asset=prefix+hash+"."+ext,paths=dayAssetPaths(asset),r2=store();
 // Full decode of the original, but retain its bytes and generate a distinct preview.
 const thumb=await image.rotate().resize({width:480,height:480,fit:"inside",withoutEnlargement:true}).jpeg({quality:76}).toBuffer();
 const originalKey=ownedR2Key(account,paths.original);
 await Promise.all([r2.putVerified(originalKey,bytes,paths.mime),r2.putVerified(ownedR2Key(account,paths.thumb),thumb,"image/jpeg")]);
 return {image:imagePrefix+thumb.toString("base64"),asset,taken};
}
export async function finishDayUpload(account:string,id:string,mime:unknown,size:number,parts:number,taken:string|null){
 checkedMime(mime);
 if(!Number.isSafeInteger(size)||size<1||size>MAX_R2_IMAGE_BYTES||!Number.isInteger(parts)||parts<0||parts>MAX_R2_IMAGE_BYTES/DAY_R2_PART_BYTES)throw new Error("Invalid upload size");
 const r2=store(),key=stageKey(account,id),keys=parts?Array.from({length:parts},(_,i)=>partKey(account,id,i)):[key];
 let length=0;const chunks:Uint8Array[]=[];
 for(let i=0;i<keys.length;i+=4){const batch=await Promise.all(keys.slice(i,i+4).map(name=>r2.read(name,parts?DAY_R2_PART_BYTES:MAX_R2_IMAGE_BYTES)));for(const object of batch){if(!object)throw new Error("Photo upload is incomplete");length+=object.bytes.length;if(length>size)throw new Error("Photo size mismatch");chunks.push(object.bytes);}}
 if(length!==size)throw new Error("Photo size mismatch");
 const result=await saveDayR2Bytes(account,Buffer.concat(chunks),taken);
 // Staging files only, no previously linked permanent file is removed.
 const cleanup=[...new Set([...keys,key])];for(let i=0;i<cleanup.length;i+=4)await Promise.all(cleanup.slice(i,i+4).map(name=>r2.remove(name).catch(()=>{})));
 return result;
}
export async function validateDayAsset(account:string,asset:string,taken:string|null):Promise<DayPhoto>{
 const paths=dayAssetPaths(asset);
 if(taken!==null&&!validMemoryDate(taken))throw new Error("Invalid photo date");
 const r2=store();
 const [original,thumb]=await Promise.all([r2.head(ownedR2Key(account,paths.original)),r2.head(ownedR2Key(account,paths.thumb))]);
 if(!original||original.mime!==paths.mime||!thumb||thumb.mime!=="image/jpeg")throw new Error("Photo not found");
 return {image:asset,taken};
}
export async function readDayPreview(account:string,photo:DayPhoto):Promise<DayPhoto>{
 const paths=dayAssetPaths(photo.image),r2=store(),thumb=await r2.read(ownedR2Key(account,paths.thumb),1_000_000);
 if(!thumb||thumb.mime!=="image/jpeg")throw new Error("Photo preview not found");
 return {image:imagePrefix+thumb.bytes.toString("base64"),asset:photo.image,taken:photo.taken};
}
export async function signDayOriginal(account:string,asset:string){const paths=dayAssetPaths(asset);return store().signRead(ownedR2Key(account,paths.original));}

// Existing backgrounds are already validated data URLs. Moving them preserves exact bytes.
export async function storeDayBackground(account:string,image:string){
 const parsed=/^data:image\/(?:jpeg|png|webp);base64,([A-Za-z0-9+/]+=*)$/.exec(image);
 if(!parsed)throw new Error("Invalid background photo");
 const saved=await saveDayR2Bytes(account,Buffer.from(parsed[1],"base64"),null);
 return saved.asset!;
}
export async function readDayBackground(account:string,asset:string){
 const paths=dayAssetPaths(asset),original=await store().read(ownedR2Key(account,paths.original));
 if(!original||r2Digest(original.bytes)!==paths.hash||original.mime!==paths.mime)throw new Error("Background photo missing or invalid");
 return "data:"+paths.mime+";base64,"+original.bytes.toString("base64");
}

async function readRestoredDayFile(asset:string,preview:boolean){
 const {readFile}=await import("node:fs/promises"),path=await import("node:path"),paths=dayAssetPaths(asset);
 const directory=process.env.EVAORBIT_RESTORED_FILES_DIR;
 if(!directory)throw new Error("Local restored photo directory unavailable");
 const bytes=await readFile(path.resolve(directory,"r2-days",preview?paths.thumb:paths.original));
 const mime=preview?"image/jpeg":paths.mime;
 if(!preview&&r2Digest(bytes)!==paths.hash)throw new Error("Restored original hash mismatch");
 return {bytes,mime};
}
export async function readRestoredDayOriginal(asset:string){const v=await readRestoredDayFile(asset,false);return "data:"+v.mime+";base64,"+v.bytes.toString("base64");}
export async function readRestoredDayPreview(photo:DayPhoto):Promise<DayPhoto>{const v=await readRestoredDayFile(photo.image,true);return {image:imagePrefix+v.bytes.toString("base64"),asset:photo.image,taken:photo.taken};}
