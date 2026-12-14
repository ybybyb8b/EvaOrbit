import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {pathToFileURL} from 'node:url';
import {DatabaseSync} from 'node:sqlite';
import assert from 'node:assert/strict';
import test from 'node:test';
import {readBackupArchive} from '../src/lib/backup-archive.ts';
import {inspectEncryptedBackup,restoreIsolatedBackup} from './backup-tool.mjs';
import {BACKUP_TABLES,sanitizeExportRow,normalizeBackupRowForSqlite} from '../src/lib/data-backup.ts';
import {describeBusinessAsset} from '../src/lib/business-assets.ts';

test('encrypted disaster recovery: source DB, Storage and clear ZIP removed, all rows and original bytes reopen through business readers',async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'eo-unified-disaster-')),source=path.join(dir,'source');fs.mkdirSync(source);
 const password='synthetic-only disaster recovery password',archive=path.join(dir,'source.zip'),encrypted=path.join(dir,'backup.eobak'),target=path.join(dir,'new-environment');
 const env={...process.env,NODE_ENV:'development',VERCEL:'',EVAORBIT_DATA_BACKEND:'sqlite',EVAORBIT_SQLITE_PATH:path.join(source,'source.db')};
 const kinds=['tracker','cat','relation','media','subscription','software','avatar'];
 for(const kind of kinds){const a=describeBusinessAsset({kind,id:kind==='avatar'?'user':1,key:kind==='subscription'||kind==='software'?'00000000-0000-4000-8000-000000000001.png':'png'});env[a.directoryEnv]=path.join(source,a.directory);}
 const loader=pathToFileURL(path.resolve('scripts/typescript-test-loader.mjs')).href;
 const run=(code,config)=>spawnSync(process.execPath,['--experimental-loader',loader,'--input-type=module','--eval',code],{env:config,encoding:'utf8'});
 try{
  const seed=run("import {createImageBackup} from './scripts/backup-image-fixture.mjs';await createImageBackup(process.env.ARCHIVE);",{...env,ARCHIVE:archive});assert.equal(seed.status,0,seed.stderr);
  const expected=await readBackupArchive(archive,path.join(dir,'expected'));
  const created=spawnSync(process.execPath,['scripts/backup-tool.mjs','create',archive,encrypted],{encoding:'utf8',input:password+'\n',env:{...process.env,NODE_ENV:'test'}});assert.equal(created.status,0,created.stderr);
  fs.rmSync(source,{recursive:true,force:true});fs.unlinkSync(archive);
  await assert.rejects(restoreIsolatedBackup(encrypted,'incorrect password',target));assert(!fs.existsSync(target));
  const preview=await inspectEncryptedBackup(encrypted,password,path.join(dir,'preview'));assert.equal(preview.manifest.assets.length,7);assert(!fs.existsSync(target));
  const report=await restoreIsolatedBackup(encrypted,password,target);assert.equal(report.images,7);
  await assert.rejects(restoreIsolatedBackup(encrypted,password,target),/must not exist/);
  const db=new DatabaseSync(path.join(target,'database.sqlite'),{readOnly:true});
  assert.equal(db.prepare('PRAGMA integrity_check').get().integrity_check,'ok');assert.equal(db.prepare('PRAGMA foreign_key_check').all().length,0);
  for(const table of BACKUP_TABLES){const rows=db.prepare(`SELECT * FROM "${table}"`).all().map(row=>sanitizeExportRow(table,row));const expectedRows=expected.backup.resources[table].map(row=>normalizeBackupRowForSqlite(table,row));assert.equal(rows.length,expectedRows.length,table);for(const row of expectedRows)assert(rows.some(actual=>Object.entries(row).every(([key,value])=>JSON.stringify(actual[key])===JSON.stringify(value))),table);}
  db.close();
  const restoredEnv={...env,EVAORBIT_SQLITE_PATH:path.join(target,'database.sqlite')};for(const kind of kinds){const a=describeBusinessAsset({kind,id:kind==='avatar'?'user':1,key:kind==='subscription'||kind==='software'?'00000000-0000-4000-8000-000000000001.png':'png'});restoredEnv[a.directoryEnv]=path.join(target,'assets',a.directory);}
  const readers=run(`import assert from 'node:assert/strict';import fs from 'node:fs';import path from 'node:path';
   import {readTrackerIcon} from './src/lib/services/tracker-icon.ts';import {readCatAvatar} from './src/lib/services/cat-avatar.ts';import {readRelationPhoto} from './src/lib/services/relation-photo.ts';import {readMediaCover} from './src/lib/services/media-cover.ts';import {readSubscriptionIcon} from './src/lib/services/subscription-icon.ts';import {readSoftwareLibraryIcon} from './src/lib/services/software-library-icon.ts';import {readAvatar} from './src/lib/services/avatar.ts';
   const manifest=JSON.parse(fs.readFileSync(process.env.MANIFEST,'utf8'));const readers={tracker:ref=>readTrackerIcon(ref.id),cat:ref=>readCatAvatar(ref.id),relation:ref=>readRelationPhoto(ref.id),media:ref=>readMediaCover(ref.id),subscription:ref=>readSubscriptionIcon(ref.id,ref.key),software:ref=>readSoftwareLibraryIcon(ref.id,ref.key),avatar:ref=>readAvatar(ref.id)};
   for(const ref of manifest.assets){const image=await readers[ref.kind](ref);assert(image);assert.deepEqual(Buffer.from(image.bytes),fs.readFileSync(path.join(process.env.EXPECTED,ref.path)));}
  `,{...restoredEnv,MANIFEST:path.join(dir,'expected','manifest.json'),EXPECTED:path.join(dir,'expected')});assert.equal(readers.status,0,readers.stderr);
 }finally{fs.rmSync(dir,{recursive:true,force:true,maxRetries:5,retryDelay:50});}
});
