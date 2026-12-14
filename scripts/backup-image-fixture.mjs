// Isolated source account used by restore and browser regression checks.
import fs from 'node:fs/promises';
import path from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import sharp from 'sharp';
import {seedCats} from './cats-readonly-fixture.mjs';
import {seedMedia} from './media-readonly-fixture.mjs';
import {seedRelations} from './relations-readonly-fixture.mjs';
import {seedSubscriptions} from './subscriptions-readonly-fixture.mjs';
import {saveAvatar} from '../src/lib/services/avatar.ts';
import {BACKUP_TABLES,BACKUP_VERSION,BACKUP_SCHEMA_VERSION,emptyBackupResources,sanitizeExportRow} from '../src/lib/data-backup.ts';
import {collectBusinessAssets,describeBusinessAsset} from '../src/lib/business-assets.ts';
import {generateBackupArchive} from '../src/lib/backup-archive.ts';

export async function createImageBackup(filename){
 await seedCats();await seedMedia();await seedRelations();await seedSubscriptions();
 const png=await sharp({create:{width:20,height:20,channels:3,background:'#745f81'}}).png().toBuffer();
 await saveAvatar('user',new File([png],'user.png',{type:'image/png'}));
 const db=new DatabaseSync(process.env.EVAORBIT_SQLITE_PATH);
 db.prepare("INSERT INTO trackers(name,icon_type,icon_value) VALUES('Restored tracker','image','png')").run();
 const resources=emptyBackupResources();for(const table of BACKUP_TABLES)resources[table]=db.prepare(`SELECT * FROM "${table}"`).all().map(row=>sanitizeExportRow(table,row));db.close();
 const backup={backup_version:BACKUP_VERSION,exported_at:new Date().toISOString(),schema:{supabase_migration:BACKUP_SCHEMA_VERSION},source:{backend:'supabase',account_id:'10000000-0000-4000-8000-000000000001'},resources};
 const avatars={user:{type:'image',value:'png'},assistant:{type:'default',value:''}};
 const refs=collectBusinessAssets(resources,avatars);
 for(const ref of refs){const asset=describeBusinessAsset(ref),file=path.join(process.env[asset.directoryEnv],asset.localPath);await fs.mkdir(path.dirname(file),{recursive:true});await fs.writeFile(file,png);}
 const file=await fs.open(filename,'wx');try{for await(const chunk of generateBackupArchive(backup,async()=>png,avatars))await file.writeFile(chunk);}finally{await file.close();}
 return {refs,png};
}
