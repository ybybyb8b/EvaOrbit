import test from "node:test";
import assert from "node:assert/strict";
import {cachedClientFetch,configureClientCache,invalidateClientData} from "./client-data-cache.ts";

const origin="https://fixture.invalid";
const path="/api/tasks";
test("invalidation during snapshot lookup cannot return a late result after a second change",async t=>{
  const marker=new Map<string,string>();
  const storage=Object.getOwnPropertyDescriptor(globalThis,"localStorage");
  Object.defineProperty(globalThis,"localStorage",{configurable:true,value:{getItem:(key:string)=>marker.get(key),setItem:(key:string,value:string)=>marker.set(key,value)}});
  t.after(()=>{if(storage)Object.defineProperty(globalThis,"localStorage",storage);else Reflect.deleteProperty(globalThis,"localStorage");});
  const previous=globalThis.window;
  globalThis.window=new EventTarget() as Window & typeof globalThis;
  t.after(()=>{configureClientCache(null);if(previous)globalThis.window=previous;else Reflect.deleteProperty(globalThis,"window");});
  for(const change of ["account","write","cancel","unchanged"]){
    configureClientCache("fixture-"+change);
    const started=Promise.withResolvers<void>();
    const response=Promise.withResolvers<Response>();
    const controller=new AbortController();
    const read=cachedClientFetch(path,{signal:controller.signal},async()=>{
      started.resolve();
      return response.promise;
    },origin);
    invalidateClientData(["tasks"]);
    await started.promise;
    if(change==="account")configureClientCache("another-account");
    if(change==="write")invalidateClientData(["tasks"]);
    if(change==="cancel")controller.abort();
    response.resolve(Response.json({id:1}));
    if(change==="unchanged")assert.deepEqual(await (await read).json(),{id:1});
    else await assert.rejects(read,{name:"AbortError"},change);
  }
});
