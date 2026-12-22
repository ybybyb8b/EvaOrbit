import assert from "node:assert/strict";
import test from "node:test";
import {readFileSync} from "node:fs";
import ts from "typescript";
import {canEditTrackerRecord} from "../src/lib/tracker-replica.ts";
import {parseNewTrackerEntry} from "../src/lib/validation.ts";
import {validatedTrackerValues} from "../src/lib/tracker-values.ts";
import {asField,belongs} from "../src/local-trackers/tracker-records.ts";
import {allowsBusinessRequest} from "../src/lib/business-request-policy.ts";

function fixture({offline=false,fail=false,refreshFail=false,legacy=false}={}){
 const tracker={id:"t",serverId:3,version:1,resourceType:"tracker",payload:{quickCaptureEnabled:true}};
 const entry={id:"e",serverId:4,version:1,resourceType:"tracker_entry",payload:{trackerLocalId:"t",trackerId:3}};
 const historical={mutationId:"keep",localId:"other",operation:"create"};
 const state={schemaVersion:1,accountId:"a",revision:1,records:[tracker,entry],outbox:[historical]};
 const calls=[],local=[],activity=[];
 const store={getSnapshot:()=>state,async initialize(){},async synchronize(){activity.push("refresh");if(refreshFail)throw Error("cache unavailable");},async save(...args){local.push(["save",...args]);},async resolve(...args){local.push(["resolve",...args]);}};
 const imports={
  "./tracker-write-mode":{TRACKER_OFFLINE_WRITES:legacy},
  "@/lib/tracker-local-store":{LocalTrackerStore:class{constructor(){return store;}}},
  "@/lib/tracker-replica":{canEditTrackerRecord},
  "@/lib/validation":{parseNewTrackerEntry},
  "@/lib/tracker-values":{validatedTrackerValues},
  "./tracker-records":{asField,belongs},
  "./platform":{isPreviewAccount:()=>false},
  "@/lib/request-diagnostics":{requestFailure:reason=>({message:String(reason)})},
  "@/lib/response-error":{responseError:async()=> "Save failed"},
 };
 const code=ts.transpileModule(readFileSync("src/local-trackers/tracker-session.ts","utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText;
 const loaded={};
 new Function("require","exports","navigator",code)(name=>{assert(name in imports,name);return imports[name];},loaded,{onLine:!offline});
 const account={accountId:"a",email:"test@example.invalid"};
 const platform={storage:()=>({}),readOnly:()=>false,async businessRequest(_account,path,init){calls.push({path,...init});if(fail)throw Error("Network lost");return new Response(init.method==="DELETE"?null:"{}",{status:init.method==="DELETE"?204:200});}};
 return {loaded,store,state,tracker,entry,calls,local,activity,online:{account,platform}};
}
test("new record create, edit and delete use exact online endpoints and keep historical queue",async()=>{
 for(const method of ["POST","PATCH","DELETE"]){
  const f=fixture(),before=structuredClone(f.state.outbox);
  if(method==="DELETE")await f.loaded.writeTrackerOnline(f.store,f.tracker,f.entry,method,undefined,f.online);
  else await f.loaded.saveLocalTrackerEntry(f.store,f.tracker,{},method==="PATCH"?f.entry:undefined,f.online);
  assert.equal(f.calls.length,1);
  assert.equal(f.calls[0].path,"/api/trackers/3/entries"+(method==="POST"?"":"?entryId=4"));
  assert.equal(f.calls[0].method,method);
  assert.equal(f.local.length,0);
  assert.deepEqual(f.state.outbox,before);
  assert.deepEqual(f.activity,["refresh"]);
 }
});
test("offline and network failure leave cached rows and existing outbox intact",async()=>{
 for(const settings of [{offline:true},{fail:true}]){
  for(const method of ["POST","PATCH","DELETE"]){
   const f=fixture(settings),before=structuredClone(f.state);
   await assert.rejects(f.loaded.writeTrackerOnline(f.store,f.tracker,method==="POST"?f.tracker:f.entry,method,{},f.online));
   assert.deepEqual(f.state,before);
   assert.equal(f.local.length,0);
   assert.equal(f.calls.length,settings.offline?0:1);
  }
 }
});
test("online success remains successful if cache refresh fails",async()=>{
 const f=fixture({refreshFail:true});
 await f.loaded.saveLocalTrackerEntry(f.store,f.tracker,{},undefined,f.online);
 assert.equal(f.calls.length,1);
 assert.equal(f.local.length,0);
 assert.match(f.loaded.trackerSyncActivity(f.store).getSnapshot().error,/已在线保存/);
});
test("pending parent/entry edits and local-only rows must resolve before online mutation",async()=>{
 for(const variant of ["parent","entry","field","local-only","wrong-parent"]){
  const f=fixture();
  if(variant==="parent")f.state.outbox.push({localId:"t"});
  if(variant==="entry")f.state.outbox.push({localId:"e"});
  if(variant==="field"){f.state.records.push({id:"field",resourceType:"tracker_field",payload:{trackerLocalId:"t",trackerId:3}});f.state.outbox.push({localId:"field"});}
  if(variant==="local-only")delete f.entry.serverId;
  if(variant==="wrong-parent"){f.entry.payload.trackerLocalId="other";f.entry.payload.trackerId=88;}
  await assert.rejects(f.loaded.writeTrackerOnline(f.store,f.tracker,f.entry,"PATCH",{},f.online));
  assert.equal(f.calls.length,0);assert.equal(f.local.length,0);
 }
});
test("old conflict resolution and reversible offline mode retain their existing local path",async()=>{
 const f=fixture();f.entry.status="conflict";
 await f.loaded.saveLocalTrackerEntry(f.store,f.tracker,{},f.entry,f.online);
 assert.equal(f.local[0][0],"resolve");assert.equal(f.calls.length,0);
 const legacy=fixture({legacy:true,offline:true});
 await legacy.loaded.saveLocalTrackerEntry(legacy.store,legacy.tracker,{},undefined,legacy.online);
 assert.equal(legacy.local[0][0],"save");assert.equal(legacy.calls.length,0);
});
test("Tracker definition PATCH uses online channel without enqueuing",async()=>{
 const f=fixture();
 await f.loaded.writeTrackerOnline(f.store,f.tracker,f.tracker,"PATCH",{name:"New"},f.online,"tracker");
 assert.equal(f.calls[0].path,"/api/trackers/3");assert.equal(f.local.length,0);
});
test("entry allowlist opens only the exact existing path and three required methods",()=>{
 for(const method of ["POST","PATCH","DELETE"])assert(allowsBusinessRequest("/api/trackers/3/entries"+(method==="POST"?"":"?entryId=4"),method));
 for(const method of ["GET","PUT","OPTIONS"])assert(!allowsBusinessRequest("/api/trackers/3/entries",method));
 for(const path of ["/api/trackers/0/entries","/api/trackers/03/entries","/api/trackers/3/entries/4","/api/trackers/3/entries/","/api/trackers/3/../4/entries","https://example.invalid/api/trackers/3/entries"]){
  assert(!allowsBusinessRequest(path,"POST"));
 }
});

function renderQuickLog(f,offline=false){
 let cursor=0;const state=["tracker","",null,false,"2026-12-03",null,null,null,null];
 const react={useMemo:fn=>fn(),useCallback:fn=>fn,useContext:()=>({navigate(){}}),useEffect(){},useRef:value=>({current:value}),useSyncExternalStore:(_subscribe,get)=>get(),
  useState:initial=>{const slot=cursor++;if(!(slot in state))state[slot]=typeof initial==="function"?initial():initial;return[state[slot],value=>{state[slot]=value;}];}};
 const jsx=(type,props)=>({type,props});
 const imports={
  react,"react/jsx-runtime":{jsx,jsxs:jsx},
  "./tracker-write-mode":{TRACKER_OFFLINE_WRITES:false},
  "./online-business":{useCanWriteOnline:()=>!offline,useOnlineReader:value=>value},
  "@/components/business-request-context":{useBusinessRequest:()=>()=>{}},
  "@/components/bottom-log-core":{useBottomLog:()=>null},
  "@/components/locale-controller":{useLocale:()=>({english:true})},
  "@/lib/time":{dateInEvaOrbit:()=>"2026-12-03"},
  "@/app/health/health-quick-log":{getHealthQuickLog:()=>null},
  "@/components/additional-quick-log":{isAdditionalQuickLog:()=>false},
  "@/components/quick-log-options":{QUICK_LOG_OPTIONS:[{kind:"tracker"},{kind:"food"}]},
  "@/lib/tracker-replica":{canEditTrackerRecord},
  "@/components/action-toast":{showActionToast(){}},
  "./platform":{isPreviewAccount:()=>false},
  "./tracker-records":{asField,belongs},
  "./tracker-session":{...f.loaded,trackerSession:()=>f.store},
 };
 const fallback=new Proxy({}, {get:(_,key)=>String(key)});
 const code=ts.transpileModule(readFileSync("src/local-trackers/quick-log.tsx","utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX}}).outputText;
 const loaded={};new Function("require","exports",code)(name=>imports[name]??fallback,loaded);
 return {tree:loaded.LocalQuickLog(f.online),state};
}
function nodes(root){if(!root||typeof root!=="object")return[];if(Array.isArray(root))return root.flatMap(nodes);return[root,...nodes(root.props?.children)];}
test("Universal Log preserves cached choices and independently handles online, offline and failed requests",async()=>{
 for(const settings of [{},{offline:true},{fail:true}]){
  const {offline=false,fail=false}=settings;
  const f=fixture(settings),before=structuredClone(f.state);
  const rendered=renderQuickLog(f,offline),button=nodes(rendered.tree).find(node=>node.type==="TrackerQuickLogButton");
  assert(button);
  button.props.onClick();
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(f.calls.length,offline?0:1);
  assert.equal(f.local.length,0);
  if(offline)assert.match(rendered.state[1],/联网/);
  if(fail)assert.match(rendered.state[1],/Network lost/);
  assert.deepEqual(f.state,before);
 }
});
test("Tracker create refuses offline queue creation while the reversible mode is off",async()=>{
 const source=ts.createSourceFile("workspace.tsx",readFileSync("src/local-trackers/tracker-workspace.tsx","utf8"),ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
 let callback;
 const visit=node=>{
  if(ts.isJsxSelfClosingElement(node)&&node.tagName.getText(source)==="TrackerCreateSheet"){
   callback=node.attributes.properties.find(item=>item.name?.getText(source)==="onCreate")?.initializer?.expression;
  }
  ts.forEachChild(node,visit);
 };
 visit(source);assert(callback);
 const code=ts.transpileModule("const handler="+callback.getText(source),{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText;
 let queued=0;
 const handler=new Function("navigator","TRACKER_OFFLINE_WRITES","isPreviewAccount","account","store",code+";return handler;")({onLine:false},false,()=>false,{}, {createTracker(){queued++;}});
 await assert.rejects(handler({draft:{},fields:[],iconFile:null}),/联网/);
 assert.equal(queued,0);
});

test("Stack independently reads cached Tracker data and handles online, offline and failed saves",async()=>{
 for(const settings of [{},{offline:true},{fail:true}]){
  const {offline=false,fail=false}=settings;
  const f=fixture(settings);
  f.tracker.payload.name="Cached tracker";
  f.entry.payload.occurredAt="2026-12-03T09:00:00+08:00";
  f.entry.payload.values={};f.entry.payload.note="Cached note";
  const before=structuredClone(f.state);
  const react={useMemo:fn=>fn(),useCallback:fn=>fn,useContext:()=>({navigate(){}}),useSyncExternalStore:(_subscribe,get)=>get()};
  const jsx=(type,props)=>({type,props});
  const imports={
   react,"react/jsx-runtime":{jsx,jsxs:jsx},
   "./tracker-write-mode":{TRACKER_OFFLINE_WRITES:false},
   "./tracker-session":{...f.loaded,trackerSession:()=>f.store},
   "./platform":{isPreviewAccount:()=>false},
   "./online-business":{useCanWriteOnline:()=>!offline,useOnlineReader:fn=>fn},
   "@/components/locale-controller":{useLocale:()=>({english:true})},
   "@/components/action-toast":{showActionToast(){}},
   "@/lib/tracker-replica":{canEditTrackerRecord},
   "./tracker-records":{asField,belongs},
  };
  const fallback=new Proxy({}, {get:(_,key)=>String(key)});
  const code=ts.transpileModule(readFileSync("src/local-trackers/personal-widget-stack.tsx","utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX}}).outputText;
  const loaded={};new Function("require","exports",code)(name=>imports[name]??fallback,loaded);
  const tree=loaded.LocalPersonalWidgetStack(f.online);
  assert.equal(tree.props.environment.canCompleteCare,!offline);
  const adapter=tree.props.environment.trackers;
  assert.equal((await adapter.list())[0].name,"Cached tracker");
  assert.equal((await adapter.detail("t")).entries[0].note,"Cached note");
  const saving=adapter.save("t",{});
  if(offline)await assert.rejects(saving,/联网/);else if(fail)await assert.rejects(saving,/Network lost/);else await saving;
  assert.deepEqual(f.state,before);
  assert.equal(f.calls.length,offline?0:1);assert.equal(f.local.length,0);
 }
});

test("a write acknowledged during an older sync forces a subsequent cache refresh",async()=>{
 const f=fixture();let release,count=0;
 f.store.synchronize=async()=>{count++;if(count===1)await new Promise(resolve=>{release=resolve;});};
 const earlier=f.loaded.synchronizeTrackerSession(f.online.account,f.online.platform);
 const writing=f.loaded.saveLocalTrackerEntry(f.store,f.tracker,{},undefined,f.online);
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(f.calls.length,1);assert.equal(count,1);
 release();await earlier;await writing;
 assert.equal(count,2);
});
test("account mismatch blocks writes before the online request",async()=>{
 const f=fixture();f.state.accountId="other";
 await assert.rejects(f.loaded.writeTrackerOnline(f.store,f.tracker,f.entry,"DELETE",undefined,f.online));
 assert.equal(f.calls.length,0);assert.equal(f.local.length,0);
});
