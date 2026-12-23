import assert from "node:assert/strict";
import test from "node:test";
import { cachedClientFetch, configureClientCache, invalidateClientData } from "./client-data-cache.ts";

test("global page data cache deduplicates, isolates accounts and precisely invalidates related data", async () => {
  const storage = new Map<string, string>();
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: { getItem: (key: string) => storage.get(key) ?? null, setItem: (key: string, value: string) => storage.set(key, value) } });
  Object.defineProperty(globalThis, "window", { configurable: true, value: new EventTarget() });
  const origin = "https://eo.test";
  let calls = 0;
  const network: typeof fetch = async () => { calls++; await new Promise(resolve => setTimeout(resolve, 5)); return Response.json({ calls }); };
  const read = (url: string, init?: RequestInit) => cachedClientFetch(url, init, network, origin).then(response => response.json());
  try {
    configureClientCache("alice");
    const [a, b] = await Promise.all([read("/api/tasks?status=all"), read("/api/tasks?status=all")]);
    assert.deepEqual(a, b); assert.equal(calls, 1);
    await read("/api/projects"); assert.equal(calls, 2);
    invalidateClientData(["food"]);
    await read("/api/projects"); await read("/api/tasks?status=all"); assert.equal(calls, 2, "unrelated caches remain usable");
    invalidateClientData(["tasks"]); await read("/api/tasks?status=all"); assert.equal(calls, 3);
    configureClientCache("bob"); await read("/api/tasks?status=all"); assert.equal(calls, 4);
    await read("/api/ai/settings"); await read("/api/ai/settings"); assert.equal(calls, 6, "credentials never cached");
    await read("/api/tasks?status=all", { cache: "reload" }); assert.equal(calls, 7);
    const controller = new AbortController(); controller.abort();
    await assert.rejects(read("/api/projects", { signal: controller.signal }), { name: "AbortError" });
    configureClientCache("alice");
    let release!: (response: Response) => void;
    const pending = cachedClientFetch("/api/food/logs", undefined, () => new Promise(resolve => { release = resolve; }), origin);
    await new Promise(resolve => setTimeout(resolve, 0)); invalidateClientData(["food"]); release(Response.json({ old: true }));
    await assert.rejects(pending, { name: "AbortError" });
    assert.deepEqual(await read("/api/food/logs"), { calls: 8 });
    configureClientCache(null); await read("/api/tasks?status=all"); assert.equal(calls, 9, "anonymous reads bypass cache");
    configureClientCache("returning-account");
    const oldSession = cachedClientFetch("/api/media", undefined, () => new Promise(resolve => { release = resolve; }), origin);
    await new Promise(resolve => setTimeout(resolve, 0));
    configureClientCache(null); configureClientCache("returning-account");
    release(Response.json({ oldSession: true }));
    await assert.rejects(oldSession, { name: "AbortError" });
  } finally {
    configureClientCache(null); Reflect.deleteProperty(globalThis, "localStorage"); Reflect.deleteProperty(globalThis, "window");
  }
});

test("expired page snapshots return before a slow refresh and publish the changed result", async () => {
  const storage = new Map<string, string>(), now = Date.now;
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: { getItem: (key: string) => storage.get(key) ?? null, setItem: (key: string, value: string) => storage.set(key, value) } });
  const win = new EventTarget();
  Object.defineProperty(globalThis, "window", { configurable: true, value: win });
  try {
    configureClientCache("stale-snapshot-account");
    await cachedClientFetch("/api/projects", undefined, async () => Response.json({ version: 1 }), "https://eo.test");
    const future = now() + 61_000; Date.now = () => future;
    let release!: (response: Response) => void;
    const slow: typeof fetch = () => new Promise(resolve => { release = resolve; });
    const cached = await cachedClientFetch("/api/projects", undefined, slow, "https://eo.test");
    assert.deepEqual(await cached.json(), { version: 1 });
    const changed = new Promise<void>(resolve => win.addEventListener("eo:client-data-changed", event => { if ((event as CustomEvent).detail?.reason === "update") resolve(); }, { once: true }));
    release(Response.json({ version: 2 })); await changed;
    const fresh = await cachedClientFetch("/api/projects", undefined, () => { throw new Error("should not refetch"); }, "https://eo.test");
    assert.deepEqual(await fresh.json(), { version: 2 });
  } finally {
    Date.now = now; configureClientCache(null); Reflect.deleteProperty(globalThis, "localStorage"); Reflect.deleteProperty(globalThis, "window");
  }
});

test("Journal snapshots reopen cached lists, filtered pages and details only for the current account",async()=>{
  const storage=new Map<string,string>();
  Object.defineProperty(globalThis,"localStorage",{configurable:true,value:{getItem:(key:string)=>storage.get(key)??null,setItem:(key:string,value:string)=>storage.set(key,value)}});
  Object.defineProperty(globalThis,"window",{configurable:true,value:new EventTarget()});
  const origin="https://eo.test",list="/api/journal?sort=desc&search=",detail="/api/journal?id=52";
  const page="/api/journal?sort=asc&search=hello&offset=20&from=2026-12-23&to=2026-12-23";
  const cacheOnly={cacheOnly:true} as const, fresh={cache:"no-cache"} as const;
  const allowed=async()=>Response.json({note:"Synthetic diary"}), forbidden=async()=>{assert.fail("Snapshot-only requests must not use the network");};
  const read=(path:string,init:RequestInit&{cacheOnly?:boolean},network:typeof fetch=allowed)=>cachedClientFetch(path,init,network,origin);
  try {
    configureClientCache("journal-owner-a");
    assert.equal((await read(list,cacheOnly,forbidden)).status,503);
    for(const path of [list,detail,page])await read(path,fresh);
    for(const path of [list,detail,page])assert.deepEqual(await(await read(path,cacheOnly,forbidden)).json(),{note:"Synthetic diary"});
    invalidateClientData(["*"]); // A focus refresh is not a diary mutation.
    assert.equal((await read(detail,cacheOnly,forbidden)).status,200);
    assert.equal((await read("/api/journal?photoStorage=1",cacheOnly,forbidden)).status,503);
    let release!: (response:Response)=>void,started!:()=>void;
    const entering=new Promise<void>(resolve=>{started=resolve;});
    const late=read(detail,fresh,()=>new Promise(resolve=>{release=resolve;started();}));
    await entering;invalidateClientData(["journal"]);release(Response.json({note:"deleted"}));
    await assert.rejects(late,{name:"AbortError"});
    for(const path of [list,detail,page])assert.equal((await read(path,cacheOnly,forbidden)).status,503);
    await read(detail,fresh);
    assert.equal((await read(detail,fresh,async()=>Response.json({error:"Not found"},{status:404}))).status,404);
    assert.equal((await read(detail,cacheOnly,forbidden)).status,503);
    await read(detail,fresh);
    configureClientCache("journal-owner-b");
    assert.equal((await read(detail,cacheOnly,forbidden)).status,503);
    configureClientCache(null);
    assert.equal((await read(detail,cacheOnly,forbidden)).status,503);
  } finally {configureClientCache(null);Reflect.deleteProperty(globalThis,"window");Reflect.deleteProperty(globalThis,"localStorage");}
});
