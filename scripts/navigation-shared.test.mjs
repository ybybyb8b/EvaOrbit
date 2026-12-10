import assert from "node:assert/strict";
import test from "node:test";
import {readFileSync} from "node:fs";
import {createElement} from "react";
import * as react from "react";
import * as reactDom from "react-dom";
import * as runtime from "react/jsx-runtime";
import {renderToStaticMarkup} from "react-dom/server";
import * as icons from "reicon-react";
import ts from "typescript";
import {normalizeNavigationOrder,reorderVisibleNavigation} from "../src/lib/navigation-order.ts";
import {isFoodDrinkPath} from "../src/lib/page-navigation.ts";

function navigation(english=true){
  const preferences={order:normalizeNavigationOrder(["/media","/inbox"]),ready:true,refresh:async()=>{},save:async()=>{}};
  const sortable={};const sortableCode=ts.transpileModule(readFileSync("src/components/sortable-navigation.tsx","utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX}}).outputText;
  new Function("require","exports",sortableCode)(name=>{
    if(name==="react-dom")return reactDom;if(name==="react")return react;if(name==="react/jsx-runtime")return runtime;if(name==="reicon-react")return icons;
    if(name.endsWith("locale-controller"))return{useLocale:()=>({english})};
    if(name.endsWith("navigation-order-provider"))return{useNavigationOrder:()=>preferences};
    if(name==="@/lib/navigation-order")return{reorderVisibleNavigation};
    if(name.endsWith(".css"))return{default:{}};
    throw Error(name);
  },sortable);
  const exports={};const code=ts.transpileModule(readFileSync("src/components/app-navigation.tsx","utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX}}).outputText;
  new Function("require","exports",code)(name=>{
    if(name==="react-dom")return reactDom;if(name==="react")return react;if(name==="react/jsx-runtime")return runtime;if(name==="reicon-react")return icons;
    if(name.endsWith("sortable-navigation"))return sortable;
    if(name.endsWith("navigation-order-provider"))return {useNavigationOrderView:()=>preferences.order};
    if(name.endsWith("locale-controller"))return {useLocale:()=>({english})};
    if(name.endsWith("page-navigation"))return {isFoodDrinkPath};
    if(name.endsWith("reicon-icons"))return {ReiconGlyph:()=>createElement("svg")};
    if(name.endsWith("icons"))return {Icon:()=>createElement("svg")};
    throw Error(name);
  },exports);return exports;
}
test("Web sidebar preserves every space; local sidebar filters availability and shares active routes",()=>{
  const {AppSidebar}=navigation();
  const props={pathname:"/food/places/1",LinkComponent:"a",brandImage:null};
  const web=renderToStaticMarkup(createElement(AppSidebar,props));
  for(const path of ["/memo","/tasks","/health","/projects","/subscriptions","/cats","/settings"])assert(web.includes(`href="${path}"`),path);
  assert(!web.includes('nav-group-label'));
  assert(web.indexOf('href="/media"')<web.indexOf('href="/inbox"'));
  assert(!web.includes('href="/insights"'));
  assert(!web.includes('href="/lucius"'));
  assert.match(web,/href="\/memo"[^>]*aria-label="Echo"/);
  assert.match(web,/href="\/food-drink"[^>]*aria-current="page"/);
  const local=renderToStaticMarkup(createElement(AppSidebar,{...props,allowedPaths:new Set(["/","/trackers","/food-drink","/cats"])}));
  for(const path of ["/","/trackers","/food-drink","/cats","/settings"])assert(local.includes(`href="${path}"`),path);
  for(const path of ["/memo","/tasks","/health","/projects","/subscriptions"])assert(!local.includes(`href="${path}"`),path);
  const chinese=renderToStaticMarkup(createElement(navigation(false).AppSidebar,{...props,pathname:"/cats"}));
  assert.match(chinese,/aria-label="咪子"/);assert.match(chinese,/aria-label="主导航"/);
  assert.match(chinese,/href="\/memo"[^>]*aria-label="Echo"/);
});
