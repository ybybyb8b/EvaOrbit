import { allowedEmail, usesSupabase } from "@/lib/config";
import { BACKUP_SCHEMA_VERSION, BACKUP_TABLES, BACKUP_VERSION, emptyBackupResources, sanitizeExportRow, type BackupTable } from "@/lib/data-backup";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {generateBackupArchive} from "@/lib/backup-archive";
import {collectBusinessAssets,describeBusinessAsset,type BackupAvatarPreferences} from "@/lib/business-assets";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

const PAGE_SIZE = 1000;
const orderColumn: Partial<Record<BackupTable, string>> = {
  ui_preferences: "user_id",
  training_plans: "user_id",
  daily_nutrition_summaries: "date",
  meal_reminder_rules: "meal_type",
};

export async function GET(request?: Request) {
  if (!usesSupabase()) return Response.json({ error: "备份导出仅在 Supabase 数据源下可用" }, { status: 409 });

  const client = await createSupabaseServerClient();
  const { data, error: authError } = await client.auth.getClaims();
  const email = typeof data?.claims?.email === "string" ? data.claims.email.toLocaleLowerCase() : "";
  const expectedEmail = allowedEmail();
  if (authError || !data?.claims?.sub || !expectedEmail || email !== expectedEmail) {
    return Response.json({ error: "当前账户无权导出 EvaOrbit 数据" }, { status: 403 });
  }
  const userId=String(data.claims.sub);

  const resources = emptyBackupResources();
  for (const table of BACKUP_TABLES) {
    let offset = 0;
    while (true) {
      const { data: rows, error } = await client
        .from(table)
        .select("*")
        .order(orderColumn[table] ?? "id", { ascending: true })
        .range(offset, offset + PAGE_SIZE - 1);
      if (error) return Response.json({ error: `导出 ${table} 失败：${error.message}` }, { status: 500 });
      const page = (rows ?? []).map((row) => sanitizeExportRow(table, row));
      resources[table].push(...page);
      if (page.length < PAGE_SIZE) break;
      offset += PAGE_SIZE;
    }
  }

  const exportedAt = new Date().toISOString();
  const backup = {
    backup_version: BACKUP_VERSION,
    exported_at: exportedAt,
    schema: { supabase_migration: BACKUP_SCHEMA_VERSION },
    source: { backend: "supabase" as const },
    resources,
  };
  const date = exportedAt.slice(0, 10);
  if(request&&new URL(request.url).searchParams.get("format")==="archive"){
    const {data:preferences,error}=await client.from("ai_settings").select("user_avatar_type,user_avatar_value,assistant_avatar_type,assistant_avatar_value").maybeSingle();
    if(error)return Response.json({error:"无法读取头像备份信息"},{status:500});
    const avatars:BackupAvatarPreferences={user:{type:preferences?.user_avatar_type??"default",value:preferences?.user_avatar_value??""},assistant:{type:preferences?.assistant_avatar_type??"default",value:preferences?.assistant_avatar_value??""}};
    try{collectBusinessAssets(resources,avatars);}catch(error){return Response.json({error:error instanceof Error?error.message:"图片引用无法完整备份"},{status:409});}
    const iterator=generateBackupArchive(backup,async ref=>{
      request.signal.throwIfAborted();
      const asset=describeBusinessAsset(ref),{data:downloaded,error}=await client.storage.from(asset.bucket).download(`${userId}/${asset.objectPath}`);
      if(error||!downloaded)throw new Error(`无法读取备份图片：${ref.kind}/${ref.id}`);
      return new Uint8Array(await downloaded.arrayBuffer());
    },avatars);
    const stream=new ReadableStream<Uint8Array>({
      async pull(controller){try{request.signal.throwIfAborted();const next=await iterator.next();if(next.done)controller.close();else controller.enqueue(next.value);}catch(error){controller.error(error);await iterator.return(undefined);}},
      async cancel(){await iterator.return(undefined);},
    });
    return new Response(stream,{headers:{"Content-Type":"application/zip","Content-Disposition":`attachment; filename="evaorbit-backup-${date}.zip"`,"Cache-Control":"no-store","X-EvaOrbit-Exported-At":exportedAt,"X-EvaOrbit-Backup-Images":"included"}});
  }
  const body=JSON.stringify(backup,null,2);
  return new Response(body, {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="evaorbit-backup-${date}.json"`,
      "Cache-Control": "no-store",
      "X-EvaOrbit-Exported-At": exportedAt,
      "X-EvaOrbit-Backup-Images": "excluded",
    },
  });
}
