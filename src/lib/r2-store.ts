import {AwsClient} from "aws4fetch";
import {createHash, randomUUID} from "node:crypto";

export type R2Config={endpoint:string;bucket:string;accessKeyId:string;secretAccessKey:string};
export const MAX_R2_IMAGE_BYTES=32*1024*1024;
export const R2_IMAGE_MIMES=["image/jpeg","image/png","image/webp","image/heic","image/heif"] as const;
export type R2ImageMime=typeof R2_IMAGE_MIMES[number];
export function r2Config(env:Record<string,string|undefined>=process.env):R2Config|null{
 const values=[env.R2_ENDPOINT,env.R2_BUCKET,env.R2_ACCESS_KEY_ID,env.R2_SECRET_ACCESS_KEY].map(v=>v?.trim()??"");
 if(values.every(v=>!v))return null;
 if(values.some(v=>!v))throw new Error("R2 is incompletely configured");
 const [endpoint,bucket,accessKeyId,secretAccessKey]=values;
 const url=new URL(endpoint);
 if(url.protocol!=="https:"||!/^([a-f0-9]{32})\.r2\.cloudflarestorage\.com$/.test(url.hostname)||url.href!==url.origin+"/"||! /^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(bucket))throw new Error("Invalid R2 endpoint or bucket");
 return {endpoint:url.origin,bucket,accessKeyId,secretAccessKey};
}
export function r2Digest(bytes:Uint8Array){return createHash("sha256").update(bytes).digest("hex");}
function safePath(key:string){
 if(!key||key.length>1024||key.split("/").some(part=>!part||part==="."||part===".."||! /^(?:[A-Za-z0-9_.-]+)$/.test(part)))throw new Error("Invalid R2 object key");
 return key.split("/").map(encodeURIComponent).join("/");
}
export function ownedR2Key(accountId:string,relative:string){
 if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(accountId))throw new Error("Invalid R2 account");
 return safePath(accountId+"/"+relative);
}
export function stagedImageKey(accountId:string){return "staging/"+ownedR2Key(accountId,randomUUID());}
export function immutableImageKey(accountId:string,bytes:Uint8Array){return ownedR2Key(accountId,"images/"+r2Digest(bytes));}
export function r2ImageMime(mime:unknown):mime is R2ImageMime{return (R2_IMAGE_MIMES as readonly unknown[]).includes(mime);}

export function createR2Store(config:R2Config,transport:typeof fetch=fetch){
 const signer=new AwsClient({accessKeyId:config.accessKeyId,secretAccessKey:config.secretAccessKey,service:"s3",region:"auto",retries:0});
 function url(key:string){return config.endpoint+"/"+encodeURIComponent(config.bucket)+"/"+safePath(key);}
 async function request(key:string,method:string,init:RequestInit={}){
  const signed=await signer.sign(url(key),{...init,method,redirect:"error",cache:"no-store",signal:init.signal??AbortSignal.timeout(45000)});
  const result=await transport(signed);
  if(result.status===404&&(method==="HEAD"||method==="GET"))return null;
  if(!result.ok)throw new Error("R2 "+method+" failed ("+result.status+")");
  return result;
 }
 async function head(key:string){const r=await request(key,"HEAD");if(!r)return null;const size=Number(r.headers.get("content-length"));if(!Number.isSafeInteger(size)||size<1)throw new Error("Invalid R2 object size");return {size,mime:r.headers.get("content-type")??""};}
 async function read(key:string,maxBytes=MAX_R2_IMAGE_BYTES){
  // GET already includes object length and type. Avoid an extra network round trip for every read.
  const r=await request(key,"GET");if(!r)return null;
  const meta={size:Number(r.headers.get("content-length")),mime:r.headers.get("content-type")??""};
  if(!Number.isSafeInteger(meta.size)||meta.size<1||meta.size>maxBytes){await r.body?.cancel().catch(()=>{});throw new Error("Invalid or oversized R2 object");}
  const reader=r.body?.getReader();if(!reader)throw new Error("R2 object is empty");
  let count=0;const chunks:Uint8Array[]=[];
  try{for(;;){const next=await reader.read();if(next.done)break;count+=next.value.length;if(count>maxBytes)throw new Error("R2 object exceeds size limit");chunks.push(next.value);}}finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
  if(count!==meta.size)throw new Error("R2 length mismatch");
  return {bytes:Buffer.concat(chunks),mime:meta.mime};
 }
 async function putVerified(key:string,bytes:Uint8Array,mime:R2ImageMime){
  if(!r2ImageMime(mime)||!bytes.length||bytes.length>MAX_R2_IMAGE_BYTES)throw new Error("Invalid R2 image");
  // R2 requires a known length; a signed Request body can otherwise be streamed as chunked.
  await request(key,"PUT",{headers:{"Content-Type":mime,"Content-Length":String(bytes.byteLength),"X-Amz-Content-Sha256":r2Digest(bytes)},body:Buffer.from(bytes)});
  const stored=await read(key,bytes.length);
  if(!stored||stored.mime!==mime||r2Digest(stored.bytes)!==r2Digest(bytes))throw new Error("R2 verification failed");
 }
 async function sign(key:string,method:"GET"|"PUT",mime?:R2ImageMime){
  if(method==="PUT"&&(!r2ImageMime(mime)||! /^staging\/[a-f0-9-]{36}\/[a-f0-9-]{36}$/.test(key)))throw new Error("Only staging images may be uploaded directly");
  const signed=await signer.sign(url(key)+"?X-Amz-Expires="+(method==="PUT"?300:120),{method,headers:mime?{"Content-Type":mime}:{},aws:{signQuery:true,allHeaders:true}});
  return signed.url;
 }
 return {head,read,putVerified,signRead:(key:string)=>sign(key,"GET"),signUpload:(key:string,mime:R2ImageMime)=>sign(key,"PUT",mime),remove:async(key:string)=>{await request(key,"DELETE");}};
}
export function configuredR2Store(){const config=r2Config();return config?createR2Store(config):null;}
