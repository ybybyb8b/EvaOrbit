import assert from "node:assert/strict";
import test from "node:test";
import {readFileSync} from "node:fs";
import {allowsBusinessRequest} from "./business-request-policy.ts";
import {businessFetch,installBusinessRequest,readLocalBusiness,type BusinessRequest} from "./business-request.ts";
import {isAllowedAccountEmail,isOnlineTestEmail,isLocalOnlineAccountAllowed,isNativeIntegrationAccountAllowed} from "./config.ts";

test("online business routes allow explicit operations and Tracker settings, never sync or secrets",()=>{
  for(const [path,method] of [["/api/health/weight","POST"],["/api/food/places/2","PATCH"],["/api/media/series/2","PATCH"],["/api/projects","POST"],["/api/relations/flows/2/settle","POST"],["/api/cats/records/measurement/2","DELETE"],["/api/memos?q=older%20note","GET"],["/api/trackers/1","DELETE"]])assert(allowsBusinessRequest(path,method),path);
  for(const path of ["https://evil.invalid/api/tasks","//evil/api/tasks","/api/tasks/../ai/providers","/api/tasks/%2e%2e/ai/providers","/api/tasks\\../ai/providers","/api/tasks#x","/api/native/sync","/api/ai/providers","/api/reminders/deliver","/api/eventkit/links","/api/healthkit/energy/ingest","/api/data-backup/export"])for(const method of ["GET","POST","DELETE"])assert(!allowsBusinessRequest(path,method),path);
  for(const method of ["GET","PATCH","DELETE"])assert(allowsBusinessRequest("/api/trackers/1",method));
  assert(!allowsBusinessRequest("/api/trackers/1","POST"));
  for(const method of ["POST","PATCH","DELETE"])assert(allowsBusinessRequest("/api/trackers/1/entries",method));
  for(const method of ["GET","PUT"])assert(!allowsBusinessRequest("/api/trackers/1/entries",method));
  assert(!allowsBusinessRequest("/api/trackers/quick-log","POST"));
  assert(allowsBusinessRequest("/api/trackers/1/fields?fieldId=2","PATCH"));assert(allowsBusinessRequest("/api/trackers/1/goals","POST"));assert(!allowsBusinessRequest("/api/trackers/1/goals","PATCH"));
  assert(!allowsBusinessRequest("/api/tasks","DELETE"));
  assert(allowsBusinessRequest("/api/calendar-events?from=2026-11-18&to=2026-11-19&limit=20","GET"));
  for(const method of ["POST","PATCH","PUT","DELETE"])assert(!allowsBusinessRequest("/api/calendar-events",method),method);
  assert(allowsBusinessRequest("/api/subscriptions/1/purchases/2","PATCH"));
  assert(allowsBusinessRequest("/api/subscriptions/1/payments/2","PATCH"));
  for(const method of ["POST","DELETE","GET"])assert(!allowsBusinessRequest("/api/subscriptions/1/payments/2",method));
  for(const method of ["POST","DELETE","GET"])assert(!allowsBusinessRequest("/api/subscriptions/1/purchases/2",method));
  assert(!allowsBusinessRequest("/api/subscriptions/1/purchases/0","PATCH"));
  for(const [path,method] of [["/api/subscriptions/library","POST"],["/api/subscriptions/library/1","PATCH"],["/api/subscriptions/library/1/icon","POST"],["/api/subscriptions/library/1/icon","DELETE"]])assert(allowsBusinessRequest(path,method));
  for(const path of ["/api/subscriptions/library/0","/api/subscriptions/library/-1","/api/subscriptions/library/1/export"])assert(!allowsBusinessRequest(path,"POST"));
  const insight='/api/insights/10000000-0000-4000-8000-000000000001';
  for(const [path,method] of [['/api/insights?period=daily','GET'],['/api/insights/review?date=2026-10-26','GET'],['/api/insights/runs','POST'],[insight+'?version=3&generation=2','DELETE'],[insight+'?version=1','GET']])assert(!allowsBusinessRequest(path,method));
  for(const [path,method] of [['/api/insights','POST'],['/api/insights/review','DELETE'],['/api/insights/runs','DELETE'],[insight,'PATCH'],['/api/insights/bad-id','DELETE']])assert(!allowsBusinessRequest(path,method));
  const manifest=JSON.parse(readFileSync(new URL("business-routes.json",import.meta.url),"utf8")) as Array<{pattern:string;methods:string[]}>;
  assert(manifest.length>90);assert(manifest.every(route=>route.methods.length>0));
});
test("server test accounts are explicit, disabled by default, and never replace the owner",()=>{
  const primary=process.env.EVAORBIT_ALLOWED_EMAIL,extra=process.env.EVAORBIT_TEST_EMAILS;
  try{process.env.EVAORBIT_ALLOWED_EMAIL="owner@example.invalid";delete process.env.EVAORBIT_TEST_EMAILS;assert(!isAllowedAccountEmail("test@example.invalid"));process.env.EVAORBIT_TEST_EMAILS=" test@example.invalid , owner@example.invalid ";assert(isAllowedAccountEmail("TEST@example.invalid"));assert(isOnlineTestEmail("test@example.invalid"));assert(!isOnlineTestEmail("owner@example.invalid"),"Owner never enters the test-only business channel");assert(isAllowedAccountEmail("owner@example.invalid"));assert(!isAllowedAccountEmail("stranger@example.invalid"));delete process.env.EVAORBIT_ALLOWED_EMAIL;assert(!isAllowedAccountEmail("test@example.invalid"));}
  finally{if(primary===undefined)delete process.env.EVAORBIT_ALLOWED_EMAIL;else process.env.EVAORBIT_ALLOWED_EMAIL=primary;if(extra===undefined)delete process.env.EVAORBIT_TEST_EMAILS;else process.env.EVAORBIT_TEST_EMAILS=extra;}
});
test("legacy candidate helpers cannot replay a write against a newly selected account",async()=>{
  let calls=0;
  const remove=installBusinessRequest(async()=>{calls++;return Response.json([]);});
  try{await businessFetch("/api/tasks");await assert.rejects(businessFetch("/api/tasks",{method:"POST"}),/account-bound/);assert.equal(calls,1);}finally{remove();}
});

test("local reads prefer the snapshot and recover visited data after a connection failure",async()=>{
  const calls:boolean[]=[];
  const request=async(_path:string,init?:RequestInit&{cacheOnly?:boolean})=>{
    calls.push(Boolean(init?.cacheOnly));
    if(!init?.cacheOnly)throw new TypeError("Connection lost");
    return Response.json({title:"visited"});
  };
  const missing:BusinessRequest=async()=>{throw new Error("Outside the snapshot");};
  const path="/api/memos/12";
  assert.deepEqual(await (await readLocalBusiness(request,missing,true,path)).json(),{title:"visited"});
  assert.deepEqual(calls.splice(0),[false,true]);
  assert.deepEqual(await (await readLocalBusiness(request,missing,false,path)).json(),{title:"visited"});
  assert.deepEqual(calls.splice(0),[true]);
  const removed=async()=>Response.json({error:"Deleted"},{status:404});
  assert.equal((await readLocalBusiness(request,removed,false,path)).status,404);
  assert.equal((await readLocalBusiness(removed,async()=>Response.json({title:"stale"}),true,path)).status,404);
  const controller=new AbortController();controller.abort();
  await assert.rejects(readLocalBusiness(request,missing,false,path,{signal:controller.signal}),{name:"AbortError"});
  assert.deepEqual(calls,[]);
});

test("visited JSON renders before a slow live read, but the live result still wins",{timeout:3000},async()=>{
  const path="/api/memos/12";
  const missing:BusinessRequest=async()=>{throw new Error("Outside the snapshot");};
  const {promise:live,resolve:finish}=Promise.withResolvers<Response>();
  const {promise:shown,resolve:publish}=Promise.withResolvers<{title:string}>();
  const request:BusinessRequest=(_path,init)=> (init as RequestInit&{cacheOnly?:boolean})?.cacheOnly
    ? Promise.resolve(Response.json({title:"cached"})) : live;
  const result=readLocalBusiness(request,missing,true,path,undefined,publish);
  assert.deepEqual(await shown,{title:"cached"});
  finish(Response.json({title:"fresh"}));
  assert.deepEqual(await (await result).json(),{title:"fresh"});
});

test("a delayed cache cannot overwrite a fast deletion or an abandoned request",async()=>{
  const path="/api/memos/12";
  const {promise:cached,resolve:release}=Promise.withResolvers<Response>();
  let published=0;
  const result=await readLocalBusiness(async()=>new Response(null,{status:404}),()=>cached,true,path,undefined,()=>published++);
  assert.equal(result.status,404);
  release(Response.json({title:"removed"}));
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(published,0);

  const controller=new AbortController();
  const {promise:waiting,resolve:answer}=Promise.withResolvers<Response>();
  const run=readLocalBusiness(()=>waiting,async()=>Response.json({title:"old route"}),true,path,{signal:controller.signal},()=>published++);
  controller.abort();
  answer(Response.json({title:"new route"}));
  await run;
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(published,0);
});

test("primary online access requires its own opt-in and native access never enables test accounts",()=>{
 const keys=["EVAORBIT_ALLOWED_EMAIL","EVAORBIT_TEST_EMAILS","EVAORBIT_LOCAL_ONLINE_ENABLED","EVAORBIT_LOCAL_NATIVE_ENABLED"];
 const previous=Object.fromEntries(keys.map(key=>[key,process.env[key]]));
 try{process.env.EVAORBIT_ALLOWED_EMAIL="owner@example.invalid";process.env.EVAORBIT_TEST_EMAILS="test@example.invalid";delete process.env.EVAORBIT_LOCAL_ONLINE_ENABLED;delete process.env.EVAORBIT_LOCAL_NATIVE_ENABLED;
 assert(!isLocalOnlineAccountAllowed("owner@example.invalid"));assert(isLocalOnlineAccountAllowed("test@example.invalid"));
 process.env.EVAORBIT_LOCAL_ONLINE_ENABLED="true";assert(isLocalOnlineAccountAllowed("OWNER@example.invalid"));assert(!isLocalOnlineAccountAllowed("stranger@example.invalid"));assert(isNativeIntegrationAccountAllowed("owner@example.invalid"));
 process.env.EVAORBIT_LOCAL_NATIVE_ENABLED="false";assert(!isNativeIntegrationAccountAllowed("owner@example.invalid"));
 process.env.EVAORBIT_LOCAL_NATIVE_ENABLED="true";assert(isNativeIntegrationAccountAllowed("owner@example.invalid"));assert(!isNativeIntegrationAccountAllowed("test@example.invalid"));assert(!isNativeIntegrationAccountAllowed("stranger@example.invalid"));
 delete process.env.EVAORBIT_LOCAL_ONLINE_ENABLED;assert(!isNativeIntegrationAccountAllowed("owner@example.invalid"));
 }finally{for(const key of keys){if(previous[key]===undefined)delete process.env[key];else process.env[key]=previous[key];}}
});

test("journal-sized cached reads paint early, recover offline and do not recover authoritative denials", async()=>{
  let release!: (response:Response)=>void, mode="slow";
  const request:BusinessRequest=async(_path,init)=>{
    if((init as RequestInit&{cacheOnly?:boolean})?.cacheOnly)return Response.json({version:1});
    if(mode==="failed")throw new TypeError("Network failure");
    if(mode==="signed-out")throw new Error("Session expired");
    if(mode==="deleted")return Response.json({error:"Not found"},{status:404});
    return new Promise(resolve=>{release=resolve;});
  };
  const missing:BusinessRequest=async()=>{throw new Error("No offline copy")};
  const path="/api/journal?id=1", drafts:unknown[]=[];
  let painted!:()=>void;
  const early=new Promise<void>(resolve=>{painted=resolve;});
  const current=readLocalBusiness(request,missing,true,path,{},(value)=>{drafts.push(value);painted();});
  await early;assert.deepEqual(drafts,[{version:1}]);release(Response.json({version:2}));
  assert.deepEqual(await(await current).json(),{version:2});
  assert.deepEqual(await(await readLocalBusiness(request,missing,false,path)).json(),{version:1});
  mode="failed";
  assert.deepEqual(await(await readLocalBusiness(request,missing,true,path)).json(),{version:1});
  mode="deleted";assert.equal((await readLocalBusiness(request,missing,true,path)).status,404);
  mode="signed-out";
  await assert.rejects(readLocalBusiness(request,missing,true,path,{},undefined,error=>!String(error).includes("Session expired")),/Session expired/);
});
