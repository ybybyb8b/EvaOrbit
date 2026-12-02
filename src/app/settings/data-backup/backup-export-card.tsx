"use client";
import { useUiCopyScope } from "@/components/ui-copy-scope";

import { useEffect, useState } from "react";
import { useLocale } from "@/components/locale-controller";
import { ErrorNotice } from "@/components/error-notice";

const LAST_EXPORT_KEY = "evaorbit:last-backup-exported-at";

export function BackupExportCard({ onExport }: { onExport?: () => Promise<void> } = {}) {
  const { english } = useLocale();
  const storageKey = onExport ? "evaorbit:last-local-tracker-exported-at" : LAST_EXPORT_KEY;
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
        await onExport();
        const exportedAt = new Date().toISOString();
        window.localStorage.setItem(storageKey, exportedAt);
        setLastExportedAt(exportedAt); setStatus("idle"); return;
      }
      const response = await fetch("/api/data-backup/export", { cache: "no-store" });
      if (!response.ok) {
        const payload = await response.json().catch(() => null) as { error?: string } | null;
        throw new Error(payload?.error ?? "导出失败");
      }
      const blob = await response.blob();
      const exportedAt = response.headers.get("X-EvaOrbit-Exported-At") ?? new Date().toISOString();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `evaorbit-backup-${exportedAt.slice(0, 10)}.json`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      window.localStorage.setItem(LAST_EXPORT_KEY, exportedAt);
      setLastExportedAt(exportedAt);
      setStatus("idle");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "导出失败");
      setStatus("error");
    }
  }

  return <section ref={copyScope} className="backup-export-card">
    <div><h2>{onExport ? english ? "Local Tracker backup" : "本机 Tracker 备份" : english ? "Business data backup" : "业务数据备份"}</h2><p>{onExport ? english ? "Export this account’s Tracker records and unsynced changes. Other modules’ downloaded caches are excluded." : "导出本账户的 Tracker 记录与未同步修改，不包含其他模块的下载缓存。" : english ? "Download cloud business records as a JSON file for independent recovery." : "将云端业务记录下载为 JSON 文件，用于独立恢复。"}</p></div>
    <div className="backup-export-actions">
      <span>{lastExportedAt ? `${english ? "Last export: " : "最近导出："}${new Date(lastExportedAt).toLocaleString(english ? "en" : "zh-CN")}` : english ? "Not exported on this device yet" : "尚未在此设备导出"}</span>
      <button className="button primary" type="button" disabled={status === "exporting"} onClick={exportBackup}>{status === "exporting" ? english ? "Exporting…" : "正在导出…" : english ? "Export backup" : "导出备份"}</button>
      {status === "error" ? <ErrorNotice>{error}</ErrorNotice> : null}
    </div>
  </section>;
}
