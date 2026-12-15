import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import test from "node:test";
import ts from "typescript";
import { normalizeAppearanceMode, normalizeVintageColorway } from "../src/lib/theme.ts";
import { normalizeUiLanguage } from "../src/lib/locale.ts";
import { normalizeChineseFont, normalizeEnglishFont } from "../src/lib/font-preferences.ts";

function runtime(values={}){
  const stored=new Map(Object.entries(values)),applied=[];
  const imports={"./theme":{normalizeAppearanceMode,normalizeVintageColorway},"./locale":{normalizeUiLanguage},"./font-preferences":{normalizeChineseFont,normalizeEnglishFont},"./theme-runtime":{APPEARANCE_MODE_STORAGE_KEY:"evaorbit.appearanceMode",VINTAGE_COLORWAY_STORAGE_KEY:"evaorbit.vintageColorway",applyAppearance:(...args)=>applied.push(args)},"./locale-runtime":{UI_LANGUAGE_STORAGE_KEY:"evaorbit.uiLanguage",applyUiLanguage:(...args)=>applied.push(args)},"./font-runtime":{CHINESE_FONT_STORAGE_KEY:"evaorbit.chineseFont",ENGLISH_FONT_STORAGE_KEY:"evaorbit.englishFont",applyFonts:(...args)=>applied.push(args)}};
  const loaded={},storage={getItem:key=>stored.get(key)??null,setItem:(key,value)=>stored.set(key,value)};
  const code=ts.transpileModule(readFileSync("src/lib/appearance-preferences.ts","utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText;
  new Function("require","exports","localStorage",code)(name=>imports[name],loaded,storage);
  return{...loaded,stored,applied,storage};
}
test("first paint uses Vintage even with saved Classic preferences",()=>{
 for(const localOnly of [false,true])for(const values of [{},{"evaorbit.homeStyle":"vintage"},{"evaorbit.homeStyle":"vintage","evaorbit.designTheme":"classic"},{"evaorbit.designTheme":"vintage","evaorbit.colorTheme":"powderblue"},{"evaorbit.uiLanguage":"zh-CN","evaorbit.englishFont":"zen","evaorbit.colorTheme":"rosewood","evaorbit.appearanceMode":"dark"},{"evaorbit.uiLanguage":"bad","evaorbit.englishFont":"bad"}]){
  const f=runtime(values),defaults=localOnly?f.LOCAL_APPEARANCE_BASELINE:{};
  const preferences=f.storedAppearancePreferences(defaults);
  const root={dataset:localOnly?{localAppearance:"true"}:{},style:{}};
  runInNewContext(readFileSync("public/theme-init.js","utf8"),{document:{documentElement:root,querySelector:()=>null},localStorage:f.storage,matchMedia:()=>({matches:false})});
  assert.equal(root.lang,preferences.uiLanguage);assert.equal(root.dataset.englishFont,preferences.englishFont);assert.equal(root.dataset.theme,"vintage");
  assert.equal(root.dataset.designTheme,"vintage");assert.equal(root.dataset.vintageColorway,preferences.vintageColorway);
  f.applyAppearancePreferences(preferences);
  assert.equal(f.stored.get("evaorbit.designTheme"),values["evaorbit.designTheme"]);
  assert.deepEqual(f.applied[0],[preferences.appearanceMode,preferences.vintageColorway]);
  assert.equal(f.stored.get("evaorbit.englishFont"),preferences.englishFont);
  assert.equal(f.stored.get("evaorbit.uiLanguage"),preferences.uiLanguage);
 }
 const f=runtime();
 assert.equal(f.storedAppearancePreferences().uiLanguage,"zh-CN","Web defaults remain unchanged");
 assert.equal(f.storedAppearancePreferences(f.LOCAL_APPEARANCE_BASELINE).englishFont,"ibm","the August compatibility key is preserved");
 f.storage.getItem=()=>{throw Error("Storage denied");};
 assert.equal(f.storedAppearancePreferences(f.LOCAL_APPEARANCE_BASELINE).uiLanguage,"en");
});

test("Vintage restores both colorways at first paint and migrates unknown values",()=>{
 for(const vintageColorway of ["mauve-ivory","oat-plum","rose-garden","invalid"])for(const mode of ["light","dark","system"]) {
 const expected=vintageColorway==="rose-garden"?vintageColorway:"oat-plum";
 const f=runtime({"evaorbit.vintageColorway":vintageColorway,"evaorbit.appearanceMode":mode});
 const value=f.storedAppearancePreferences();
 const root={dataset:{},style:{}},meta={setAttribute:(key,value)=>meta[key]=value};
 runInNewContext(readFileSync("public/theme-init.js","utf8"),{document:{documentElement:root,querySelector:()=>meta},localStorage:f.storage,matchMedia:()=>({matches:true}),
   getComputedStyle:()=>({getPropertyValue:key=>key==="--browser-theme-color"?(root.dataset.mode==="dark"?"#222222":"#f1eee6"):""})});
 assert.equal(root.dataset.vintageColorway,expected);
 assert.equal(value.vintageColorway,expected);
 assert.equal(meta.content,mode==="light"?"#f1eee6":"#222222");
 f.applyAppearancePreferences(value);
 assert.equal(f.stored.get("evaorbit.vintageColorway"),expected);
 }
});

test("Oat & Plum text and controls retain contrast on every base surface",()=>{
 const css=readFileSync("src/app/vintage-theme.css","utf8");
 const luminance=hex=>{const c=hex.slice(1).match(/../g).map(v=>parseInt(v,16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);return c[0]*.2126+c[1]*.7152+c[2]*.0722;};
 const contrast=(a,b)=>(Math.max(luminance(a),luminance(b))+.05)/(Math.min(luminance(a),luminance(b))+.05);
 const blocks=[...css.matchAll(/html[^{}]*data-vintage-colorway="oat-plum"\]\s*\{([^}]+)\}/g)];
 assert.equal(blocks.length,2);
 for(const block of blocks){
 const colors=Object.fromEntries([...block[1].matchAll(/--([\w-]+):(#\w{6})[;]/g)].map(m=>[m[1],m[2]]));
 for(const background of ["surface-canvas","surface-card","surface-soft","surface-tint","surface-warm"])for(const foreground of ["text-primary","text-secondary","text-tertiary","accent-primary","state-danger","state-success","state-warning","state-info"].filter(key=>colors[key])) assert(contrast(colors[foreground],colors[background])>=4.5,foreground+" on "+background);
 assert(contrast(colors["action-primary"],colors["action-primary-ink"])>=4.5);
 for(const background of ["surface-card","surface-soft","surface-tint"])assert(contrast(colors["border-control"],colors[background])>=3,"control boundary on "+background);
 }
});

test("Oat & Plum dark surfaces share neutral gray bases and retain distinct accents",()=>{
 const css=readFileSync("src/app/vintage-theme.css","utf8");
 const block=css.match(/html\[data-design-theme="vintage"\]\[data-theme\]\[data-mode="dark"\]\[data-vintage-colorway="oat-plum"\]\s*\{([^}]+)\}/)[1];
 const hex=Object.fromEntries([...block.matchAll(/--([\w-]+):(#\w{6})[;]/g)].map(m=>[m[1],m[2]]));
 const rgb=Object.fromEntries([...block.matchAll(/--([\w-]+):(\d+ \d+ \d+)[;]/g)].map(m=>[m[1],m[2]]));
 const channels=value=>value.slice(1).match(/../g).map(part=>parseInt(part,16));
 for(const role of ["canvas","card","raised","soft","tint","warm","lavender"]){
  const values=channels(hex["surface-"+role]);assert.equal(new Set(values).size,1,role+" must remain neutral");
  if(rgb["surface-"+role+"-rgb"])assert.equal(rgb["surface-"+role+"-rgb"],values.join(" "),role+" opacity layers must match");
 }
 for(const role of ["shell","header","chat"])assert.equal(rgb["surface-"+role+"-rgb"],channels(hex["surface-canvas"]).join(" "));
 assert(channels(hex["surface-canvas"])[0]<channels(hex["surface-card"])[0]);
 assert(channels(hex["surface-card"])[0]<channels(hex["surface-raised"])[0]);
 const plum=channels(hex["accent-primary"]),blue=channels(hex["state-info"]);
 assert(plum[2]>plum[1]&&plum[0]>plum[1],"Plum remains recognisable");
 assert.equal(hex["state-info"],"#bdcfe2","Mist Blue retains the supplied pigment");
 assert(blue[2]-blue[0]>30,"Mist Blue remains a visible accent");
});

test("first paint resolves independent theme and shared Home fonts, preserving inherited settings",()=>{
 const profiles={vintage:{body:{chineseFont:"chiron",englishFont:"cormorant"},home:{englishFont:"nunito",chineseFont:"bad"},customHome:true},spectrum:{body:{englishFont:"polyamine"},home:{englishFont:"cormorant"},customHome:false}};
 for(const [theme,zh,en,home] of [["vintage","chiron","cormorant","nunito"],["spectrum","lxgw","polyamine",undefined]]){
  const f=runtime({"evaorbit.localDesignTheme":theme,"evaorbit.themeFonts.v1":JSON.stringify(profiles),"evaorbit.chineseFont":"lxgw","evaorbit.englishFont":"zen"});
  const root={dataset:{},style:{}};
  runInNewContext(readFileSync("public/theme-init.js","utf8"),{document:{documentElement:root,querySelector:()=>null},localStorage:f.storage,matchMedia:()=>({matches:false})});
  assert.equal(root.dataset.designTheme,theme);
  assert.equal(root.dataset.chineseFont,zh);
  assert.equal(root.dataset.englishFont,en);
  assert.equal(root.dataset.homeEnglishFont,home);
  assert.equal(root.dataset.homeChineseFont,undefined);
  assert.equal(root.dataset.baseEnglishFont,"nunito");
  assert.equal(root.dataset.baseChineseFont,"lxgw");
 }
 const f=runtime({"evaorbit.themeFonts.v1":"{broken","evaorbit.englishFont":"cormorant"});
 const root={dataset:{},style:{}};
 runInNewContext(readFileSync("public/theme-init.js","utf8"),{document:{documentElement:root,querySelector:()=>null},localStorage:f.storage,matchMedia:()=>({matches:false})});
 assert.equal(root.dataset.englishFont,"cormorant");
 assert.equal(root.dataset.homeEnglishFont,undefined);
});
