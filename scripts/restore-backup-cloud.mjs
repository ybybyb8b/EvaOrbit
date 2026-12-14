import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import postgres from 'postgres';
import {createClient} from '@supabase/supabase-js';
import {backupPassword,inspectEncryptedBackup} from './backup-tool.mjs';
import {restoreCloudRows,inspectCloudRestoreTarget} from '../src/lib/backup-cloud-restore.ts';
import {describeBusinessAsset} from '../src/lib/business-assets.ts';

// No .env loader, production configuration names, deploy, migrate or destructive flags.
const [file,targetId,accountId]=process.argv.slice(2);
if(!file||!targetId||!accountId)throw new Error('Usage: node scripts/restore-backup-cloud.mjs backup.eobak ISOLATED_TARGET_UUID TARGET_ACCOUNT_UUID [--apply] [--remap-account]');
const stage=fs.mkdtempSync(path.join(os.tmpdir(),'eo-cloud-restore-'));
let sql,storage,committed=false;const uploaded=[];
try{
 let password=await backupPassword();const inspected=await inspectEncryptedBackup(file,password,stage);password='';
 if(!process.argv.includes('--apply')){
  let target;
  if(process.argv.includes('--preview-target')){
   const db=process.env.EVAORBIT_RESTORE_DATABASE_URL,origin=process.env.EVAORBIT_RESTORE_STORAGE_ORIGIN;if(!db||!origin)throw new Error('Set the isolated restore database URL and Storage origin for target preview');
   sql=postgres(db,{max:1,connect_timeout:10,ssl:['localhost','127.0.0.1'].includes(new URL(db).hostname)?false:'verify-full'});
   target=await inspectCloudRestoreTarget(async(text,parameters=[])=>({rows:await sql.unsafe(text,parameters)}),{targetId,accountId,storageOrigin:new URL(origin).origin});
  }
  console.log(JSON.stringify({preview:true,target,accountRemapRequired:inspected.container.accountId!==accountId,sourceAccount:inspected.container.accountId,targetId,accountId,missing:inspected.container.missing,parts:inspected.container.parts,records:Object.fromEntries(Object.entries(inspected.backup.resources).map(([table,rows])=>[table,rows.length])),images:inspected.manifest.assets.length,requires:'An empty marked isolated Supabase project, migrations, Auth user, Storage buckets; integrations and workers disabled'},null,2));
 }
 else{
  const db=process.env.EVAORBIT_RESTORE_DATABASE_URL,origin=process.env.EVAORBIT_RESTORE_STORAGE_ORIGIN,key=process.env.EVAORBIT_RESTORE_SERVICE_KEY;
  if(!db||!origin||!key)throw new Error('Set only EVAORBIT_RESTORE_DATABASE_URL, EVAORBIT_RESTORE_STORAGE_ORIGIN and EVAORBIT_RESTORE_SERVICE_KEY for the isolated target');
  const storageOrigin=new URL(origin).origin;if(new URL(origin).href!==storageOrigin+'/')throw new Error('Storage origin must have no path, credentials or query');
  sql=postgres(db,{max:1,connect_timeout:10,ssl:new URL(db).hostname==='localhost'||new URL(db).hostname==='127.0.0.1'?false:'verify-full'});
  storage=createClient(storageOrigin,key,{auth:{persistSession:false,autoRefreshToken:false}});
  const {data:remoteMarker,error:markerError}=await storage.from('eo_backup_restore_target').select('target_id,storage_origin,integrations_disabled').eq('singleton',true).single();
  if(markerError||remoteMarker?.target_id!==targetId||remoteMarker?.storage_origin!==storageOrigin||remoteMarker?.integrations_disabled!==true)throw new Error('Supabase API/Storage target does not share the isolated database marker');
  const report=await sql.begin(async transaction=>{
   const query=async(text,parameters=[])=>({rows:await transaction.unsafe(text,parameters)});
   // A transaction-wide advisory lock prevents two restores into the same marked target.
   await transaction`SELECT pg_advisory_xact_lock(hashtext(${targetId}))`;
   const result=await restoreCloudRows(query,inspected.backup,{targetId,accountId,storageOrigin,allowAccountRemap:process.argv.includes('--remap-account')});
   for(const ref of inspected.manifest.assets){
    const asset=describeBusinessAsset(ref),name=`${accountId}/${asset.objectPath}`,bytes=fs.readFileSync(path.join(stage,'business',ref.path));
    const {error}=await storage.storage.from(asset.bucket).upload(name,bytes,{contentType:asset.mime,upsert:false});if(error)throw new Error('Storage restore refused; existing objects are never overwritten');
    uploaded.push({bucket:asset.bucket,name});
    const {data:check,error:readError}=await storage.storage.from(asset.bucket).download(name);if(readError||!check||!Buffer.from(await check.arrayBuffer()).equals(bytes))throw new Error('Storage read-back verification failed');
   }
   for(const ref of inspected.manifest.storedFiles??[]){
    const name=`${accountId}/${ref.objectPath}`,bytes=fs.readFileSync(path.join(stage,'business',ref.path));
    const {error}=await storage.storage.from(ref.bucket).upload(name,bytes,{contentType:ref.mime,upsert:false});if(error)throw new Error('Storage object restore refused');uploaded.push({bucket:ref.bucket,name});
    const {data:check,error:readError}=await storage.storage.from(ref.bucket).download(name);if(readError||!check||!Buffer.from(await check.arrayBuffer()).equals(bytes))throw new Error('Storage object read-back verification failed');
   }
   return result;
  });
  committed=true;
  console.log(JSON.stringify({...report,imagesVerified:uploaded.length,integrationsEnabled:false},null,2));
 }
}catch(error){
 // Never delete pre-existing objects. A process crash can leave only new orphan uploads;
 // the operator must clean these in the isolated project before retrying.
 const remaining=[];
 if(!committed&&storage)for(const file of uploaded){try{const {error:removed}=await storage.storage.from(file.bucket).remove([file.name]);if(removed)remaining.push(file);}catch{remaining.push(file);}}
 console.error('Cloud restore refused: '+error.message);if(remaining.length)console.error('New uploads requiring isolated-target cleanup: '+JSON.stringify(remaining));process.exitCode=1;
}finally{await sql?.end();fs.rmSync(stage,{recursive:true,force:true,maxRetries:5,retryDelay:50});}
