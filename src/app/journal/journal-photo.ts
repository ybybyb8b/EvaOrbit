import type {BusinessRequest} from "@/lib/business-request";
import type {DayPhoto} from "@/lib/day-memory";
import {uploadMemoryOriginal} from "@/app/days/memory-r2-upload";
export function uploadJournalPhoto(request:BusinessRequest,file:File,photo:DayPhoto){return uploadMemoryOriginal(request,0,file,photo,"/api/journal");}
export async function viewJournalPhoto(request:BusinessRequest,id:number,index:number){
 const response=await request("/api/journal?photo=1",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"view",id,index})});
 if(!response.ok)throw new Error("Original unavailable");
 const {url}=await response.json();if(typeof url!=="string")throw new Error("Invalid photo link");
 if(/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$/.test(url))return url;
 const target=new URL(url);if(target.protocol!=="https:"||! /^[a-f0-9]{32}\.r2\.cloudflarestorage\.com$/.test(target.hostname))throw new Error("Invalid photo link");return url;
}
