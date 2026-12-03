"use client";
import { useUiCopyScope } from "@/components/ui-copy-scope";

import { useEffect, useState } from "react";
import { useLocale } from "@/components/locale-controller";
import { ErrorNotice } from "@/components/error-notice";

// A previous metadata-only export must not look like a successful image backup.
const LAST_EXPORT_KEY = "evaorbit:last-complete-backup-exported-at";

export function BackupExportCard({ onExport }: { onExport?: () => Promise<void|boolean> } = {}) {
  const { english } = useLocale();
    const storageKey = onExport ? "evaorbit:last-local-tracker-images-exported-at" : LAST_EXPORT_KEY;
 const copyScope=useUiCopyScope<HTMLElement>();
  const [lastExportedAt, setLastExportedAt] = useState<string | null>(null);
  const [status, setStatus] = useState<"idle" | "exporting" | "error">("idle");
  const [error, setError] = useState("");

  useEffect(() => {
    const timer = window.setTimeout(() => setLastExportedAt(window.localStorage.getItem(storageKey)), 0);
    return () => window.clearTimeout(timer);
  }, [storageKey]);

  async function exportBackup() {
    setStatus("exporting");
    setError("");
    try {
      if (onExport) {
        if(await onExport()===false){setStatus("idle");return;}
        const exportedAt = new Date().toISOString();
        window.localStorage.setItem(storageKey, exportedAt);
        setLastExportedAt(exportedAt); setStatus("idle"); return;
      }
      const response = await fetch("/api/data-backup/export?format=archive", { cache: "no-store" });
      if (!response.ok) {
        const payload = await response.json().catch(() => null) as { error?: string } | null;
        throw new Error(payload?.error ?? "导出失败");
      }
      if(response.headers.get("X-EvaOrbit-Backup-Images")!=="included"||!response.headers.get("Content-Type")?.includes("application/zip"))throw new Error(english?"Update the server before exporting a backup with images. No complete backup was created.":"服务端尚不支持包含图片的完整备份，请更新后重试。此次未生成完整备份。");
      const blob = await response.blob();
      const footer=new DataView(await blob.slice(-22).arrayBuffer());
      if(footer.byteLength!==22||footer.getUint32(0,true)!==0x06054b50||footer.getUint16(10,true)<2)throw new Error(english?"The backup download is incomplete. No successful backup was recorded. Please retry.":"备份下载不完整，未记录为成功备份，请重新导出。");
      const exportedAt = response.headers.get("X-EvaOrbit-Exported-At") ?? new Date().toISOString();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `evaorbit-backup-${exportedAt.slice(0, 10)}.zip`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(()=>URL.revokeObjectURL(url),1000);
      window.localStorage.setItem(LAST_EXPORT_KEY, exportedAt);
      setLastExportedAt(exportedAt);
      setStatus("idle");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "导出失败");
      setStatus("error");
    }
  }

  return <section ref={copyScope} className="backup-export-card">
    <div><h2>{onExport ? english ? "Local Tracker backup" : "本机 Tracker 备份" : english ? "Business data & images" : "业务数据与图片备份"}</h2><p>{onExport ? english ? "Export Tracker records, unsynced changes and available downloaded icons. Missing icons are listed in the file. Other modules’ caches are excluded." : "导出 Tracker 记录、未同步修改和已有下载图标，文件中会列明缺失图标。不包含其他模块的缓存。" : english ? "Download cloud records and original uploaded images in one ZIP, with integrity checks for recovery. Keep this private file safe." : "将云端记录与上传原图打包为 ZIP，包含恢复校验信息。请妥善保管这份私人备份。"}</p></div>
    <div className="backup-export-actions">
      <span>{lastExportedAt ? `${english ? "Last export: " : "最近导出："}${new Date(lastExportedAt).toLocaleString(english ? "en" : "zh-CN")}` : english ? "Not exported on this device yet" : "尚未在此设备导出"}</span>
      <button className="button primary" type="button" disabled={status === "exporting"} onClick={exportBackup}>{status === "exporting" ? english ? "Exporting…" : "正在导出…" : english ? "Export backup" : "导出备份"}</button>
      {status === "error" ? <ErrorNotice>{error}</ErrorNotice> : null}
    </div>
  </section>;
}
