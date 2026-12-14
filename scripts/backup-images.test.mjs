import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {pathToFileURL} from 'node:url';
import test from 'node:test';
import {DatabaseSync} from 'node:sqlite';
import {readBackupArchive} from '../src/lib/backup-archive.ts';
import {describeBusinessAsset} from '../src/lib/business-assets.ts';

test('restore recovers original images after source storage is removed; actual module readers return identical bytes',async()=>{
 fs.mkdirSync('tmp',{recursive:true});const dir=fs.mkdtempSync(path.resolve('tmp/eo-image-recovery-'));
 const envFor=folder=>({...process.env,NODE_ENV:'development',VERCEL:'',EVAORBIT_DATA_BACKEND:'sqlite',EVAORBIT_SQLITE_PATH:path.join(dir,folder,'test.db'),...Object.fromEntries(['TRACKER_ICON','CAT_AVATAR','RELATION_PHOTO','MEDIA_COVER','SUBSCRIPTION_ICON','SOFTWARE_ICON','AVATAR'].map(key=>['EVAORBIT_'+key+'_DIR',path.join(dir,folder,key)]))});
 const run=(code,env)=>spawnSync(process.execPath,['--experimental-loader',pathToFileURL(path.resolve('scripts/typescript-test-loader.mjs')).href,'--input-type=module','--eval',code],{encoding:'utf8',env});
 try{
  fs.mkdirSync(path.join(dir,'source'));fs.mkdirSync(path.join(dir,'target'));
  const archive=path.join(dir,'backup.zip');
  const seed=run("import {createImageBackup} from './scripts/backup-image-fixture.mjs';await createImageBackup(process.env.ARCHIVE);",{...envFor('source'),ARCHIVE:archive});assert.equal(seed.status,0,seed.stderr||seed.stdout);
  const unpacked=await readBackupArchive(archive,path.join(dir,'unpacked'));assert.equal(unpacked.manifest.assets.length,7);
  fs.rmSync(path.join(dir,'source'),{recursive:true,force:true});
  const initialize=run("import './src/lib/db.ts';",envFor('target'));assert.equal(initialize.status,0,initialize.stderr);
  const restored=spawnSync(process.execPath,['scripts/restore-backup.mjs',archive,'--replace'],{encoding:'utf8',env:envFor('target')});assert.equal(restored.status,0,restored.stderr||restored.stdout);assert.match(restored.stdout,/7 image references/);
  const read=run(`
   import assert from 'node:assert/strict';import fs from 'node:fs';import path from 'node:path';
   import {readBackupArchive} from './src/lib/backup-archive.ts';import {describeBusinessAsset} from './src/lib/business-assets.ts';
   import {readTrackerIcon} from './src/lib/services/tracker-icon.ts';import {readCatAvatar} from './src/lib/services/cat-avatar.ts';import {readRelationPhoto} from './src/lib/services/relation-photo.ts';import {readMediaCover} from './src/lib/services/media-cover.ts';import {readSubscriptionIcon} from './src/lib/services/subscription-icon.ts';import {readSoftwareLibraryIcon} from './src/lib/services/software-library-icon.ts';import {readAvatar} from './src/lib/services/avatar.ts';
   const {manifest}=await readBackupArchive(process.env.ARCHIVE,process.env.VERIFY);
   for(const ref of manifest.assets){const readers={tracker:()=>readTrackerIcon(ref.id),cat:()=>readCatAvatar(ref.id),relation:()=>readRelationPhoto(ref.id),media:()=>readMediaCover(ref.id),subscription:()=>readSubscriptionIcon(ref.id,ref.key),software:()=>readSoftwareLibraryIcon(ref.id,ref.key),avatar:()=>readAvatar(ref.id)};
    const image=await readers[ref.kind]();assert(image,ref.kind);assert.deepEqual(Buffer.from(image.bytes),fs.readFileSync(path.join(process.env.VERIFY,ref.path)));assert.equal(image.mime,describeBusinessAsset(ref).mime);}
  `,{...envFor('target'),ARCHIVE:archive,VERIFY:path.join(dir,'verify')});assert.equal(read.status,0,read.stderr||read.stdout);
  // A database failure must leave the existing image files and rows intact.
  const db=new DatabaseSync(envFor('target').EVAORBIT_SQLITE_PATH);db.exec("CREATE TRIGGER fail_backup_restore BEFORE INSERT ON trackers BEGIN SELECT RAISE(ABORT,'restore rejected');END");db.close();
  const before=unpacked.manifest.assets.map(ref=>{const asset=describeBusinessAsset(ref);return {target:path.join(envFor('target')[asset.directoryEnv],asset.localPath),bytes:fs.readFileSync(path.join(envFor('target')[asset.directoryEnv],asset.localPath))};});
  const rejected=spawnSync(process.execPath,['scripts/restore-backup.mjs',archive,'--replace'],{encoding:'utf8',env:envFor('target')});assert.notEqual(rejected.status,0);assert.match(rejected.stderr,/restore rejected/);for(const file of before)assert.deepEqual(fs.readFileSync(file.target),file.bytes);
  const broken=before.find(file=>file.target.includes('MEDIA_COVER'));fs.unlinkSync(broken.target);fs.mkdirSync(broken.target);
  fs.writeFileSync(before[0].target,'preserve previous image bytes');
  const existing=new DatabaseSync(envFor('target').EVAORBIT_SQLITE_PATH);existing.exec("DROP TRIGGER fail_backup_restore;UPDATE trackers SET name='Keep existing name'");existing.close();
  const failedFiles=spawnSync(process.execPath,['scripts/restore-backup.mjs',archive,'--replace'],{encoding:'utf8',env:envFor('target')});assert.notEqual(failedFiles.status,0);
  assert.equal(fs.readFileSync(before[0].target,'utf8'),'preserve previous image bytes','earlier image replacements roll back when a later image fails');
  const retained=new DatabaseSync(envFor('target').EVAORBIT_SQLITE_PATH);assert.equal(retained.prepare('SELECT name FROM trackers').get().name,'Keep existing name');retained.close();
 }finally{fs.rmSync(dir,{recursive:true,force:true,maxRetries:5,retryDelay:50});}
});
