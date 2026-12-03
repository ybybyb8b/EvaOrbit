import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,readFileSync} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {spawnSync} from 'node:child_process';
import {runInNewContext} from 'node:vm';
import test from 'node:test';
import {PGlite} from '@electric-sql/pglite';

test('new Chinese fonts survive first paint in either interface language',()=>{
 for(const font of ['chiron','zhisong']) for(const language of ['en','zh-CN']) {
  const root={dataset:{},style:{}};
  runInNewContext(readFileSync('public/theme-init.js','utf8'),{document:{documentElement:root,querySelector:()=>null},localStorage:{getItem:key=>({'evaorbit.chineseFont':font,'evaorbit.uiLanguage':language}[key]??null)},matchMedia:()=>({matches:false})});
  assert.equal(root.dataset.chineseFont,font);assert.equal(root.lang,language);
 }
});

test('SQLite upgrades existing Chinese font checks without changing other preferences',()=>{
 const directory=mkdtempSync(path.join(os.tmpdir(),'eo-chinese-fonts-'));
 const run=program=>{
  const result=spawnSync(process.execPath,['--conditions=react-server','--experimental-loader',pathToFileURL(path.resolve('scripts/typescript-test-loader.mjs')).href,'--input-type=module','--eval',program],{cwd:process.cwd(),encoding:'utf8',env:{...process.env,NODE_ENV:'development',EVAORBIT_DATA_BACKEND:'sqlite',EVAORBIT_SQLITE_PATH:path.join(directory,'test.db'),VERCEL:''}});
  assert.equal(result.status,0,result.stderr||result.stdout);return JSON.parse(result.stdout.trim().split(/\r?\n/).at(-1));
 };
 try {
  const before=run(`const db=await import('./src/lib/db.ts');db.updateAppearancePreferences({appearanceMode:'dark',uiLanguage:'en',chineseFont:'lxgw',englishFont:'ibm'});db.updateNavigationOrder(['/media','/inbox']);const {DatabaseSync}=await import('node:sqlite');const c=new DatabaseSync(process.env.EVAORBIT_SQLITE_PATH);const before=c.prepare('SELECT * FROM ui_preferences').get();const schema=c.prepare("SELECT sql FROM sqlite_master WHERE name='ui_preferences'").get().sql.replace("'ibm','chiron','zhisong'","'ibm'").replace(/CREATE TABLE \\"?ui_preferences\\"?/, 'CREATE TABLE old_preferences');c.exec('BEGIN;'+schema+';INSERT INTO old_preferences SELECT * FROM ui_preferences;DROP TABLE ui_preferences;ALTER TABLE old_preferences RENAME TO ui_preferences;DELETE FROM migrations WHERE version=110;COMMIT;');c.close();console.log(JSON.stringify(before));`);
  const after=run(`const db=await import('./src/lib/db.ts');const {DatabaseSync}=await import('node:sqlite');const c=new DatabaseSync(process.env.EVAORBIT_SQLITE_PATH);const before=c.prepare('SELECT * FROM ui_preferences').get();for(const chineseFont of ['chiron','zhisong']){const result=db.updateAppearancePreferences({...db.getUiPreferences(),chineseFont});if(result.chineseFont!==chineseFont)throw Error('Font lost');}let rejected=false;try{c.exec("UPDATE ui_preferences SET chinese_font='invalid'")}catch{rejected=true}if(!rejected)throw Error('Invalid font accepted');c.close();console.log(JSON.stringify(before));`);
  assert.deepEqual(after,before);
 }finally{rmSync(directory,{recursive:true,force:true});}
});

test('Postgres font migration preserves stored values and allows only supported fonts',async()=>{
 const db=new PGlite();
 try {
  await db.exec("CREATE TABLE ui_preferences(user_id text PRIMARY KEY,chinese_font text NOT NULL CHECK(chinese_font IN ('canger','lxgw','alimama','ibm')), note text);INSERT INTO ui_preferences VALUES('owner','lxgw','retain me');");
  const migration=readFileSync('supabase/migrations/202612030002_chinese_fonts.sql','utf8');await db.exec(migration);await db.exec(migration);
  assert.deepEqual((await db.query('SELECT * FROM ui_preferences')).rows,[{user_id:'owner',chinese_font:'lxgw',note:'retain me'}]);
  for(const font of ['chiron','zhisong'])await db.query('UPDATE ui_preferences SET chinese_font=$1',[font]);
  await assert.rejects(db.exec("UPDATE ui_preferences SET chinese_font='invalid'"),/check constraint/);
 }finally{await db.close();}
});
