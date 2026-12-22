import assert from "node:assert/strict";
import {test} from "node:test";
import sharp from "sharp";
import {r2Digest} from "./r2-store.ts";
import {saveDayR2Bytes,readDayPreview,validateDayAsset,startDayUpload,uploadDayPart,finishDayUpload,signDayOriginal,storeDayBackground,readDayBackground} from "./day-r2-assets.ts";
import {collectDayAssetFiles,validateDayAssetFiles,dayAssetPaths} from "./day-r2-ref.ts";
import {emptyBackupResources} from "./data-backup.ts";
const account="00000000-0000-4000-8000-000000000001";
test("R2 day photos retain original, separate preview, old records remain valid and backup bindings are complete",async()=>{
 const oldFetch=globalThis.fetch;
 const objects=new Map<string,{bytes:Uint8Array<ArrayBuffer>;mime:string}>();let inFlight=0,peak=0;
 const env={R2_ENDPOINT:"https://0123456789abcdef0123456789abcdef.r2.cloudflarestorage.com",R2_BUCKET:"evaorbit-assets",R2_ACCESS_KEY_ID:"test",R2_SECRET_ACCESS_KEY:"test-only"};
 const previous=Object.fromEntries(Object.keys(env).map(key=>[key,process.env[key]]));Object.assign(process.env,env);
 globalThis.fetch=async input=>{
  assert.ok(input instanceof Request);
  const key=new URL(input.url).pathname;
  if(input.method==="PUT"){inFlight++;peak=Math.max(peak,inFlight);await new Promise(resolve=>setTimeout(resolve,10));const bytes=new Uint8Array(await input.arrayBuffer());inFlight--;if(input.headers.get("content-length")!==String(bytes.byteLength))return new Response(null,{status:411});assert.equal(input.headers.get("x-amz-content-sha256"),r2Digest(bytes));objects.set(key,{bytes,mime:input.headers.get("content-type")!});return new Response(null);}
  if(input.method==="DELETE"){objects.delete(key);return new Response(null);}
  const value=objects.get(key);if(!value)return new Response(null,{status:404});
  return new Response(input.method==="HEAD"?null:value.bytes,{headers:{"Content-Type":value.mime,"Content-Length":String(value.bytes.length)}});
 };
 try{
  const original=await sharp({create:{width:2200,height:1600,channels:3,background:"#dfaeaf"}}).jpeg({quality:94}).toBuffer();
  const saved=await saveDayR2Bytes(account,original,"2026-12-22"),asset=saved.asset!;
  const paths=dayAssetPaths(asset);
  assert.equal(paths.hash,r2Digest(original));assert.equal(peak,2,"original and preview PUT overlap");
  assert.deepEqual(Buffer.from(objects.get("/evaorbit-assets/"+account+"/"+paths.original)!.bytes),original);
  assert.ok((await sharp(Buffer.from(saved.image.split(",")[1],"base64")).metadata()).width!<=480);
  assert.deepEqual(await readDayPreview(account,{image:asset,taken:saved.taken}),saved);
  assert.deepEqual(await validateDayAsset(account,asset,saved.taken),{image:asset,taken:saved.taken});
  await assert.rejects(validateDayAsset("00000000-0000-4000-8000-000000000002",asset,null),/not found/);
  const signed=new URL(await signDayOriginal(account,asset));assert.equal(signed.pathname,"/evaorbit-assets/"+account+"/"+paths.original);
  const newUpload=await startDayUpload(account,"image/jpeg");
  await uploadDayPart(account,newUpload.id,0,original.subarray(0,1000).toString("base64"));
  await uploadDayPart(account,newUpload.id,1,original.subarray(1000).toString("base64"));
  const finished=await finishDayUpload(account,newUpload.id,"image/jpeg",original.length,2,null);assert.equal(finished.asset,asset);
  assert.equal([...objects.keys()].some(key=>key.includes("/staging/")),false);
  const bg=await storeDayBackground(account,"data:image/jpeg;base64,"+original.toString("base64"));
  assert.equal(bg,asset);assert.equal(await readDayBackground(account,bg),"data:image/jpeg;base64,"+original.toString("base64"));
  const resources=emptyBackupResources();
  resources.day_memories=[{id:1,payload:{photos:[{image:asset,taken:null},{image:"data:image/jpeg;base64,AAAA",taken:null}]}}];
  resources.important_dates=[{id:1,background_image:asset}];
  const files=collectDayAssetFiles(resources).map(ref=>({...ref,sha256:r2Digest(objects.get("/evaorbit-assets/"+account+"/"+ref.objectPath)!.bytes)}));
  assert.equal(files.length,2);validateDayAssetFiles(resources,files);
  assert.throws(()=>validateDayAssetFiles(resources,files.slice(1)),/incomplete/);
  assert.throws(()=>validateDayAssetFiles(resources,[{...files[0],sha256:"0".repeat(64)},files[1]]),/hash mismatch/);
 }finally{
  globalThis.fetch=oldFetch;
  for(const [key,value] of Object.entries(previous)){if(value===undefined)delete process.env[key];else process.env[key]=value;}
 }
});
