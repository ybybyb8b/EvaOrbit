import assert from "node:assert/strict";
import {test} from "node:test";
import {createR2Store,r2Config,r2Digest,ownedR2Key,stagedImageKey,immutableImageKey} from "./r2-store.ts";
const config={endpoint:"https://0123456789abcdef0123456789abcdef.r2.cloudflarestorage.com",bucket:"evaorbit-assets",accessKeyId:"example",secretAccessKey:"test-secret"};
const userId="00000000-0000-4000-8000-000000000001";
test("validates configuration and rejects path escape",()=>{
 assert.equal(r2Config({}),null);
 assert.throws(()=>r2Config({R2_ENDPOINT:config.endpoint}),/incompletely/);
 assert.throws(()=>ownedR2Key(userId,"../another"));
 assert.throws(()=>ownedR2Key("../../account","images/img"));
 assert.equal(immutableImageKey(userId,new Uint8Array([1,2])),userId+"/images/"+r2Digest(new Uint8Array([1,2])));
});
test("signs only staging PUT, no credentials in URL, private GET",async()=>{
 const store=createR2Store(config);
 const key=stagedImageKey(userId);
 const put=new URL(await store.signUpload(key,"image/jpeg"));
 assert.equal(put.origin,config.endpoint);
 assert.equal(put.searchParams.get("X-Amz-Expires"),"300");
 assert.match(put.searchParams.get("X-Amz-SignedHeaders")??"",/content-type/);
 assert.ok(!put.href.includes(config.secretAccessKey));
 await assert.rejects(store.signUpload(userId+"/images/"+r2Digest(new Uint8Array([1])),"image/jpeg"));
 assert.equal(new URL(await store.signRead(key)).searchParams.get("X-Amz-Expires"),"120");
});
test("verifies bytes and distinguishes absence from service error",async()=>{
 const bytes=new Uint8Array([1,2,3]),key=immutableImageKey(userId,bytes);let stored:Uint8Array<ArrayBuffer>|undefined;const methods:string[]=[];
 const transport:typeof fetch=async input=>{
  assert.ok(input instanceof Request);
  assert.ok(input.headers.get("authorization"));methods.push(input.method);
  if(input.method==="PUT"){
   const body=new Uint8Array(await input.arrayBuffer());
   if(input.headers.get("content-length")!==String(body.byteLength))return new Response(null,{status:411});
   assert.equal(input.headers.get("x-amz-content-sha256"),r2Digest(body));
   stored=body;return new Response(null,{status:200});
  }
  if(!stored)return new Response(null,{status:404});
  return new Response(input.method==="HEAD"?null:stored,{headers:{"content-length":String(stored.length),"content-type":"image/jpeg"}});
 };
 const store=createR2Store(config,transport);
 assert.equal(await store.read(key),null);
 await store.putVerified(key,bytes,"image/jpeg");assert.deepEqual(methods,["GET","PUT","GET"]);
 assert.deepEqual(new Uint8Array((await store.read(key))!.bytes),bytes);
 await assert.rejects(store.read(key,2));
 const failing=createR2Store(config,async()=>new Response(null,{status:403}));
 await assert.rejects(failing.read(key),/403/);const badLength=createR2Store(config,async()=>new Response(new Uint8Array([1,2]),{headers:{"content-length":"3","content-type":"image/jpeg"}}));await assert.rejects(badLength.read(key),/length mismatch/);
});
