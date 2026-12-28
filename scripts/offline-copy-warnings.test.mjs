import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import ts from "typescript";
import * as warnings from "../src/local-trackers/offline-copy-warnings.ts";
import {requestFailure} from "../src/lib/request-diagnostics.ts";
import {syncModules} from "../src/lib/sync-modules.ts";
import * as businessPolicy from "../src/lib/business-request-policy.ts";

// Exercise the provider's actual write and notification paths, with deferred downloads.
const source=readFileSync(new URL("../src/local-trackers/online-business.tsx",import.meta.url),"utf8");
const code=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX}}).outputText;
function session(accountId){
  const downloads=[],writes=[],events=[];
  const download=()=>{const deferred=Promise.withResolvers();downloads.push(deferred);return deferred.promise;};
  const platform={businessRequest:async(pathAccount,path)=>{writes.push([pathAccount.accountId,path]);return new Response(null,{status:204});},
    catsSnapshot:download,subscriptionsSnapshot:download,healthSnapshot:download};
  const imports={
    react:{useSyncExternalStore:(_,get)=>get(),useMemo:fn=>fn(),useLayoutEffect:fn=>{cleanup=fn();}},
    "react/jsx-runtime":{jsx:(type,props)=>({type,props}),jsxs:(type,props)=>({type,props})},
    "@/components/business-request-context":{BusinessRequestContext:{Provider:"provider"}},
    "@/components/locale-controller":{useLocale:()=>({english:true})},
    "@/lib/business-request":{installBusinessRequest:()=>()=>{}},
    "@/lib/client-json-cache":{clearClientJsonCache(){}},
    "@/lib/request-diagnostics":{requestFailure},
    "@/lib/sync-modules":{syncModules},
    "@/lib/business-request-policy":businessPolicy,
    "./platform":{isPreviewAccount:()=>false},"./offline-copy-warnings":warnings,
  };
  let cleanup;
  const exported={};
  new Function("require","exports","window",code)(name=>imports[name]??{},exported,{dispatchEvent:e=>events.push(e.detail)});
  const tree=exported.OnlineBusinessProvider({account:{accountId},platform});
  return {write:path=>tree.props.value(path,{method:"POST"}),downloads,writes,events,
    notices:tree.props.children[1],dispose:cleanup};
}
const settle=()=>new Promise(resolve=>setImmediate(resolve));
const resources=id=>warnings.getOfflineCopyWarnings().filter(w=>w.accountId===id).map(w=>w.resource).sort();

test("acknowledged writes return immediately and unrelated downloads preserve each other's warnings",async()=>{
  const a=session("separate");
  for(const path of ["/api/cats/records","/api/subscriptions/1/status"]){
    assert.equal((await a.write(path)).status,204);
  }
  a.downloads[0].reject(Error("cats"));a.downloads[1].reject(Error("subscriptions"));await settle();
  assert.deepEqual(resources("separate"),["cats","subscriptions"]);
  await a.write("/api/subscriptions/1/status");a.downloads[2].resolve({});await settle();
  assert.deepEqual(resources("separate"),["cats"]);
  assert.deepEqual(a.events.map(e=>e.snapshotUpdated),[false,false,true]);
  await warnings.observeCopyDownload("separate","cats",Promise.resolve(null));
  assert.deepEqual(resources("separate"),["cats"]);
  await warnings.observeCopyDownload("separate","cats",Promise.resolve({}));
  assert.deepEqual(resources("separate"),[]);
  assert.equal(a.writes.length,3);
  a.dispose();
});

test("older completions cannot erase a newer failure or reinstate a repaired warning",async()=>{
  const a=session("ordered");
  await a.write("/api/nutrition/test");
  const manual=Promise.withResolvers();
  const olderDownload=warnings.observeCopyDownload("ordered","health",manual.promise);
  await a.write("/api/health/test");
  a.downloads[1].reject(Error("latest"));await settle();
  a.downloads[0].resolve({});manual.resolve({});await olderDownload;await settle();
  assert.deepEqual(resources("ordered"),["health"]);
  await a.write("/api/health/test");await a.write("/api/nutrition/test");
  a.downloads[3].resolve({});await settle();a.downloads[2].reject(Error("obsolete"));await settle();
  assert.deepEqual(resources("ordered"),[]);
  assert.equal(a.writes.length,4);
  a.dispose();
});

test("switching accounts hides the previous account's late failure; recovery is account scoped",async()=>{
  const a=session("account-A");await a.write("/api/cats/records");a.dispose();
  const b=session("account-B");await b.write("/api/cats/records");
  a.downloads[0].reject(Error("old session"));b.downloads[0].resolve({});await settle();
  assert.deepEqual(a.events,[]);
  assert.deepEqual(resources("account-A"),["cats"]);
  const visibleB=session("account-B"),visibleA=session("account-A");
  assert.equal(visibleB.notices.length,0);assert.equal(visibleA.notices.length,1);
  assert.equal(b.writes.length,1);
  await warnings.observeCopyDownload("account-A","cats",Promise.resolve({}));
  visibleB.dispose();visibleA.dispose();b.dispose();
});
