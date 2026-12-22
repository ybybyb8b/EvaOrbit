import {detectAvatarImage} from "./avatar.ts";
import type {SupabaseClient} from "@supabase/supabase-js";
import {configuredR2Store,ownedR2Key,r2Digest,r2ImageMime,type R2ImageMime} from "./r2-store.ts";

const buckets=["avatars","tracker-icons","media-covers"] as const;
export function managedObjectKey(userId:string,bucket:string,path:string){
 if(!buckets.some(x=>x===bucket)||!path.startsWith(userId+"/"))throw new Error("Invalid managed image account or bucket");
 return ownedR2Key(userId,"managed/"+bucket+"/"+path.slice(userId.length+1));
}
/** Identical user-scoped object paths; only fall back for missing R2 objects,
 * not network failures. The legacy provider remains readable during migration. */
export function managedImageStorage(client:SupabaseClient,userId:string,bucket:string){
 const legacy=client.storage.from(bucket);
 const r2=configuredR2Store();
 const key=(name:string)=>managedObjectKey(userId,bucket,name);
 return {
  async download(name:string){
   if(r2){const object=await r2.read(key(name));if(object)return {data:new Blob([object.bytes],{type:object.mime}),error:null};}
   return legacy.download(name);
  },
  async upload(name:string,bytes:Uint8Array,options:{contentType:string;upsert:boolean;cacheControl:string}){
   if(!r2)return legacy.upload(name,bytes,options);
   if(!r2ImageMime(options.contentType))throw new Error("Invalid managed image type");
   if(!options.upsert&&await r2.head(key(name)))throw new Error("R2 image already exists");
   await r2.putVerified(key(name),bytes,options.contentType);
   return {data:{path:name},error:null};
  },
  async remove(names:string[]){
   // Ordinary user-initiated image deletion: remove the legacy copy first,
   // so a failed R2 deletion cannot resurrect an old file via fallback.
   const result=await legacy.remove(names);
   if(result.error)throw new Error("Legacy managed image deletion failed");
   if(r2)for(const name of names)await r2.remove(key(name));
   return result;
  },
 };
}
export async function copyManagedImage(client:SupabaseClient,userId:string,bucket:string,name:string){
 const r2=configuredR2Store();if(!r2)throw new Error("R2 has not been configured");
 const key=managedObjectKey(userId,bucket,name);
 const {data,error}=await client.storage.from(bucket).download(name);
 if(error||!data)throw new Error("Legacy file missing");
 const bytes=new Uint8Array(await data.arrayBuffer()),mime=detectAvatarImage(bytes)?.mime as R2ImageMime;
 if(!r2ImageMime(mime))throw new Error("Unsupported legacy image");
 const current=await r2.read(key);
 if(current){
  if(r2Digest(current.bytes)!==r2Digest(bytes))return {status:"different" as const,bytes:bytes.byteLength};
  return {status:"already-copied" as const,bytes:bytes.byteLength};
 }
 await r2.putVerified(key,bytes,mime);
 return {status:"copied" as const,bytes:bytes.byteLength};
}
