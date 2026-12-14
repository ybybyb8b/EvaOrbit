import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {PGlite} from '@electric-sql/pglite';
import {BACKUP_TABLES,BACKUP_VERSION,BACKUP_SCHEMA_VERSION,emptyBackupResources} from '../src/lib/data-backup.ts';
import {SUPPLEMENTAL_BACKUP_TABLES} from '../src/lib/backup-policy.ts';
import {restoreCloudRows,inspectCloudRestoreTarget} from '../src/lib/backup-cloud-restore.ts';
const owner='10000000-0000-4000-8000-000000000001',other='20000000-0000-4000-8000-000000000002',target='30000000-0000-4000-8000-000000000003';
test('real Postgres snapshot SQL executes, returns >1000/composite rows, enforces auth ownership and excludes secrets',async()=>{
 const db=new PGlite();try{
  await db.exec(`create role anon;create role authenticated;create schema auth;create schema storage;create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;create table storage.objects(id uuid,bucket_id text,name text,updated_at timestamptz,metadata jsonb);`);
  for(const table of [...BACKUP_TABLES,...SUPPLEMENTAL_BACKUP_TABLES])await db.exec(`create table "${table}"(user_id uuid,name text);`);
  await db.exec("alter table important_date_categories add primary key(user_id,name);alter table weight_settings add primary key(user_id);alter table training_suggestion_exclusions add column kind text;alter table training_suggestion_exclusions add column value text;alter table training_suggestion_exclusions add primary key(user_id,kind,value)");
  await db.exec("create table ai_settings(user_id uuid,user_avatar_type text,user_avatar_value text,assistant_avatar_type text,assistant_avatar_value text,api_key_ciphertext text)");
  await db.exec(`insert into important_date_categories select '${owner}', 'category-'||i from generate_series(1,2001) i;insert into important_date_categories values('${other}','other private category');insert into ai_settings values('${owner}','default','','default','','never-export-this-secret');`);
  await db.exec(`insert into memories values('${owner}','legacy owner memo'),('${other}','legacy other memo')`);
  const sql=fs.readFileSync('supabase/migrations/202612140001_backup_snapshot.sql','utf8');await db.exec(sql);await db.exec(sql);
  await db.exec(`set role authenticated;set request.jwt.claim.sub='${owner}'`);
  const result=(await db.query('select eo_backup_snapshot() snapshot')).rows[0].snapshot;assert.equal(result.resources.important_date_categories.length,2001);assert.equal(result.account_id,owner);assert(!JSON.stringify(result).includes('never-export-this-secret'));assert(!JSON.stringify(result).includes('other private category'));
  assert.deepEqual(result.schema_primary_keys.important_date_categories,['user_id','name']);assert.deepEqual(result.schema_primary_keys.training_suggestion_exclusions,['user_id','kind','value']);assert.deepEqual(result.schema_primary_keys.weight_settings,['user_id']);
  assert.deepEqual(result.resources.memories.map(row=>row.name),['legacy owner memo']);
  await db.exec('reset role;drop table memories;set role authenticated');
  const withoutLegacy= (await db.query('select eo_backup_snapshot() snapshot')).rows[0].snapshot;
  assert.deepEqual(withoutLegacy.resources.memories,[]);
  assert.equal(withoutLegacy.resources.important_date_categories.length,2001);
  await db.exec('reset role;create table new_business_table(id int);set role authenticated');assert.deepEqual((await db.query('select eo_backup_snapshot() snapshot')).rows[0].snapshot.unknown_tables,['new_business_table']);
  await db.exec("set request.jwt.claim.sub=''");assert.equal((await db.query('select eo_backup_snapshot() snapshot')).rows[0].snapshot,null);
  await db.exec('set role anon');await assert.rejects(db.query('select eo_backup_snapshot()'),/permission denied/);
 }finally{await db.close();}
});
test('isolated cloud row restoration: permissions marker, empty target, unknown fields, remap and transaction rollback',async()=>{
 const db=new PGlite();const query=(sql,params=[])=>db.query(sql,params);
 try{
  await db.exec(`create schema auth;create table auth.users(id uuid primary key);insert into auth.users values('${owner}');create table eo_backup_restore_target(singleton boolean,target_id uuid,storage_origin text,integrations_disabled boolean);insert into eo_backup_restore_target values(true,'${target}','http://127.0.0.1:54321',true);create table eo_backup_restore_pending(table_name text primary key,payload jsonb);`);
  for(const table of [...BACKUP_TABLES,...SUPPLEMENTAL_BACKUP_TABLES])await db.exec(`create table "${table}"(id bigint primary key,user_id uuid references auth.users(id),title text);`);
  const backup={backup_version:BACKUP_VERSION,exported_at:new Date().toISOString(),schema:{supabase_migration:BACKUP_SCHEMA_VERSION},source:{backend:'supabase',account_id:owner},resources:emptyBackupResources(),supplemental:{eventkit_preferences:[{preferences:{sources:[],routes:{}}}]}};
  backup.resources.memos=[{id:1,title:'Restored synthetic memo'}];const options={targetId:target,accountId:owner,storageOrigin:'http://127.0.0.1:54321'};
  await assert.rejects(restoreCloudRows(query,backup,{...options,targetId:other}),/marker/);await assert.rejects(restoreCloudRows(query,backup,{...options,accountId:other}),/Cross-account/);
  await db.exec('begin');const report=await restoreCloudRows(query,backup,options);await db.exec('commit');assert.equal(report.counts.memos,1);assert.equal((await query('select title from memos')).rows[0].title,'Restored synthetic memo');assert.equal((await query('select count(*)::int n from eventkit_preferences')).rows[0].n,0);assert.equal((await query('select count(*)::int n from eo_backup_restore_pending')).rows[0].n,1);
  await assert.rejects(restoreCloudRows(query,backup,options),/not empty/);
  const preview=await inspectCloudRestoreTarget(query,options);assert.equal(preview.empty,false);assert.equal(preview.counts.memos,1);assert.equal(preview.writesPerformed,false);assert.equal((await query('select title from memos')).rows[0].title,'Restored synthetic memo');
  await db.exec('delete from memos;delete from eo_backup_restore_pending');await db.exec('begin');backup.resources.memos[0].unknown_future_field='preserve';await assert.rejects(restoreCloudRows(query,backup,options),/Unsupported fields/);await db.exec('rollback');assert.equal((await query('select count(*)::int n from memos')).rows[0].n,0);
 }finally{await db.close();}
});
