import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {Readable} from 'node:stream';
import {pipeline} from 'node:stream/promises';
import {spawnSync} from 'node:child_process';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {encryptBackupStream,decryptBackupStream,iterableBackupStream} from '../src/lib/backup-encryption.ts';
import {generateUnifiedBackup,readUnifiedBackup,jsonBackupPart,verifyUnifiedBusinessSummary} from '../src/lib/unified-backup.ts';
import {readBackupArchive} from '../src/lib/backup-archive.ts';
import {validateNativeBackup,nativeBundleParts,nativeBackupMissing} from '../src/lib/backup-native.ts';
import {describeBusinessAsset} from '../src/lib/business-assets.ts';
import {missingBackupScope} from '../src/lib/backup-policy.ts';

const repo=fileURLToPath(new URL('../',import.meta.url));
export async function backupPassword(){
 if(!process.stdin.isTTY){let text='';for await(const bytes of process.stdin){text+=bytes;if(text.length>2048)throw new Error('Password input too long');}return text.replace(/\r?\n$/,'');}
 process.stderr.write('Backup password (hidden): ');process.stdin.setRawMode(true);process.stdin.setEncoding('utf8');process.stdin.resume();
 try{return await new Promise((resolve,reject)=>{let password='';const listener=bytes=>{for(const c of bytes.toString('utf8')){if(c==='\u0003'){process.stdin.off('data',listener);reject(new Error('Cancelled'));return;}if(c==='\r'||c==='\n'){process.stdin.off('data',listener);resolve(password);return;}if(c==='\u007f'||c==='\b')password=password.slice(0,-1);else password+=c;if(password.length>1024){process.stdin.off('data',listener);reject(new Error('Password too long'));return;}}};process.stdin.on('data',listener);});}
 finally{process.stdin.setRawMode(false);process.stdin.pause();process.stderr.write('\n');}
}
export async function inspectEncryptedBackup(filename,password,directory){
 fs.mkdirSync(directory,{recursive:true,mode:0o700});
 const handles=new Map();
 try{
  const input=Readable.toWeb(fs.createReadStream(filename));
  const clear=await decryptBackupStream(input,password);
  const manifest=await readUnifiedBackup(clear,(name,bytes,final)=>{let fd=handles.get(name);if(fd===undefined){fd=fs.openSync(path.join(directory,name),'wx',0o600);handles.set(name,fd);}fs.writeFileSync(fd,bytes);if(final){fs.closeSync(fd);handles.delete(name);}});
  const business=await readBackupArchive(path.join(directory,'business.zip'),path.join(directory,'business'));
  if(business.backup.source.account_id&&business.backup.source.account_id!==manifest.accountId)throw new Error('Business account mismatch');
  verifyUnifiedBusinessSummary(manifest,business.backup);
  for(const part of manifest.parts)if(part.name!=='business.zip'){const document=validateNativeBackup(part.name,JSON.parse(fs.readFileSync(path.join(directory,part.name),'utf8')),manifest.accountId);manifest.missing.push(...nativeBackupMissing(part.name,document));}
  manifest.missing=[...new Set([...manifest.missing,...missingBackupScope(manifest.parts.map(part=>part.name),business.backup.supplemental)])];
  return {...business,manifest:business.manifest,container:manifest};
 }finally{for(const fd of handles.values())fs.closeSync(fd);}
}
function isolatedEnvironment(root){
 const osKeys=['PATH','Path','SystemRoot','SYSTEMROOT','WINDIR','COMSPEC','PATHEXT','TEMP','TMP','LOCALAPPDATA','APPDATA','USERPROFILE','ProgramFiles','ProgramFiles(x86)','NUMBER_OF_PROCESSORS'];
 const env={...Object.fromEntries(osKeys.filter(key=>process.env[key]).map(key=>[key,process.env[key]])),NODE_ENV:'development',VERCEL:'',EVAORBIT_DATA_BACKEND:'sqlite',EVAORBIT_SQLITE_PATH:path.join(root,'database.sqlite'),PERSONAL_HUB_DB_PATH:''};
 for(const kind of ['tracker','cat','relation','media','subscription','software','avatar']){const asset=describeBusinessAsset({kind,id:kind==='avatar'?'user':1,key:(kind==='subscription'||kind==='software')?'00000000-0000-4000-8000-000000000001.png':'png'});env[asset.directoryEnv]=path.join(root,'assets',asset.directory);}
 env.EVAORBIT_RESTORED_FILES_DIR=path.join(root,'assets','storage');
 return env;
}
export async function restoreIsolatedBackup(filename,password,target){
 target=path.resolve(target);if(fs.existsSync(target))throw new Error('Restore target must not exist; current environments are never overwritten');
 fs.mkdirSync(path.dirname(target),{recursive:true});
 const stage=fs.mkdtempSync(path.join(path.dirname(target),'.eo-isolated-'));
 try{
  const inspected=await inspectEncryptedBackup(filename,password,stage),root=path.join(stage,'environment');fs.mkdirSync(root);
  const env=isolatedEnvironment(root),loader=pathToFileURL(path.join(repo,'scripts/typescript-test-loader.mjs')).href;
  const init=spawnSync(process.execPath,['--experimental-loader',loader,'--input-type=module','--eval',"await import('./src/lib/db.ts');"],{cwd:repo,env,encoding:'utf8'});
  if(init.status!==0)throw new Error('Isolated schema initialization failed: '+init.stderr);
  const restored=spawnSync(process.execPath,[path.join(repo,'scripts/restore-backup.mjs'),path.join(stage,'business.zip'),'--replace'],{cwd:repo,env,encoding:'utf8'});
  if(restored.status!==0)throw new Error('Isolated restore failed: '+restored.stderr);
  for(const part of inspected.container.parts)if(part.name!=='business.zip')fs.copyFileSync(path.join(stage,part.name),path.join(root,part.name),fs.constants.COPYFILE_EXCL);
  const report={container:inspected.container,records:Object.fromEntries(Object.entries(inspected.backup.resources).map(([table,rows])=>[table,rows.length])),images:inspected.manifest.assets.length,
   pending:['Native parts are quarantined, not installed or uploaded','Cloud-only history retained in eo_backup_pending','Reauthorize and reconcile Apple integrations before enabling sync'],output:restored.stdout};
  fs.writeFileSync(path.join(root,'restore-report.json'),JSON.stringify(report,null,2),{mode:0o600});
  const activation=isolatedEnvironment(target);const keys=Object.keys(activation).filter(key=>key==='EVAORBIT_DATA_BACKEND'||key==='EVAORBIT_SQLITE_PATH'||key.startsWith('EVAORBIT_')&&key.endsWith('_DIR'));
  fs.writeFileSync(path.join(root,'environment.example'),keys.map(key=>`${key}=${JSON.stringify(activation[key])}`).join('\n'),{mode:0o600});
  fs.renameSync(root,target);return report;
 }finally{fs.rmSync(stage,{recursive:true,force:true,maxRetries:5,retryDelay:50});}
}
async function main(){
 const [command,input,output,...native]=process.argv.slice(2);
 if(!['create','verify','restore'].includes(command)||!input||command!=='verify'&&!output)throw new Error('Usage: node scripts/backup-tool.mjs create business.zip output.eobak [tracker.json parlor.json preferences.json] | verify file.eobak | restore file.eobak NEW_DIRECTORY');
 let password=await backupPassword();
 const stage=fs.mkdtempSync(path.join(os.tmpdir(),'eo-backup-'));
 try{
  if(command==='create'){
   const {backup}=await readBackupArchive(path.resolve(input),path.join(stage,'business'));
   const account=backup.source.account_id;if(!account)throw new Error('Legacy archive lacks account identity; use a current export');
   const parts=[{name:'business.zip',stream:Readable.toWeb(fs.createReadStream(input))}];
   for(const filename of native){const value=JSON.parse(fs.readFileSync(filename,'utf8'));
    if(value.format==='evaorbit-native-parts'){
     const bundle=nativeBundleParts(value,account);for(const name of ['tracker.json','parlor.json','health-local.json'])parts.push(jsonBackupPart(name,bundle[name]));
     parts.push(jsonBackupPart('preferences.json',{...(bundle.webPreferences??{format:'evaorbit-preferences',version:1,values:{}}),native:bundle.nativePreferences}));continue;
    }
    const name=value.format?.startsWith('eo-trackers-export')?'tracker.json':value.format==='parlor-native-backup'?'parlor.json':'preferences.json';validateNativeBackup(name,value,account);parts.push({name,stream:Readable.toWeb(fs.createReadStream(filename))});
   }
   const missing=missingBackupScope(parts.map(part=>part.name),backup.supplemental);
   if(fs.existsSync(output))throw new Error('Output already exists');
   const temporary=path.resolve(output)+'.partial-'+crypto.randomUUID();
   try{const encrypted=await encryptBackupStream(iterableBackupStream(generateUnifiedBackup(parts,account,missing,{version:backup.backup_version,schema:backup.schema.supabase_migration,counts:Object.fromEntries(Object.entries({...backup.resources,...backup.supplemental}).map(([table,rows])=>[table,rows.length]))})),password);await pipeline(Readable.fromWeb(encrypted),fs.createWriteStream(temporary,{flags:'wx',mode:0o600}));await inspectEncryptedBackup(temporary,password,path.join(stage,'verify'));fs.renameSync(temporary,output);}finally{await fsp.rm(temporary,{force:true});}
   console.log('Encrypted file generated and verified. Phone coverage is listed in the manifest; upload manually.');
  }else if(command==='verify'){
   const result=await inspectEncryptedBackup(path.resolve(input),password,stage);console.log(JSON.stringify({verified:true,...result.container,records:Object.fromEntries(Object.entries(result.backup.resources).map(([table,rows])=>[table,rows.length])),images:result.manifest.assets.length},null,2));
  }else{console.log(JSON.stringify(await restoreIsolatedBackup(input,password,output),null,2));}
 }finally{password='';fs.rmSync(stage,{recursive:true,force:true,maxRetries:5,retryDelay:50});}
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url))main().catch(error=>{console.error('Backup operation refused: '+error.message);process.exitCode=1;});
