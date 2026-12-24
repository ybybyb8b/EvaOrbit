import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";
import { importPalette } from "../src/lib/palette.ts";
import { launchColors } from "../src/lib/launch-palette.ts";

test("launch overrides survive theme generation, backups and single-field reset", () => {
  const scope = "vintage/light";
  const overrides = importPalette('{"launchPlanet":"#abc","launchStars":"#fff"}', scope, {});
  const generated = importPalette("#52796F",scope,overrides);
  const backup = JSON.stringify({format:"evaorbit.palette.v1",scope,colors:generated});
  const restored = importPalette(backup,scope,{});
  const colors = launchColors({},restored);
  assert.equal(colors.launchBackground,generated.canvas);
  assert.equal(colors.launchPlanet,"#aabbcc");
  assert.equal(colors.launchStars,"#ffffff");
  assert.equal(colors.launchOrbit,"#52796F");
  assert.equal(colors.launchButton,generated.accent);
  delete restored.launchPlanet;
  assert.equal(launchColors({},restored).launchPlanet,generated.hover);
  assert.throws(()=>importPalette('{"launchPlanet":"#Z12345"}',scope,{}));
});

test("only capable Hosts receive both launch palettes, including after save and theme switch", async () => {
  const source = readFileSync("src/components/theme-controller.tsx","utf8");
  const code = ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
  const calls = [], events = new EventTarget(), palettes = {light:{},dark:{}};
  let cleanup, onTheme, version, artworkVersion;
  const dataset = {};
  const imports = {
    react:{useEffect:start=>{cleanup=start();}},
    "./locale-controller":{useLocale:()=>({appearanceMode:"system"})},
    "@/lib/theme-runtime":{applyAppearance(){},subscribeDesignTheme:callback=>{onTheme=callback;return ()=>{};}},
    "@/lib/launch-palette":{launchPalettes:()=>palettes},
  };
  const loaded = {};
  events.matchMedia=()=>new EventTarget();
  events.evaPalette={};
  new Function("require","exports","window","document",code)(key=>imports[key],loaded,events,{documentElement:{dataset}});
  loaded.ThemeController();
  assert.equal(calls.length,0);
  events.EvaOrbitNative={async call(method,params){
    if(method==="host.getInfo") return {ok:true,result:{methods:["appearance.setPreference"],launchPaletteVersion:version,launchArtworkVersion:artworkVersion}};
    assert.equal(method,"appearance.setPreference");
    calls.push(params);
    return {ok:true};
  }};
  events.dispatchEvent(new Event("evaorbit:native-ready"));
  await Promise.resolve();
  assert.deepEqual(calls,[{appearanceMode:"system"}]);
  version=1;
  events.dispatchEvent(new Event("evaorbit:palette-saved"));
  await Promise.resolve();
  onTheme();
  await Promise.resolve();
  assert.deepEqual(calls.slice(1),Array(2).fill({appearanceMode:"system",palettes}));
  artworkVersion=1;
  dataset.designTheme="spectrum";
  onTheme(); await Promise.resolve();
  assert.deepEqual(calls.at(-1),{appearanceMode:"system",palettes,launchArtwork:"spectrum"});
  dataset.designTheme="vintage";
  onTheme(); await Promise.resolve();
  assert.deepEqual(calls.at(-1),{appearanceMode:"system",palettes,launchArtwork:"classic"});
  onTheme();
  cleanup();
  events.dispatchEvent(new Event("evaorbit:palette-saved"));
  await Promise.resolve();
  assert.equal(calls.length,5);
});
