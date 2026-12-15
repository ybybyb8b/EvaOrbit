import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import ts from "typescript";

test("shared appearance controls retain all values; local saves never call the cloud", async () => {
  for (const localOnly of [true, false]) {
    const updates=[], requests=[], states=[]; let cursor=0,fail=false,theme="vintage";
    const preference={appearanceMode:"system",vintageColorway:"oat-plum",language:"en",english:true,loadFailed:true,chineseFont:"canger",englishFont:"ibm",setPreferences:value=>{if(fail)throw Error("Storage unavailable");updates.push(value);}};
    const jsx=(type,props)=>({type,props});
    const imported={"./palette-settings":{PaletteSettings:"palette"},"./disclosure":{Disclosure:"disclosure"},"./settings-detail":{SettingsSection:"section"},"./floating-ball-preference":{useFloatingBallPreference:()=>({visible:true,setVisible:()=>{}})},"@/lib/theme":{VINTAGE_COLORWAYS:["oat-plum","rose-garden"],APPEARANCE_MODES:["system","light","dark"]},"@/lib/theme-runtime":{subscribeDesignTheme:()=>()=>{},readDesignTheme:()=>theme,saveDesignTheme:value=>{theme=value;}},react:{useSyncExternalStore:(_subscribe,getSnapshot)=>getSnapshot(),useState(initial){const i=cursor++;if(!(i in states))states[i]=initial;return[states[i],value=>states[i]=value];}},"react/jsx-runtime":{jsx,jsxs:jsx},"@/components/locale-controller":{useLocale:()=>preference},"@/components/error-notice":{ErrorNotice:"error"},"@/components/action-toast":{ToastNotice:"toast"},"@/lib/locale":{UI_LANGUAGES:["zh-CN","en"]},"./theme-font-settings":{ThemeFontSettings:"themeFonts"}};
    const loaded={};
    const code=ts.transpileModule(readFileSync("src/components/appearance-settings.tsx","utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX}}).outputText;
    new Function("require","exports","fetch",code)(name=>{assert(name in imported,name);return imported[name];},loaded,async(url,options)=>{requests.push({url,...options});return{ok:true};});
    const tree=loaded.AppearanceSettings({localOnly});
    const nodes=node=>!node||typeof node!=="object"?[]:Array.isArray(node)?node.flatMap(nodes):[node,...nodes(node.props?.children)];
    const buttons=nodes(tree).filter(node=>node.type==="button");
    assert.match(nodes(tree).find(node=>node.type==="error").props.children,/Could not load appearance settings/);
    assert.equal(buttons.length,9);
    assert.deepEqual(nodes(tree).filter(node=>node.props?.["data-colorway"] && node.props["aria-hidden"]==="true").map(node=>node.props["data-colorway"]),["oat-plum","rose-garden"]);
    assert(!nodes(tree).some(node=>node.type==="disclosure" && node.props.title==="Colorway"));
    const subtitles=nodes(tree).filter(node=>node.type==="small");
    assert.equal(subtitles.length,5);
    assert(subtitles.every(node=>node.props.className==="sr-only"),"Redundant subtitles stay available to accessibility without remaining visible");
    const boundary=nodes(tree).find(node=>node.type==="section"&&node.props.title==="Display").props.description;
    assert.match(boundary,localOnly?/Saved on this device/:/language and display mode sync/);
    const floatingDescription=nodes(tree).find(node=>node.props?.id==="floating-ball-description");
    assert.equal(floatingDescription.props.className,"sr-only");
    assert.match(floatingDescription.props.children,/conversations keep running/);

    const text=node=>typeof node==="string"?node:Array.isArray(node)?node.map(text).join(""):text(node?.props?.children??"");
    assert.equal(buttons.find(node=>text(node)==="Vintage").props["aria-pressed"],true);
    buttons.find(node=>text(node).startsWith("Spectrum")).props.onClick();
    cursor=0;
    const spectrumNodes=nodes(loaded.AppearanceSettings({localOnly}));
    assert.equal(spectrumNodes.find(node=>node.type==="button" && text(node).startsWith("Spectrum")).props["aria-pressed"],true);
    assert(!spectrumNodes.some(node=>node.type==="disclosure" && node.props.title==="Colorway"));
    assert.deepEqual(requests,[],"theme selection is saved on the device without a cloud write");
    assert.deepEqual(updates,[],"switching design must not overwrite colorway, fonts or other appearance settings");
    spectrumNodes.find(node=>node.type==="button" && text(node)==="Vintage").props.onClick();
    assert.equal(theme,"vintage");
    await buttons.find(node=>text(node).startsWith("Dark")).props.onClick();
    assert.deepEqual(updates,[{appearanceMode:"dark",vintageColorway:"oat-plum",uiLanguage:"en",chineseFont:"canger",englishFont:"ibm"}]);
    assert.equal(requests.length,localOnly?0:1);
    if(!localOnly){assert.equal(requests[0].method,"PATCH");assert.deepEqual(JSON.parse(requests[0].body),updates[0]);}
    const fontSettings=nodes(tree).find(node=>node.type==="themeFonts");
    assert.deepEqual(fontSettings.props.defaults,{chineseFont:"canger",englishFont:"ibm"});
    assert.equal(fontSettings.props.theme,"vintage");
    assert.equal(spectrumNodes.find(node=>node.type==="themeFonts").props.theme,"spectrum");
    const afterFonts=requests.length;
    assert.equal(buttons.find(node=>text(node)==="Oat & Plum").props["aria-pressed"],true);
    assert(!spectrumNodes.some(node=>node.type==="button" && text(node)==="Rose Garden"));
    await buttons.find(node=>text(node)==="Rose Garden").props.onClick();
    assert.deepEqual(updates.at(-1),{...updates[0],appearanceMode:"system",vintageColorway:"rose-garden"});
    assert.equal(requests.length,afterFonts,"colorway stays on this device");
    fail=true;
    await buttons.find(node=>text(node).startsWith("Dark")).props.onClick();
    assert.equal(requests.length,afterFonts,"a failed local save must not be followed by a cloud write");
    assert(states.includes("Storage unavailable"));
  }
});
