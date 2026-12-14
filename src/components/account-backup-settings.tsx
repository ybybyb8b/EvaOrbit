"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { SettingsSection } from "./settings-detail";
import { Disclosure } from "./disclosure";
import { useLocale } from "./locale-controller";
import { BackupExportCard } from "@/app/settings/data-backup/backup-export-card";
import { EncryptedBackupSettings } from "./encrypted-backup-settings";

export function AccountBackupSettings({ account, onExport, onExportPhone, onSync }: { account?: ReactNode; onExport?: () => Promise<void|boolean>; onExportPhone?: () => Promise<void>; onSync?: () => void }) {
  const { english } = useLocale();
  const local = Boolean(onExport);
  return <>
    {account}
    <SettingsSection title={english ? "Data & sync" : "数据与同步"} description={english ? "Check module status and manage downloaded data before backing up." : "查看各模块状态，管理本机数据与待同步的修改。"}>
      {onSync ? <button type="button" className="button secondary" onClick={onSync}>{english ? "Manage data & sync" : "管理数据与同步"}</button> : <Link className="button secondary" href="/settings/data-sync">{english ? "Manage data & sync" : "管理数据与同步"}</Link>}
    </SettingsSection>
    {local ? <BackupExportCard onExport={onExport} /> : <EncryptedBackupSettings />}
    {onExportPhone&&<SettingsSection title={english?"Include this iPhone":"纳入这台 iPhone"}>
      <button type="button" className="button secondary" onClick={()=>void onExportPhone()}>{english?"Export phone bundle":"导出手机资料汇总"}</button>
      <p>{english?"Temporary unencrypted file: combine it on Web into the final encrypted .eobak, verify, then delete the temporary file. Includes Tracker, Parlor and device Health history; system permissions and credentials are excluded.":"临时文件未加密：请在网页版合并为最终加密 .eobak，校验后删除临时文件。包含 Tracker、Parlor 和设备健康历史，不含系统授权和凭据。"}</p>
    </SettingsSection>}
    {local && <SettingsSection title={english ? "Cloud backup" : "云端备份"} description={english ? "Export full cloud business data on Web. Unsynced Tracker changes are included only in the local export above." : "在网页版导出完整云端业务数据。未同步的 Tracker 修改仅包含在上方本机导出中。"}>
      <a className="button secondary" href="https://eva-orbit.vercel.app/settings/data-backup" target="_blank" rel="noreferrer">{english ? "Open cloud backup on Web" : "前往网页版备份"}</a>
    </SettingsSection>}
    <Disclosure className="settings-help" title={english ? "Preserved data & backup scope" : "保留数据与备份范围"}>
      <p>{english ? "Encrypted cloud backups include business records, original uploads and Health history already held by EvaOrbit. Phone-only data must be explicitly included; missing parts are listed. Credentials and Apple databases are excluded.":"加密云端备份包含业务记录、上传原图及已进入 EvaOrbit 的健康历史。手机独有资料须明确纳入，缺失项目会列出。不包含凭据及 Apple 系统数据库。"}</p>
      {local ? <a className="section-link" href="https://eva-orbit.vercel.app/memory" target="_blank" rel="noreferrer">{english ? "Open legacy Memory on Web" : "在网页版查看旧 Memory"}</a> : <Link className="section-link" href="/memory">{english ? "Open legacy Memory" : "查看旧 Memory"}</Link>}
    </Disclosure>
  </>;
}
