import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import ts from "typescript";

test("Days returns to the same preview from Memories, including direct entry",()=>{
  const location=new URL("https://example.test/days?filter=family");
  const stack=[];
  const history={
    state:{evaOrbitCanGoBack:true},
    replaceState(state,_,url){this.state=state;location.href=url.href;},
    pushState(state,_,url){stack.push([this.state,location.href]);this.replaceState(state,_,url);},
    back(){const [state,href]=stack.pop();this.state=state;location.href=href;},
  };
  const exports={};
  const code=ts.transpileModule(readFileSync("src/app/days/web-days.tsx","utf8"),{
    compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX},
  }).outputText;
  new Function("require","exports","location","history","window",code)(name=>{
    if(name==="react/jsx-runtime")return {jsx:(_,props)=>props};
    if(name==="next/navigation")return {useSearchParams:()=>location.searchParams};
    if(name==="./days-view")return {DaysView:"days"};
    throw Error(name);
  },exports,location,history,{scrollTo(){}});
  const page=()=>exports.WebDays({initial:[]}).navigation;
  page().open(17);
  assert.equal(page().memoryId,17);
  assert.equal(stack.length,1);
  page().back();
  assert.equal(page().previewId,17);
  assert.equal(page().memoryId,0);
  page().clear();
  assert.equal(location.search,"?filter=family");
  assert.equal(history.state.evaOrbitCanGoBack,true);
  location.search="?memories=8";
  history.state=null;
  page().back();
  assert.equal(page().previewId,8);
  assert.equal(stack.length,0);
});
