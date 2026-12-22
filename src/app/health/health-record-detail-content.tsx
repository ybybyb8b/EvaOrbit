"use client";
import { confirmDestructive } from "@/components/destructive-confirmation";
import {PageTitle} from "@/components/page-navigation-heading";
import {useFormPreview} from "@/components/form-preview";
import {useHealthData} from "@/components/health-data-context";
import { ErrorNotice } from "@/components/error-notice";
import { useServerDataState } from "@/components/use-data-refresh";
import { useUiCopyScope } from "@/components/ui-copy-scope";
import { ToastNotice, showActionToast } from "@/components/action-toast";

import { useState } from "react";
import type {HealthNavigation} from "@/components/health-data-context";
import { Icon } from "@/components/icons";
import { FormSheet } from "@/components/form-sheet";
import type { HealthRecord } from "@/lib/types";
import { HealthRecordEditor } from "./health-record-editor";
import { formatRecordMoment, healthRecordStatusLabels, healthRecordTypeLabels, healthRecordUsesStatus } from "./health-record-utils";

export function HealthRecordDetailContent({ initial,navigation }: { initial: HealthRecord;navigation:HealthNavigation }) {
  const preview=useFormPreview();

  const {read}=useHealthData();

  const copyScope = useUiCopyScope<HTMLDivElement>();
  const router = navigation;
  const [record, setRecord] = useServerDataState(initial);
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");

  async function changeStatus() {
    if(preview)return;
    setError(""); setMessage("");
    const next = record.status === "active" ? "resolved" : "active";
    try {
      const response = await read(`/api/health/records/${record.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ status: next }) });
      const result = await response.json().catch(() => null) as HealthRecord | { error?: string } | null;
      if (!response.ok) { setError(result && "error" in result ? result.error || "Could not update this record" : "Could not update this record"); return; }
      setRecord(result as HealthRecord); setMessage(next === "resolved" ? "Record resolved" : "Record reopened");
    } catch { setError("Could not update this record"); }
  }

  async function remove() {
    if(preview)return;
    if (!(await confirmDestructive(`Delete “${record.title}”? This cannot be undone.`))) return;
    setError("");
    try {
      const response = await read(`/api/health/records/${record.id}`, { method: "DELETE" });
      if (response.ok) { showActionToast("Health record deleted", "deleted"); router.push("/health/records"); return; }
      const result = await response.json().catch(() => null) as { error?: string } | null;
      setError(result?.error || "Could not delete this record");
    } catch { setError("Could not delete this record"); }
  }

  return <div ref={copyScope} className="page health-page health-detail-page">
    <header className="health-detail-header"><div><span className="eyebrow">{healthRecordTypeLabels[record.type]}</span><PageTitle>{record.title}</PageTitle><div className="health-detail-meta">{healthRecordUsesStatus(record.type) && <span className={`health-status-pill ${record.status}`}>{healthRecordStatusLabels[record.status]}</span>}<time>{formatRecordMoment(record.occurredAt,record.occurredHasExplicitTime)}</time></div></div><span className="health-detail-header-icon"><Icon name="health" /></span></header>
    {message && <ToastNotice message={message} onShown={() => setMessage("")} />}
    {error && <ErrorNotice>{error}</ErrorNotice>}
    {editing && <FormSheet title="Edit health record" onClose={() => setEditing(false)} formId="health-record-detail-form" submitLabel="Save changes" busy={saving} submitDisabled={preview}><HealthRecordEditor formId="health-record-detail-form" editing={record} onSavingChange={setSaving} onCancel={() => setEditing(false)} onSaved={(next) => { setRecord(next); setEditing(false); setMessage("Health record saved"); }} /></FormSheet>}
    {!editing && <>
      <section className="health-detail-card"><div className="health-detail-summary"><span className="eyebrow">SUMMARY</span><p>{record.summary || "No summary added."}</p></div><dl className="health-detail-dates"><div><dt>Occurred</dt><dd>{formatRecordMoment(record.occurredAt,record.occurredHasExplicitTime)}</dd></div>{record.startedAt && <div><dt>Started</dt><dd>{formatRecordMoment(record.startedAt,record.startedHasExplicitTime)}</dd></div>}{record.endedAt && <div><dt>Ended</dt><dd>{formatRecordMoment(record.endedAt,record.endedHasExplicitTime)}</dd></div>}</dl>{Object.keys(record.details).length > 0 && <div className="health-detail-fields"><span className="eyebrow">DETAILS</span><dl>{Object.entries(record.details).map(([key, value]) => <div key={key}><dt>{key.replaceAll("_", " ")}</dt><dd>{value === null ? "—" : String(value)}</dd></div>)}</dl></div>}</section>
      <div className="health-detail-actions"><button className="button primary" onClick={() => setEditing(true)}><Icon name="edit" />Edit</button>{healthRecordUsesStatus(record.type) && <button className="button secondary" disabled={preview} onClick={() => void changeStatus()}>{record.status === "active" ? "Resolve" : "Reopen"}</button>}<button className="text-button danger" disabled={preview} onClick={() => void remove()} data-delete="action"><Icon name="trash" />Delete</button></div>
    </>}
  </div>;
}
