import assert from "node:assert/strict";
import test from "node:test";
import {readModuleSyncStatus} from "../local-trackers/sync-resources.ts";
import {syncModules} from "./sync-modules.ts";
import type {TrackerPlatform} from "../local-trackers/platform";

test("sync overview inspects caches without requesting a network refresh",async()=>{
 const account={accountId:"account-a",email:"a@example.invalid"},calls:unknown[][]=[],stamp="2026-10-22T00:00:00Z";
 const platform=new Proxy({},{get:(_target,key)=>(...args:unknown[])=>{
  calls.push([key,...args]);
  return Promise.resolve({capturedAt:stamp,complete:false,...(key==="foodSnapshot"?{window:{foodComplete:false,drinkComplete:false}}:{})});
 }}) as TrackerPlatform;
 for(const selectedModule of syncModules.filter(row=>!(["trackers","days","graph"] as string[]).includes(row.id)))assert.equal((await readModuleSyncStatus(platform,account,selectedModule.id)).capturedAt,stamp);
 assert.equal(calls.length,13);
 assert(calls.every(call=>call[1]===account));
 assert(calls.every(call=>call[0]==="homeResource"?call[2]==="day"&&call[3]==="latest":call.at(-1)===false));
 assert.equal(calls.filter(call=>call[0]==="workspaceSnapshot").length,2);
});

test("Food update downloads the records and catalog, and reports a missing catalog as partial",async()=>{
 const account={accountId:"food-a",email:"a@example.invalid"},calls:unknown[][]=[];
 const capturedAt="2026-10-22T00:00:00Z";
 const platform={
  foodSnapshot:async()=>({capturedAt,window:{foodComplete:true,drinkComplete:true}}),
  foodResource:async(...args:unknown[])=>{calls.push(args);return args[3]?{capturedAt,data:{placesComplete:true,libraryComplete:true}}:null;},
 } as unknown as TrackerPlatform;
 assert.deepEqual(await readModuleSyncStatus(platform,account,"food"),{capturedAt,hasLocalData:true,complete:false});
 assert.deepEqual(await readModuleSyncStatus(platform,account,"food",true),{capturedAt,hasLocalData:true,complete:true});
 assert.deepEqual(calls,[[account,"catalog","current",false],[account,"catalog","current",true]]);
});

test("Days update includes categories and versioned photos; inspection stays offline and detects eviction",async()=>{
 const account={accountId:"days-a",email:"a@example.invalid"},calls:{path:string;cacheOnly:boolean}[]=[],cache=new Map<string,unknown>();
 const dates=[{id:7,background:{kind:"photo"},backgroundImageVersion:"v2"}],photo="/api/important-dates/7/background?v=v2";
 const platform={businessRequest:async(_account:unknown,path:string,init:{cacheOnly:boolean})=>{
  calls.push({path,cacheOnly:init.cacheOnly});
  if(!init.cacheOnly)cache.set(path,path==="/api/important-dates"?dates:path.endsWith("categories")?[]:{image:"data:image/png;base64,abc"});
  if(!cache.has(path))throw new Error("This content has not been downloaded. Connect to load it.");
  return Response.json(cache.get(path));
 }} as unknown as TrackerPlatform;
 assert(syncModules.some(row=>row.id==="days"));assert(syncModules.some(row=>row.id==="graph"));
 assert.deepEqual(await readModuleSyncStatus(platform,account,"days"),{hasLocalData:false});
 assert(calls.every(row=>row.cacheOnly));calls.length=0;
 assert.deepEqual(await readModuleSyncStatus(platform,account,"days",true),{hasLocalData:true,complete:true});
 assert.deepEqual(calls.filter(row=>!row.cacheOnly).map(row=>row.path),["/api/important-dates","/api/important-dates/categories",photo]);
 cache.delete(photo);calls.length=0;
 assert.equal((await readModuleSyncStatus(platform,account,"days")).complete,false);
 assert(calls.every(row=>row.cacheOnly));
});

test("Graph downloads through account-bound cache and reports partial snapshots honestly",async()=>{
 const account={accountId:"graph-a",email:"a@example.invalid"},calls:unknown[][]=[];
 const graph={capturedAt:"2026-12-03T00:00:00Z",complete:false,entities:[],facts:[],sources:[]};
 const platform={businessRequest:async(...args:unknown[])=>{calls.push(args);return Response.json(graph);}} as unknown as TrackerPlatform;
 assert.deepEqual(await readModuleSyncStatus(platform,account,"graph",true),{hasLocalData:true,capturedAt:graph.capturedAt,complete:false});
 assert.deepEqual(calls[0],[account,"/api/memory-graph/offline",{cacheOnly:false}]);
 await readModuleSyncStatus(platform,account,"graph");
 assert.deepEqual(calls[1],[account,"/api/memory-graph/offline",{cacheOnly:true}]);
 const failed={businessRequest:async()=>{throw new Error("Account changed");}} as unknown as TrackerPlatform;
 await assert.rejects(readModuleSyncStatus(failed,account,"days"),/Account changed/);
 await assert.rejects(readModuleSyncStatus(failed,account,"graph"),/Account changed/);
});

test("explicit update refreshes full Home bundle and preserves partial-history facts",async()=>{
 const calls:unknown[][]=[],account={accountId:"account-b",email:"b@example.invalid"};
 const platform={homeResource:async(...args:unknown[])=>{calls.push(args);return{capturedAt:"2026-10-22T00:00:00Z"};},workspaceSnapshot:async()=>({capturedAt:"2026-10-22T00:00:00Z",data:{complete:false}})} as unknown as TrackerPlatform;
 await readModuleSyncStatus(platform,account,"home",true);
 assert.deepEqual(calls.map(call=>call[1]),["day","month","due"]);assert(calls.every(call=>call[0]===account&&call[3]===true));
 assert.equal((await readModuleSyncStatus(platform,account,"projects")).complete,false);
});

test("cache inspection distinguishes missing data and rejects transport errors without replacing it",async()=>{
 const account={accountId:"account-c",email:"c@example.invalid"};
 const platform={memoSnapshot:async()=>null,mediaSnapshot:async()=>{throw Error("Account changed");}} as unknown as TrackerPlatform;
 assert.equal((await readModuleSyncStatus(platform,account,"memo")).capturedAt,undefined);
 await assert.rejects(readModuleSyncStatus(platform,account,"media",true),/Account changed/);
 await assert.rejects(readModuleSyncStatus(platform,account,"trackers"),/versioned replica/);
});
