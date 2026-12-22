
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import ts from "typescript";
const settle=()=>new Promise(resolve=>setImmediate(resolve));
function fixture(cached){
 const hooks=[],effects=[],calls=[],listeners=new Map();let cursor=0,tree,resolveRefresh,rejectRefresh,refresh;
 const pending=new Promise((resolve,reject)=>{resolveRefresh=resolve;rejectRefresh=reject;});
 const jsx=(type,props)=>({type,props});
 const react={createContext:()=>({Provider:"provider"}),useContext:()=>()=>{},useCallback:fn=>fn,useState(initial){const index=cursor++;if(!(index in hooks))hooks[index]=typeof initial==="function"?initial():initial;return[hooks[index],value=>{hooks[index]=typeof value==="function"?value(hooks[index]):value;}];},useEffect:fn=>effects.push(fn)};
 const imports={"./use-workspace-scroll":{useWorkspaceScroll:()=>{}},react,"react/jsx-runtime":{jsx,jsxs:jsx},"./routes":{useLocalInitialPath:()=>"/cats"},"./refresh":{registerLocalRefresh:fn=>{refresh=fn;return()=>{};}},"./navigation-header":{LocalBackAction:"back"},"./online-business":{OnlineForms:"forms",useOnlineReader:fn=>fn,onlineBusinessChanged:"business-changed"},"./download-status":{LocalDownloadStatus:"status"},"@/components/error-notice":{ErrorNotice:"error"},"@/components/page-loading":{PageLoading:"loading"},"@/components/cats-data-context":{CatsDataProvider:"data"},"@/app/cats/cats-view":{CatsView:"cats"}};
 const code=ts.transpileModule(readFileSync("src/local-trackers/cats-workspace.tsx","utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX}}).outputText,loaded={};
 const win={addEventListener:(name,fn)=>listeners.set(name,fn),removeEventListener:()=>{},scrollTo:()=>{}};
 new Function("require","exports","window","navigator",code)(name=>imports[name]??{},loaded,win,{onLine:true});
 const account={accountId:"test",email:"test@example.invalid"};
 const platform={catsSnapshot(_account,force){calls.push(force===true);return force?pending:cached();}};
 const render=()=>{cursor=0;effects.length=0;tree=loaded.CatsWorkspace({account,platform});};
 const nodes=node=>!node||typeof node!=="object"?[]:Array.isArray(node)?node.flatMap(nodes):[node,...nodes(node.props?.children)];
 render();const cleanup=effects[0]();
 return{render,calls,resolveRefresh,rejectRefresh,refresh:()=>refresh(),cleanup,errors:()=>nodes(tree).filter(n=>n.type==="error").map(n=>n.props.children),busy:()=>nodes(tree).find(n=>n.type==="status").props.busy,snapshot:()=>hooks[0]};
}
const snapshot={capturedAt:"2026-12-09T00:00:00Z",dashboard:{},foods:[],details:[]};
test("Cats stale-cache failure stays loading while first refresh can recover",async()=>{
 const f=fixture(()=>Promise.reject(new Error("Invalid or incomplete Cats snapshot; previous cache preserved")));
 await settle();f.render();
 assert.deepEqual(f.calls,[false,true]);assert.equal(f.busy(),true);assert.deepEqual(f.errors(),[]);
 f.resolveRefresh(snapshot);await settle();f.render();
 assert.equal(f.busy(),false);assert.deepEqual(f.errors(),[]);assert.equal(f.snapshot(),snapshot);
});
test("Cats permanent refresh failure remains visible instead of being hidden",async()=>{
 const f=fixture(()=>Promise.reject(new Error("Invalid cached Cats")));
 await settle();f.rejectRefresh(new Error("Invalid fresh Cats"));await settle();f.render();
 assert.equal(f.busy(),false);assert.deepEqual(f.errors(),["Invalid fresh Cats"]);assert.equal(f.snapshot(),null);
});
test("Cats missing refreshed snapshot still surfaces an invalid-cache failure",async()=>{
 const f=fixture(()=>Promise.reject(new Error("Invalid cached Cats")));
 await settle();f.resolveRefresh(null);await settle();f.render();
 assert.equal(f.busy(),false);assert.deepEqual(f.errors(),["Invalid cached Cats"]);
});
test("Cats valid cached view survives failed refresh and ignores late result after unmount",async()=>{
 const f=fixture(()=>Promise.resolve(snapshot));await settle();f.rejectRefresh(new Error("Offline"));await settle();f.render();
 assert.equal(f.snapshot(),snapshot);assert.deepEqual(f.errors(),["Offline"]);
 const late=fixture(()=>Promise.resolve(null));await settle();late.cleanup();late.resolveRefresh(snapshot);await settle();late.render();assert.equal(late.snapshot(),null);
});
