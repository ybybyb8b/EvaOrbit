import {BACKUP_TABLES,normalizeBackupRowForSqlite,type EvaOrbitBackup,type BackupRow} from "./data-backup.ts";
import {SUPPLEMENTAL_BACKUP_TABLES} from "./backup-policy.ts";

type QueryResult={rows:Record<string,unknown>[]};
export type RestoreSql=(sql:string,parameters?:unknown[])=>Promise<QueryResult>;
const quote=(value:string)=>'"'+value.replaceAll('"','""')+'"';
type TargetOptions={targetId:string;accountId:string;storageOrigin:string;allowAccountRemap?:boolean};

export async function inspectCloudRestoreTarget(query:RestoreSql,options:TargetOptions){
 if(!/^[a-f0-9-]{36}$/i.test(options.targetId)||!/^[a-f0-9-]{36}$/i.test(options.accountId))throw new Error("Explicit isolated target and account UUIDs required");
 const marker=await query("SELECT target_id::text,storage_origin,integrations_disabled FROM public.eo_backup_restore_target WHERE singleton=true");
 if(marker.rows.length!==1||marker.rows[0].target_id!==options.targetId||marker.rows[0].storage_origin!==options.storageOrigin||marker.rows[0].integrations_disabled!==true)throw new Error("Target marker mismatch or integrations are not disabled");
 const owner=await query("SELECT id FROM auth.users WHERE id=$1::uuid",[options.accountId]);if(owner.rows.length!==1)throw new Error("Create the target Auth user first");
 const counts:Record<string,number>={};
 for(const table of [...BACKUP_TABLES,...SUPPLEMENTAL_BACKUP_TABLES]){const result=await query(`SELECT count(*)::int n FROM public.${quote(table)}`);counts[table]=Number(result.rows[0].n);}
 return {counts,empty:Object.values(counts).every(count=>count===0),writesPerformed:false};
}

/** Only a marked, empty, isolated target. No production replacement capability. */
export async function restoreCloudRows(query:RestoreSql,backup:EvaOrbitBackup,options:TargetOptions){
 if(backup.source.account_id!==options.accountId&&!options.allowAccountRemap)throw new Error("Cross-account restore requires explicit remap authorization");
 const target=await inspectCloudRestoreTarget(query,options);
 const all=[...BACKUP_TABLES,...SUPPLEMENTAL_BACKUP_TABLES],counts:Record<string,number>={},pending:string[]=[];
 for(const [table,count] of Object.entries(target.counts))if(count!==0)throw new Error(`Isolated target is not empty: ${table}`);
 for(const table of all){
  const original=(backup.resources as Record<string,BackupRow[]>)[table]??(backup.supplemental as Record<string,BackupRow[]>|undefined)?.[table];
  if(!original){pending.push(`${table}: absent in older backup; no current data removed`);continue;}
  // Apple installation bindings/preferences are retained for review, never made live.
  if(["eventkit_links","eventkit_logical_links","eventkit_preferences"].includes(table)){
   await query("INSERT INTO public.eo_backup_restore_pending(table_name,payload) VALUES($1,$2::jsonb)",[table,JSON.stringify(original)]);pending.push(`${table}: reauthorize, match sources and reconcile before activation`);continue;
  }
  if(!original.length){counts[table]=0;continue;}
  const rows=original.map(source=>{
   const row=(BACKUP_TABLES as readonly string[]).includes(table)?normalizeBackupRowForSqlite(table as typeof BACKUP_TABLES[number],source):{...source};
   row.user_id=options.accountId;
   if(table==="healthkit_weight_merged_samples"&&row.original_record&&typeof row.original_record==="object"&&!Array.isArray(row.original_record)){
    const original={...(row.original_record as BackupRow)};if(original.user_id===backup.source.account_id)original.user_id=options.accountId;row.original_record=original;
   }
   if(table==="hermes_messages"&&["queued","received","processing"].includes(String(row.status))){row.status="interrupted";row.worker_id=null;row.lease_until=null;}
   if(table==="insight_runs"&&["running","waiting_data","waiting_retry"].includes(String(row.status))){row.status="failed";row.lease_until=null;row.next_retry_at=null;row.last_error="Restored; automatic retry disabled";}
   if(table==="insight_run_attempts"&&row.status==="running"){row.status="expired";row.finished_at=backup.exported_at;}
   return row;
  });
  const schema=await query("SELECT column_name,is_identity FROM information_schema.columns WHERE table_schema='public' AND table_name=$1",[table]);
  const available=new Set(schema.rows.map(column=>String(column.column_name))),columns=Object.keys(rows[0]);
  for(const row of rows){const keys=Object.keys(row);if(keys.some(key=>!available.has(key))||keys.length!==columns.length||columns.some(key=>!Object.hasOwn(row,key)))throw new Error(`Unsupported fields or inconsistent row shape: ${table}`);}
  const list=columns.map(quote).join(",");
  await query(`INSERT INTO public.${quote(table)} (${list}) OVERRIDING SYSTEM VALUE SELECT ${list} FROM jsonb_populate_recordset(NULL::public.${quote(table)},$1::jsonb)`,[JSON.stringify(rows)]);
  for(const column of schema.rows.filter(column=>column.is_identity==='YES')){
   const name=String(column.column_name);
   await query(`SELECT setval(pg_get_serial_sequence($1,$2),coalesce((SELECT max(${quote(name)}) FROM public.${quote(table)}),1),exists(SELECT 1 FROM public.${quote(table)}))`,[`public.${table}`,name]);
  }
  counts[table]=rows.length;
 }
 return {counts,pending,externalOperationsReplayed:false};
}
