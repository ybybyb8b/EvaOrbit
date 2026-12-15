import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { names, parsePalette, contrast, importPalette, paletteTemplate } from "../src/lib/palette.ts";

test("templates, partial edits and complete backups round trip for each supported theme", () => {
  assert.equal(new Set(names).size,names.length);
  for (const theme of ["vintage","rose-garden","spectrum"]) for (const mode of ["light","dark"]) {
    const scope = theme + "/" + mode;
    const template = paletteTemplate(scope,{accent:"#334455",info:""});
    assert.deepEqual(importPalette(JSON.stringify(template),scope,{}),template);
    const generated = importPalette("#345",scope,{});
    assert.equal("timelinePerson" in generated,theme === "spectrum");
    assert.equal("date" in generated,true);
    assert.equal(generated.graphPerson.length,7);
    assert.deepEqual(importPalette('{"plot":"#fff"}',scope,generated),{...generated,plot:"#ffffff"});
    for (const colors of [{}, {sleep:"#abcdef"}, generated]) {
      const backup = JSON.stringify({format:"evaorbit.palette.v1",scope,colors});
      assert.deepEqual(importPalette(backup,scope,{nav:"#ffffff"}),colors);
      assert.throws(() => importPalette(backup,"wrong",{}));
    }
  }
});

test("single colors generate complete, readable palettes and JSON only replaces named colors", () => {
  for (const dark of [false,true]) for (const seed of ["#fff","#000","#52796f","#e87"]) {
    const colors = parsePalette(seed,dark);
    assert.deepEqual(Object.keys(colors).sort(), names.filter(key => !key.startsWith("launch")).sort());
    assert.deepEqual(parsePalette(JSON.stringify(colors),dark),colors);
    assert.ok(contrast(colors.text, colors.canvas) >= 4.5);
    assert.ok(contrast(colors.ink, colors.accent) >= 4.5);
    for (const key of ["success","info","danger","warning","plot","focus"]) {
      assert.ok(contrast(colors[key],colors.canvas) >= 4.5, key);
    }
  }
  assert.deepEqual(parsePalette('{"sleep":"#def"}',false), {sleep:"#ddeeff"});
  for (const input of ["", "null","[]","{}",'{"text":"#fff","bad":"#fff"}','{"accent":"url(x)"}','{"__proto__":"#fff"}']) {
    assert.throws(() => parsePalette(input,false));
  }
});

test("first paint, mode isolation, storage failures, and recovery use the same palette", () => {
  const saved = new Map();
  const styles = new Map();
  const root = {dataset:{},style:{setProperty:(k,v)=>styles.set(k,v),removeProperty:k=>styles.delete(k)}};
  const context = {
    window:{}, document:{documentElement:root,querySelector:()=>null,
      createElement:()=>({dataset:{},remove(){}}),body:{append(){}}},
    localStorage:{getItem:k=>saved.get(k),setItem:(k,v)=>saved.set(k,v),removeItem:k=>saved.delete(k)},
    matchMedia:()=>({matches:false}),
    getComputedStyle:()=>({getPropertyValue:key=>key==="--state-info" ? "" : "#abcdef"}),
  };
  saved.set("evaorbit.palette.v1.vintage.light",'{"sleep":"#778899","accent":"#123456","text":"bad"}');
  runInNewContext(readFileSync("public/theme-init.js","utf8"),context);
  const api = context.window.evaPalette;
  assert.equal(styles.get("--accent-rgb"),"18 52 86");
  const preview=api.variables({accent:"#123abc",date:"#112233",nav:"#225577",log:"#ab3377"});
  assert.equal(preview["--vintage-disc-selected"],"#123abc");
  assert.equal(preview["--colorway-log-disc"],"#ab3377");
  assert.match(preview["--colorway-nav-material"],/34 85 119/);
  assert.match(preview["--colorway-date-shell-material"],/17 34 51/);
  assert.equal(styles.get("--accent-primary"),"#123456");
  assert.equal(api.read().log,undefined);
  api.save({accent:"#abcdef"},"dark");
  assert.equal(api.read("dark").accent,"#abcdef");
  assert.equal(styles.get("--accent-primary"),"#123456");
  api.save({},"dark");
  assert.equal(root.dataset.customHealth,"sleep");
  assert.ok(!styles.has("--text-primary"));
  assert.deepEqual(Object.keys(api.defaults()).sort(),[...names].sort());
  const defaults = {"--health-weight-surface":"#353230","--health-weight-tone":"#d7bc85","--sp-rose":"#77566d"};
  context.getComputedStyle=()=>({getPropertyValue:key=>defaults[key]??""});
  assert.equal(api.defaults("dark","rose-garden").weight,"#353230");
  assert.equal(api.defaults("dark","vintage").weight,"#d7bc85");
  assert.equal(api.defaults("dark","spectrum").weight,"#77566d");
  api.save({focus:"#ff0000",accent:"#123456",timelinePerson:"#000001",graphPerson:"#000002"});
  assert.equal(styles.get("--timeline-person"),"#000001");
  assert.equal(styles.get("--graph-person"),"#000002");
  assert.equal(styles.get("--focus-ring"),"#ff0000");
  assert.equal(styles.get("--accent-primary"),"#123456");
  root.dataset.mode="dark";
  api.apply();
  assert.equal(styles.size,0);
  assert.equal(root.dataset.customHealth,undefined);
  api.save({card:"#dddddd"});
  root.dataset.vintageColorway="rose-garden";
  api.apply();
  assert.equal(styles.size,0);
  api.save({card:"#303030"});
  assert.equal(api.read("dark","vintage").card,"#dddddd");
  assert.equal(api.read("dark","rose-garden").card,"#303030");
  assert.equal(api.read("light").accent,undefined);
  root.dataset.designTheme="spectrum";
  api.apply();
  assert.equal(styles.size,0);
  root.dataset.designTheme="vintage";
  api.apply();
  assert.equal(styles.get("--surface-card"),"#303030");
  root.dataset.vintageColorway="oat-plum";
  api.apply();
  assert.equal(styles.get("--surface-card"),"#dddddd");
  context.localStorage.setItem=()=>{throw Error("quota");};
  assert.throws(()=>api.save({card:"#eeeeee"}));
  assert.equal(styles.get("--surface-card"),"#dddddd");
  api.save({});
  assert.equal(styles.size,0);
});
