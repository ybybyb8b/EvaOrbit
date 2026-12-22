import {createSupabaseServerClient} from "@/lib/supabase/server";
import {allowedEmail,usesSupabase} from "@/lib/config";
import {configuredR2Store,r2Digest} from "@/lib/r2-store";
import {copyManagedImage,managedObjectKey} from "@/lib/managed-image-storage";
import {saveDayR2Bytes,storeDayBackground} from "@/lib/day-r2-assets";
import {parseDayAsset} from "@/lib/day-r2-ref";
import {apiError} from "@/lib/api";
import {HttpError} from "@/lib/errors";
import {ValidationError} from "@/lib/validation";

export const runtime="nodejs";
export const dynamic="force-dynamic";
export const maxDuration=300;
const hash=(value:unknown)=>r2Digest(Buffer.from(JSON.stringify(value)));
async function context(){
 if(!usesSupabase()||!configuredR2Store())throw new HttpError("R2 is not configured",503);
 const client=await createSupabaseServerClient(),{data,error}=await client.auth.getClaims();
 const userId=typeof data?.claims?.sub==="string"?data.claims.sub:"",email=typeof data?.claims?.email==="string"?data.claims.email.toLowerCase():"";
 if(error||!userId||!allowedEmail()||email!==allowedEmail())throw new HttpError("Migration access denied",403);
 return {client,userId};
}
async function inventory(){
 const {client,userId}=await context(),{data,error}=await client.rpc("eo_backup_snapshot");
 if(error||!data||data.account_id!==userId||data.unknown_storage_buckets?.length)throw new Error("Cannot inventory source images");
 const memories=(data.resources.day_memories??[]).flatMap((row:{id:number;payload:{photos?:{image:string}[]}})=>row.payload.photos?.some(photo=>!parseDayAsset(photo.image))?[{id:row.id,hash:hash(row.payload),photos:row.payload.photos.length}]:[]);
 const backgrounds=(data.resources.important_dates??[]).flatMap((row:{id:number;background_image?:string})=>row.background_image&&!parseDayAsset(row.background_image)?[{id:row.id,hash:hash(row.background_image)}]:[]);
 const files=(data.storage??[]).filter((f:{metadata?:{mimetype?:string}})=>/^image\/(jpeg|png|webp)$/.test(f.metadata?.mimetype??"")).map((f:{bucket:string;name:string})=>{managedObjectKey(userId,f.bucket,f.name);return {bucket:f.bucket,name:f.name};});
 return {memories,backgrounds,files};
}
export async function GET(){try{return Response.json(await inventory(),{headers:{"Cache-Control":"no-store"}});}catch(error){return apiError(error);}}
export async function POST(request:Request){
 try{
  const {client,userId}=await context(),body=await request.json();
  if(body.action==="copy-file"||body.action==="clear-file"){
   if(typeof body.bucket!=="string"||typeof body.name!=="string")throw new ValidationError("Invalid source file");
   const key=managedObjectKey(userId,body.bucket,body.name);
   if(body.action==="copy-file")return Response.json(await copyManagedImage(client,userId,body.bucket,body.name));
   // Never remove a file that changed or has no verified identical R2 copy.
   const {data,error}=await client.storage.from(body.bucket).download(body.name);
   if(error||!data)throw new Error("Source file missing");
   const bytes=new Uint8Array(await data.arrayBuffer()),target=await configuredR2Store()!.read(key);
   if(body.confirmHash!==r2Digest(bytes)||!target||r2Digest(target.bytes)!==body.confirmHash)throw new HttpError("Source or copy has changed; no file removed",409);
   const removed=await client.storage.from(body.bucket).remove([body.name]);if(removed.error)throw new Error("Could not clear source file");
   return Response.json({status:"cleared",bytes:bytes.length});
  }
  if(body.action==="verify-file"){
   const key=managedObjectKey(userId,body.bucket,body.name),{data,error}=await client.storage.from(body.bucket).download(body.name);
   if(error||!data)throw new Error("Source file missing");
   const bytes=new Uint8Array(await data.arrayBuffer()),target=await configuredR2Store()!.read(key);
   return Response.json({matches:Boolean(target&&r2Digest(target.bytes)===r2Digest(bytes)),hash:r2Digest(bytes),bytes:bytes.length});
  }
  const id=Number(body.id);if(!Number.isSafeInteger(id)||id<=0||typeof body.hash!=="string")throw new ValidationError("Invalid migration record");
  if(body.action==="move-memory"){
   const {data,error}=await client.from("day_memories").select("payload").eq("user_id",userId).eq("id",id).single();
   if(error||!data||hash(data.payload)!==body.hash)throw new HttpError("Memory changed; no rows written",409);
   const photos=[];
   for(const photo of data.payload.photos??[]){
    if(parseDayAsset(photo.image)){photos.push(photo);continue;}
    const match=/^data:image\/(?:jpeg|png|webp);base64,([A-Za-z0-9+/]+=*)$/.exec(photo.image);
    if(!match)throw new Error("Unsupported legacy memory photo");
    const saved=await saveDayR2Bytes(userId,Buffer.from(match[1],"base64"),photo.taken??null);
    photos.push({...photo,image:saved.asset});
   }
   const updated={...data.payload,photos};
   const {data:written,error:writeError}=await client.rpc("migrate_day_memory_r2",{p_id:id,p_previous:data.payload,p_next:updated});
   if(writeError||!written)throw new HttpError("Memory changed; no rows written",409);
   return Response.json({status:"moved",photos:photos.length});
  }
  if(body.action==="move-background"){
   const {data,error}=await client.from("important_dates").select("background_image").eq("user_id",userId).eq("id",id).single();
   if(error||!data?.background_image||hash(data.background_image)!==body.hash)throw new HttpError("Date changed; no rows written",409);
   const asset=await storeDayBackground(userId,data.background_image);
   const {data:written,error:writeError}=await client.rpc("migrate_day_background_r2",{p_id:id,p_previous:data.background_image,p_next:asset});
   if(writeError||!written)throw new HttpError("Date changed; no rows written",409);
   return Response.json({status:"moved"});
  }
  throw new ValidationError("Unknown migration action");
 }catch(error){return apiError(error);}
}
