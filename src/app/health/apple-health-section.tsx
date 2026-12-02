"use client";
import { Disclosure } from "@/components/disclosure";
import {nativeApiFetch} from "@/lib/native-api";
import { ErrorNotice } from "@/components/error-notice";
import { useLocale } from "@/components/locale-controller";
import { apiErrorMessage } from "@/lib/response-error";
import { useUiCopyScope } from "@/components/ui-copy-scope";
import { ToastNotice } from "@/components/action-toast";

import { useCallback, useEffect, useState } from "react";
import { getNativeHostInfo, healthKitSupported, hostSupports, nativeCall, type HealthKitStatus } from "@/lib/native-bridge";
import { playNativeHaptic } from "@/lib/native-haptics";
import { flushPendingMenstrualFlowToHealthKit } from "@/lib/healthkit-menstrual-flow";

function formatTime(value: string | null) {
  if (!value) return "Not yet";
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date.toLocaleString() : "Not yet";
}


export function AppleHealthSection({ readOnly = false }: { readOnly?: boolean } = {}) {
  const { english } = useLocale();
 const copyScope=useUiCopyScope<HTMLElement>();
  const [nativeHost, setNativeHost] = useState(false);
  const [status, setStatus] = useState<HealthKitStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const refresh = useCallback(async () => {
    const info = await getNativeHostInfo();
    if (!(readOnly ? hostSupports(info, "healthkit.getStatus") : healthKitSupported(info))) { setNativeHost(false); setStatus(null); return; }
    setNativeHost(true); setError("");
    try { setStatus(await nativeCall<HealthKitStatus>("healthkit.getStatus")); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Could not read Apple Health status"); }
  }, [readOnly]);

  useEffect(() => {
    const initialRefresh = window.setTimeout(() => void refresh(), 0);
    const ready = () => { if(document.visibilityState!=="hidden")void refresh(); };
    window.addEventListener("evaorbit:native-ready", ready);
    window.addEventListener("evaorbit:native-active", ready);
    document.addEventListener("visibilitychange", ready);
    return () => {
      window.clearTimeout(initialRefresh);
      window.removeEventListener("evaorbit:native-ready", ready);
      window.removeEventListener("evaorbit:native-active", ready);
      document.removeEventListener("visibilitychange", ready);
    };
  }, [refresh]);

  async function connect() {
    if (!status || readOnly) return;
    setBusy(true); setError(""); setMessage("");
    try {
      const registrationResponse = await nativeApiFetch("/api/native/devices", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ installationId: status.installationId }),
      });
      const registration = await registrationResponse.json().catch(() => null) as { credential?: string; syncMetrics?: string[] } | { error?: string } | null;
      if (!registrationResponse.ok || !registration || !("credential" in registration) || typeof registration.credential !== "string") {
        throw new Error(apiErrorMessage(registration, "Could not register this iPhone"));
      }
      await nativeCall("healthkit.configureCredential", {
        credential: registration.credential,
        syncMetrics: (registration.syncMetrics ?? ["sleep"]).filter(metric => status.metrics.some(supported => supported.metric === metric)),
        ingestUrl: `${(await getNativeHostInfo())?.apiOrigin ?? window.location.origin}/api/healthkit/energy/ingest`,
      });
      await nativeCall<HealthKitStatus>("healthkit.requestAuthorization");
      await flushPendingMenstrualFlowToHealthKit();
      setMessage("Apple Health connection requested");
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not connect Apple Health");
    } finally { setBusy(false); }
  }

  async function syncNow() {
    if (readOnly) return;
    setBusy(true); setError(""); setMessage("");
    try {
      const pending = await flushPendingMenstrualFlowToHealthKit();
      const result = await nativeCall<{ synced: boolean }>("healthkit.syncNow");
      playNativeHaptic(result.synced && pending.failed===0 ? "success" : "warning");
      setMessage(result.synced && pending.failed===0 ? "Local Apple Health sync completed" : "Sync finished with an error; data remains queued safely");
      await refresh();
    } catch (cause) {
      playNativeHaptic("error");
      setError(cause instanceof Error ? cause.message : "Could not sync Apple Health");
    } finally { setBusy(false); }
  }

  async function disconnect() {
    if (!status || readOnly) return;
    setBusy(true); setError(""); setMessage("");
    try {
      const response = await nativeApiFetch("/api/native/devices", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ installationId: status.installationId }),
      });
      const result = await response.json().catch(() => null);
      if (!response.ok) throw new Error(apiErrorMessage(result, "Could not revoke this iPhone"));
      await nativeCall("healthkit.clearCredential");
      setMessage("Native upload credential revoked");
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not disconnect Apple Health");
    } finally { setBusy(false); }
  }

  return <section ref={copyScope} className="apple-health-section" aria-labelledby="apple-health-title">
    <div className="apple-health-heading">
      <div><h2 id="apple-health-title">{english ? "Health connection" : "健康数据连接"}</h2><p>Sleep retains intervals and stages. Heart Rate, Resting Heart Rate and HRV are requested read-only and stay sync disabled by default.</p></div>
      <span className={`status-pill ${nativeHost ? "" : "disabled"}`}>{nativeHost ? "Native Host" : "Web only"}</span>
    </div>
    {!nativeHost && <p className="apple-health-fallback">Open this page inside the EvaOrbit iOS app to connect Apple Health.</p>}
    {error && <><ErrorNotice>{error}</ErrorNotice><button className="button secondary" disabled={busy} onClick={() => void refresh()}>{english ? "Retry" : "重试"}</button></>}
    {nativeHost && status && <>
      <p role="status">{english ? !status.available ? "HealthKit is unavailable on this device." : !status.authorizationRequested ? "Health access has not been requested." : status.hasReadData ? "Health data has been read on this device." : "Access requested; no health data read yet." : !status.available ? "此设备无法使用 HealthKit。" : !status.authorizationRequested ? "尚未请求健康数据权限。" : status.hasReadData ? "本机已读取到健康数据。" : "已请求权限，尚未读取到健康数据。"}</p>
      {status.lastError && <ErrorNotice inline className="apple-health-error" details={status.lastError}>{english ? "The last Apple Health sync failed." : "上次 Apple 健康同步失败。"}</ErrorNotice>}

      {message && <ToastNotice message={message} onShown={() => setMessage("")} />}
      {!readOnly && <div className="apple-health-actions">
        {status.available && (!status.authorizationRequested || !status.credentialConfigured) && <button className="button primary" disabled={busy} onClick={() => void connect()}>{busy ? "Connecting…" : status.credentialConfigured ? "Update Health Access" : "Connect / Request Access"}</button>}
        {status.available && status.authorizationRequested && <button className="button secondary" disabled={busy} onClick={() => void syncNow()}>{busy ? "Syncing…" : "Sync Now"}</button>}

      </div>}
      <Disclosure className="settings-help" title={english ? "Sync details & supported data" : "同步详情与支持的数据"} description={english ? "Downloads, uploads and data types" : "下载、上传与数据类型"}>      <div className="apple-health-status-grid">
        <Status label="HealthKit" value={status.available ? "Available" : "Unavailable"} />
        <Status label="Access requested" value={status.authorizationRequested ? "Yes" : "No"} />
        <Status label="Data read" value={status.hasReadData ? "Yes" : "Not yet"} />
        <Status label="Pending upload" value={String(status.pendingCount)} />
        <Status label="Last local sync" value={formatTime(status.lastLocalSync)} />
        <Status label="Last upload" value={formatTime(status.lastSuccessfulUpload)} />
      </div>
      <div className="apple-health-metrics">{status.metrics.map((metric) => <div key={metric.metric}><strong>{metric.name}</strong><span>{status.backgroundDelivery[metric.metric] === "sync_disabled" ? "Read capability ready · Sync disabled" : `Background delivery: ${status.backgroundDelivery[metric.metric]?.replaceAll("_", " ") ?? "not requested"}`}</span></div>)}</div>
</Disclosure>
      {!readOnly && status.credentialConfigured && <Disclosure className="settings-help" title={english ? "Connection management" : "连接管理"}><button className="text-button danger-text" disabled={busy} onClick={() => void disconnect()}>{english ? "Revoke native upload" : "撤销本机上传凭证"}</button></Disclosure>}
      <p className="apple-health-privacy-note">HealthKit does not reveal whether read access was granted per metric. “Data read” changes only after EvaOrbit successfully receives samples.</p>
    </>}
  </section>;
}

function Status({ label, value }: { label: string; value: string }) {
  return <div><span>{label}</span><strong>{value}</strong></div>;
}
