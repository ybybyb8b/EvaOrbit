import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { spawnSync } from "node:child_process";
import test from "node:test";

test("navigation API persists through two repository readers, preserves other preferences, and rejects invalid input", () => {
  const directory = mkdtempSync(path.join(os.tmpdir(), "eo-navigation-"));
  try {
    const result = spawnSync(process.execPath, ["--conditions=react-server", "--experimental-loader", pathToFileURL(path.resolve("scripts/typescript-test-loader.mjs")).href, "--input-type=module", "--eval", `
      import assert from "node:assert/strict";
      const db=await import('./src/lib/db.ts');
      db.updateAppearancePreferences({appearanceMode:'dark',uiLanguage:'en',chineseFont:'canger',englishFont:'zen'});
      const {readFileSync}=await import('node:fs'),ts=(await import('typescript')).default;
      const {getRepository}=await import('./src/lib/repositories/index.ts'),{normalizeNavigationOrder}=await import('./src/lib/navigation-order.ts'),{ValidationError}=await import('./src/lib/validation.ts');
      const route={},imports={'next/server':{NextResponse:Response},'@/lib/api':{apiError:error=>Response.json({error:error.message},{status:error instanceof ValidationError?400:500})},'@/lib/repositories':{getRepository},'@/lib/navigation-order':{normalizeNavigationOrder},'@/lib/validation':{ValidationError}};
      new Function('require','exports',ts.transpileModule(readFileSync('src/app/api/preferences/navigation/route.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText)(name=>imports[name],route);
      const initial=await (await route.GET(new Request('http://localhost/api/preferences/navigation'))).json();assert.equal(initial.order[1],'/inbox');
      const saved=await route.PATCH(new Request('http://localhost/api/preferences/navigation',{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({order:['/media','/inbox','/future']})}));
      assert.equal(saved.status,200);
      const second=await (await route.GET(new Request('http://localhost/api/preferences/navigation'))).json();assert.deepEqual(second.order.slice(0,3),['/media','/inbox','/future']);
      assert.equal(db.getUiPreferences().appearanceMode,'dark');
      for(const order of [null,{},['https://invalid'],['/tasks?account=other'],Array(257).fill('/media')]) {
        const response=await route.PATCH(new Request('http://localhost/api/preferences/navigation',{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({order})}));assert.equal(response.status,400);
      }
      // Exercise an upgrade from the immediately preceding schema, without touching a real DB.
      const {DatabaseSync}=await import('node:sqlite');const c=new DatabaseSync(process.env.EVAORBIT_SQLITE_PATH);
      c.exec('ALTER TABLE ui_preferences DROP COLUMN navigation_order; DELETE FROM migrations WHERE version=109;');c.close();
      console.log('API and isolated upgrade fixture passed');
    `], { cwd: process.cwd(), encoding: "utf8", env: { ...process.env, NODE_ENV:"development", EVAORBIT_DATA_BACKEND:"sqlite", EVAORBIT_SQLITE_PATH:path.join(directory,"test.db"), VERCEL:"" } });
    assert.equal(result.status,0,result.stderr||result.stdout);
    const again=spawnSync(process.execPath,["--conditions=react-server","--experimental-loader",pathToFileURL(path.resolve("scripts/typescript-test-loader.mjs")).href,"--input-type=module","--eval",`import assert from 'node:assert/strict';const db=await import('./src/lib/db.ts');assert.equal(db.getNavigationOrder()[1],'/inbox');assert.equal(db.getUiPreferences().appearanceMode,'dark');`],{cwd:process.cwd(),encoding:"utf8",env:{...process.env,NODE_ENV:"development",EVAORBIT_DATA_BACKEND:"sqlite",EVAORBIT_SQLITE_PATH:path.join(directory,"test.db"),VERCEL:""}});
    assert.equal(again.status,0,again.stderr||again.stdout);
  } finally { rmSync(directory,{recursive:true,force:true}); }
});
