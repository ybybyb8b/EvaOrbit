import type { Metadata } from "next";
import { SettingsDetail } from "@/components/settings-detail";
import { AccountBackupSettings } from "@/components/account-backup-settings";
import {WebAccountSettings} from "./account-settings";
import {usesSupabase} from "@/lib/config";
import {createSupabaseServerClient} from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Account & Backup" };

export default async function DataBackupPage() {
  const claims=usesSupabase()?(await (await createSupabaseServerClient()).auth.getClaims()).data?.claims:null;
  return <SettingsDetail title="账户与备份" description="管理账户、同步状态与数据导出。">
    <AccountBackupSettings account={typeof claims?.email === "string" ? <WebAccountSettings email={claims.email}/> : undefined} />
  </SettingsDetail>;
}
