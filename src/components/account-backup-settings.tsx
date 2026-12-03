"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { SettingsSection } from "./settings-detail";
import { Disclosure } from "./disclosure";
import { useLocale } from "./locale-controller";
import { BackupExportCard } from "@/app/settings/data-backup/backup-export-card";

export function AccountBackupSettings({ account, onExport, onSync }: { account?: ReactNode; onExport?: () => Promise<void|boolean>; onSync?: () => void }) {
  const { english } = useLocale();
  const local = Boolean(onExport);
  return <>
    {account}
    <SettingsSection title={english ? "Data & sync" : "数据与同步"} description={english ? "Check module status and manage downloaded data before backing up." : "查看各模块状态，管理本机数据与待同步的修改。"}>
      {onSync ? <button type="button" className="button secondary" onClick={onSync}>{english ? "Manage data & sync" : "管理数据与同步"}</button> : <Link className="button secondary" href="/settings/data-sync">{english ? "Manage data & sync" : "管理数据与同步"}</Link>}
    </SettingsSection>
    <BackupExportCard onExport={onExport} />
    {local && <SettingsSection title={english ? "Cloud backup" : "云端备份"} description={english ? "Export full cloud business data on Web. Unsynced Tracker changes are included only in the local export above." : "在网页版导出完整云端业务数据。未同步的 Tracker 修改仅包含在上方本机导出中。"}>
      <a className="button secondary" href="https://eva-orbit.vercel.app/settings/data-backup" target="_blank" rel="noreferrer">{english ? "Open cloud backup on Web" : "前往网页版备份"}</a>
    </SettingsSection>}
    <Disclosure className="settings-help" title={english ? "Preserved data & backup scope" : "保留数据与备份范围"}>
      <p>{english ? "Cloud backups include business records and original uploaded images. Local Tracker exports cover records and pending changes. Login credentials, secret keys and HealthKit samples are excluded. Downloaded caches do not replace a backup.":"云端完整备份包含业务记录和上传原图；本机 Tracker 导出保留记录与待同步修改。不包含登录凭证、密钥及 HealthKit 样本。已下载缓存不能替代备份。"}</p>
      {local ? <a className="section-link" href="https://eva-orbit.vercel.app/memory" target="_blank" rel="noreferrer">{english ? "Open legacy Memory on Web" : "在网页版查看旧 Memory"}</a> : <Link className="section-link" href="/memory">{english ? "Open legacy Memory" : "查看旧 Memory"}</Link>}
    </Disclosure>
  </>;
}
