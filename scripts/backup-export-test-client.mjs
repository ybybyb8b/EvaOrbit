import {BACKUP_TABLES} from '../src/lib/data-backup.ts';
import {SUPPLEMENTAL_BACKUP_TABLES} from '../src/lib/backup-policy.ts';
export const fixture={account:'10000000-0000-4000-8000-000000000001',calls:0,changed:false,denied:false};
export async function createSupabaseServerClient(){return {
 auth:{async getClaims(){return {data:{claims:{sub:fixture.account,email:fixture.denied?'other@example.invalid':'backup@example.invalid'}},error:null};}},
 async rpc(name){if(name!=='eo_backup_snapshot')throw new Error('Unexpected RPC');fixture.calls++;
  const resources=Object.fromEntries([...BACKUP_TABLES,...SUPPLEMENTAL_BACKUP_TABLES].map(t=>[t,[]]));
  resources.important_date_categories=Array.from({length:2001},(_,i)=>({user_id:fixture.account,name:`category-${i}`,color:'#000000'}));
  resources.training_suggestion_exclusions=[{user_id:fixture.account,kind:'teacher',value:'Excluded'}];resources.weight_settings=[{user_id:fixture.account,reminder_time:'09:30:00'}];
  if(fixture.changed&&fixture.calls>1)resources.memos=[{id:1,user_id:fixture.account,title:'Concurrent synthetic edit'}];
  return {data:{account_id:fixture.account,resources,storage:[],avatars:null},error:null};
 },
 storage:{from(){throw new Error('Synthetic fixture has no uploaded files');}},
};}
