import type {BusinessRequest} from "@/lib/business-request";
import type {DayPhoto} from "@/lib/day-memory";
const partSize=2*1024*1024;
function b64(bytes:Uint8Array){let binary="";for(let i=0;i<bytes.length;i+=8192)binary+=String.fromCharCode(...bytes.subarray(i,i+8192));return btoa(binary);}
async function photoAction<T>(request:BusinessRequest,eventId:number,body:Record<string,unknown>,basePath?:string):Promise<T>{
 const response=await request((basePath??"/api/important-dates/"+eventId+"/memories")+"?photo=1",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});
 if(!response.ok)throw new Error("Photo upload failed (HTTP "+response.status+")");
 return response.json() as Promise<T>;
}
export async function uploadMemoryOriginal(request:BusinessRequest,eventId:number,file:File,photo:DayPhoto,basePath?:string):Promise<DayPhoto>{
 const capability=await request(basePath?basePath+"?photoStorage=1":"/api/important-dates/"+eventId+"/memories?r2=1",{cache:"no-store"});
 if(!capability.ok)throw new Error("Could not check photo storage");
 const {enabled}=await capability.json();
 if(!enabled)return photo;
 file=await compatibleOriginal(file);
 if(!file.size||file.size>32*1024*1024)throw new Error("Photo exceeds 32 MB");
 const {id,url}=await photoAction<{id:string;url:string}>(request,eventId,{action:"start",mime:file.type},basePath);
 let uploaded=false;
 try{
  const destination=new URL(url);
  if(destination.protocol!=="https:"||! /^[a-f0-9]{32}\.r2\.cloudflarestorage\.com$/.test(destination.hostname))throw new Error("Invalid photo URL");
  uploaded=(await fetch(url,{method:"PUT",headers:{"Content-Type":file.type},body:file,credentials:"omit",redirect:"error",signal:AbortSignal.timeout(45000)})).ok;
 }catch{/* Native custom origins may not permit direct PUT; use bounded, authenticated parts. */}
 let parts=0;
 if(!uploaded){
  for(let i=0;i<file.size;i+=partSize){
   const bytes=new Uint8Array(await file.slice(i,i+partSize).arrayBuffer());
   await photoAction(request,eventId,{action:"part",id,index:parts++,data:b64(bytes)},basePath);
  }
 }
 return photoAction<DayPhoto>(request,eventId,{action:"finish",id,mime:file.type,size:file.size,parts,taken:photo.taken},basePath);
}
export async function viewMemoryOriginal(request:BusinessRequest,eventId:number,memoryId:number,index:number){
 const {url}=await photoAction<{url:string}>(request,eventId,{action:"view",memoryId,index});
 if(/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$/.test(url))return url;
 const target=new URL(url);
 if(target.protocol!=="https:"||! /^[a-f0-9]{32}\.r2\.cloudflarestorage\.com$/.test(target.hostname))throw new Error("Invalid photo URL");
 return url;
}


async function compatibleOriginal(file:File){
 if(["image/jpeg","image/png","image/webp"].includes(file.type))return file;
 // Safari can display some HEIC/HEIF photos that the server image decoder cannot.
 // Re-encode at full dimensions, not the small list-thumbnail size.
 const url=URL.createObjectURL(file),image=new Image();
 try{image.src=url;await image.decode();if(image.naturalWidth*image.naturalHeight>72_000_000)throw new Error("Photo dimensions exceed safe decoding limit");
 const canvas=document.createElement("canvas");canvas.width=image.naturalWidth;canvas.height=image.naturalHeight;
 const context=canvas.getContext("2d");if(!context)throw new Error("Could not decode photo");
 context.fillStyle="white";context.fillRect(0,0,canvas.width,canvas.height);context.drawImage(image,0,0);
 const blob=await new Promise<Blob|null>(resolve=>canvas.toBlob(resolve,"image/jpeg",.94));if(!blob)throw new Error("Could not convert photo");
 return new File([blob],"photo.jpg",{type:"image/jpeg"});
 }finally{URL.revokeObjectURL(url);}
}
