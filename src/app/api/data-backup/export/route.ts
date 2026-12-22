import {collectDayAssetFiles} from "@/lib/day-r2-ref";
import {configuredR2Store,ownedR2Key} from "@/lib/r2-store";
import {managedImageStorage} from "@/lib/managed-image-storage";
import { allowedEmail, usesSupabase } from "@/lib/config";
import { BACKUP_SCHEMA_VERSION, BACKUP_TABLES, BACKUP_VERSION, emptyBackupResources, sanitizeExportRow, type BackupRow } from "@/lib/data-backup";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { generateBackupArchive } from "@/lib/backup-archive";
import { collectBusinessAssets, describeBusinessAsset, type BackupAvatarPreferences } from "@/lib/business-assets";
import { SUPPLEMENTAL_BACKUP_TABLES } from "@/lib/backup-policy";
import { createHash } from "node:crypto";
import {validateStoredFile,type BackupStoredFile} from "@/lib/backup-storage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** Fresh request identity check: the long-running GET's cookie snapshot cannot
 * observe a sign-out or account switch that happened in the browser meanwhile. */
export async function HEAD(){
  if(!usesSupabase())return new Response(null,{status:409});
  const client=await createSupabaseServerClient(),{data,error}=await client.auth.getClaims();
  const email=typeof data?.claims?.email==="string"?data.claims.email.toLowerCase():"";
  if(error||!data?.claims?.sub||!allowedEmail()||email!==allowedEmail())return new Response(null,{status:403});
  return new Response(null,{headers:{"Cache-Control":"no-store","X-EvaOrbit-Account":String(data.claims.sub)}});
}

export async function GET(request: Request) {
  if (!usesSupabase()) return Response.json({ error: "备份导出仅在 Supabase 数据源下可用" }, { status: 409 });
  const client = await createSupabaseServerClient();
  const { data, error: authError } = await client.auth.getClaims();
  const email = typeof data?.claims?.email === "string" ? data.claims.email.toLowerCase() : "";
  if (authError || !data?.claims?.sub || !allowedEmail() || email !== allowedEmail()) return Response.json({ error: "当前账户无权导出 EvaOrbit 数据" }, { status: 403 });
  const userId = String(data.claims.sub);
  async function snapshot() {
    request.signal.throwIfAborted();
    const { data: value, error } = await client.rpc("eo_backup_snapshot");
    if (error || !value || value.account_id !== userId) throw new Error("备份快照不可用，请先应用 202612150002_backup_snapshot 迁移后重试");
    if(value.unknown_tables?.length||value.unknown_storage_buckets?.length)throw new Error("发现尚未分类的新数据表或 Storage 资源，需更新备份覆盖策略后重试");
    return value as { account_id: string; schema_columns?:Record<string,string[]>;schema_primary_keys?:Record<string,string[]>;resources: Record<string, BackupRow[]>; avatars: BackupAvatarPreferences | null; storage: {bucket:string;name:string;metadata?:{mimetype?:string}}[] };
  }
  try {
    const original = await snapshot();
    const fingerprint = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex");
    const originalHash = fingerprint(original);
    const resources = emptyBackupResources();
    for (const table of BACKUP_TABLES) {
      if (!Array.isArray(original.resources[table])) throw new Error(`快照缺少 ${table}`);
      resources[table] = original.resources[table].map(row => sanitizeExportRow(table, row));
    }
    const supplemental = Object.fromEntries(SUPPLEMENTAL_BACKUP_TABLES.map(table => {
      if (!Array.isArray(original.resources[table])) throw new Error(`快照缺少 ${table}`);
      return [table, original.resources[table].map(source => { const row = { ...source }; delete row.user_id; return row; })];
    }));
    const exportedAt = new Date().toISOString();
    const backup = { backup_version: BACKUP_VERSION, exported_at: exportedAt, schema: { supabase_migration: BACKUP_SCHEMA_VERSION,columns:original.schema_columns,primary_keys:original.schema_primary_keys }, source: { backend: "supabase" as const, account_id: userId }, resources, supplemental };
    if (new URL(request.url).searchParams.get("format") !== "archive") return Response.json(backup, { headers: { "Cache-Control": "no-store", "X-EvaOrbit-Backup-Images": "excluded" } });
    const avatars = original.avatars ?? { user: { type: "default", value: "" }, assistant: { type: "default", value: "" } };
    const bound=new Set(collectBusinessAssets(resources,avatars).map(ref=>{const asset=describeBusinessAsset(ref);return `${asset.bucket}/${userId}/${asset.objectPath}`;}));
    const unbound:BackupStoredFile[]=original.storage.filter(file=>!bound.has(`${file.bucket}/${file.name}`)).map(file=>{
      if(!file.name.startsWith(`${userId}/`))throw new Error("Storage account mismatch");
      const ref={bucket:file.bucket,objectPath:file.name.slice(userId.length+1),mime:file.metadata?.mimetype??"application/octet-stream"};validateStoredFile(ref);return ref;
    });
    unbound.push(...collectDayAssetFiles(resources));
    const iterator = generateBackupArchive(backup, async ref => {
      request.signal.throwIfAborted();
      const asset = describeBusinessAsset(ref);
      const { data: file, error } = await managedImageStorage(client,userId,asset.bucket).download(`${userId}/${asset.objectPath}`);
      if (error || !file) throw new Error(`无法读取备份图片：${ref.kind}/${ref.id}`);
      return new Uint8Array(await file.arrayBuffer());
    }, avatars, async () => {
      const current = await snapshot();
      const claims = await client.auth.getClaims();
      if (claims.error || claims.data?.claims?.sub !== userId || fingerprint(current) !== originalHash) throw new Error("导出期间资料或图片发生变化，请停止编辑后重试");
    }, {files:unbound,async read(ref){request.signal.throwIfAborted();if(ref.bucket==="r2-days"){const result=await configuredR2Store()?.read(ownedR2Key(userId,ref.objectPath));if(!result||result.mime!==ref.mime)throw new Error("R2 photo backup missing");return result.bytes;}const {data:file,error}=await client.storage.from(ref.bucket).download(`${userId}/${ref.objectPath}`);if(error||!file)throw new Error("A managed Storage file is missing");return new Uint8Array(await file.arrayBuffer());}});
    const stream = new ReadableStream<Uint8Array>({
      async pull(controller) { try { request.signal.throwIfAborted(); const next = await iterator.next(); if (next.done) controller.close(); else controller.enqueue(next.value); } catch (error) { controller.error(error); await iterator.return(undefined); } },
      async cancel() { await iterator.return(undefined); },
    });
    return new Response(stream, { headers: { "Content-Type": "application/zip", "Content-Disposition": `attachment; filename="evaorbit-backup-${exportedAt.slice(0, 10)}.zip"`, "Cache-Control": "no-store", "X-EvaOrbit-Exported-At": exportedAt, "X-EvaOrbit-Backup-Images": "included", "X-EvaOrbit-Backup-Consistency": "snapshot-verified" } });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "备份失败" }, { status: 409 });
  }
}
