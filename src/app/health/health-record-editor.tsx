"use client";

import { useState, type FormEvent } from "react";
import { ErrorNotice } from "@/components/error-notice";
import { FormSheet } from "@/components/form-sheet";
import { Disclosure } from "@/components/disclosure";
import { ChoiceSelect } from "@/components/choice-select";
import { SearchableSelect } from "@/components/searchable-select";
import { SuggestedInput } from "@/components/suggested-input";
import { FormPreviewNotice, useFormPreview } from "@/components/form-preview";
import { useHealthData } from "@/components/health-data-context";
import { useLocale } from "@/components/locale-controller";
import { compactDateTimePayload, compactDateTimeValue, currentLocalDate, DateTimeField } from "@/components/date-time-field";
import { useFormHistory, historyValues } from "@/components/use-form-history";
import { apiErrorMessage } from "@/lib/response-error";
import { shiftDate } from "@/lib/time";
import { confirmDestructive } from "@/components/destructive-confirmation";
import { changes, severityLabels, severityKey, severityKeys } from "@/lib/symptom-episode";
import type { SymptomChange, SymptomFollowUp } from "@/lib/types";
import { noteTitle } from "@/lib/health-entry";
import type { HealthRecord, HealthRecordDetails, HealthRecordStatus, HealthRecordType } from "@/lib/types";
import {
  detailFields, healthRecordStatusLabels, healthRecordStatusLabelsZh, healthRecordTypeLabels,
  healthRecordTypeLabelsZh, healthRecordUsesStatus,
} from "./health-record-utils";
import styles from "./health-records.module.css";

type Draft = {
  type: HealthRecordType;
  title: string;
  summary: string;
  occurredAt: string;
  status: HealthRecordStatus;
  startedAt: string;
  endedAt: string;
  details: HealthRecordDetails;
};

const labels = {
  symptom: { en: ["Onset date", "Symptom name"], zh: ["出现日期", "症状名称"] },
  medication: { en: ["Medication start date", "Medication name"], zh: ["用药开始日期", "药物名称"] },
  visit: { en: ["Visit date", "Visit title"], zh: ["就诊日期", "就诊标题"] },
  test: { en: ["Test date", "Test name"], zh: ["检查日期", "检查项目"] },
  condition: { en: ["Date first noticed", "Condition name"], zh: ["发现日期", "状况名称"] },
  treatment: { en: ["Treatment date", "Treatment name"], zh: ["治疗日期", "治疗名称"] },
  measurement: { en: ["Measurement date", "Measurement name"], zh: ["测量日期", "测量项目"] },
  note: { en: ["Date", "Title"], zh: ["日期", "标题"] },
};

const suggestedKeys = new Set(["severity", "provider", "frequency", "unit", "source"]);

function emptyDraft(type: HealthRecordType, initialDate?: string): Draft {
  return { type, title: "", summary: "", occurredAt: initialDate ?? currentLocalDate(), status: healthRecordUsesStatus(type) ? "active" : "resolved", startedAt: "", endedAt: "", details: {} };
}

function draftFromRecord(record: HealthRecord): Draft {
  return {
    type: record.type, title: record.title, summary: record.summary, status: record.status, details: record.type === "symptom" && severityKey(record.details.severity)
      ? { ...record.details, severity: severityKey(record.details.severity)! } : record.details,
    occurredAt: compactDateTimeValue(record.occurredAt, record.occurredHasExplicitTime),
    startedAt: compactDateTimeValue(record.startedAt, record.startedHasExplicitTime),
    endedAt: compactDateTimeValue(record.endedAt, record.endedHasExplicitTime),
  };
}

export function HealthRecordEditor({ editing, initialType, initialDate, onCancel, onSaved, formId, onSavingChange }: { editing?: HealthRecord; initialType?: Exclude<HealthRecordType, "note">; initialDate?: string; onCancel: () => void; onSaved: (record: HealthRecord) => void | Promise<void>; formId?: string; onSavingChange?: (saving: boolean) => void }) {
  const preview = useFormPreview();
  const { read } = useHealthData();
  const { english } = useLocale();
  const [draft, setDraft] = useState<Draft>(() => editing ? draftFromRecord(editing) : emptyDraft(initialType ?? "symptom", initialDate));
  const [savedTypes, setSavedTypes] = useState<Partial<Record<HealthRecordType, Draft>>>({});
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const history = useFormHistory(`/api/health/records?type=${draft.type}&limit=100`, undefined, read);

  const tracked = Boolean(editing?.episode?.updates.length);
  const usesStatus = healthRecordUsesStatus(draft.type) && !tracked;
  const showStart = draft.type === "condition" || Boolean(draft.startedAt);
  const showEnd = Boolean(draft.endedAt) || (usesStatus && draft.type !== "condition" && draft.status === "resolved");
  const [dateLabel, titleLabel] = labels[draft.type][english ? "en" : "zh"];
  const typeLabel = english ? "Record type" : "记录类型";
  const typeLabels = english ? healthRecordTypeLabels : healthRecordTypeLabelsZh;
  const statusLabels = english ? healthRecordStatusLabels : healthRecordStatusLabelsZh;
  const optional = english ? "(optional)" : "（可选）";
  const heading = editing ? (english ? "Edit health record" : "编辑健康记录") : (english ? "Add health record" : "新增健康记录");
  const failed = english ? "Could not save this record" : "无法保存这条记录";

  function setField<Key extends keyof Draft>(key: Key, value: Draft[Key]) {
    setDraft(current => ({ ...current, [key]: value }));
  }

  function selectType(type: HealthRecordType) {
    if (draft.type === type) return;
    setSavedTypes(previous => ({ ...previous, [draft.type]: draft }));
    setDraft(savedTypes[type] ?? emptyDraft(type, draft.occurredAt));
    setError("");
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (preview) return;
    setError("");
    setSaving(true);
    onSavingChange?.(true);
    try {
      const occurred = compactDateTimePayload(draft.occurredAt);
      const started = draft.startedAt ? compactDateTimePayload(draft.startedAt) : null;
      const endValue = showEnd ? draft.endedAt : "";
      const ended = endValue ? compactDateTimePayload(endValue) : null;
      if (endValue && endValue < draft.occurredAt.slice(0, endValue.length)) {
        setError(english ? "The end cannot be before the start." : "结束日期或时间不能早于开始。");
        return;
      }
      const details = Object.fromEntries(Object.entries(draft.details).filter(([, value]) => value !== "" && value !== undefined));
      const title = draft.title.trim() || (draft.type === "note" ? noteTitle(draft.summary) : "");
      if (!title) {
        setError(english ? "Enter a note or title." : "写下内容或填写标题后再保存。");
        return;
      }
      const body = {
        expectedVersion: editing?.updatedAt, type: draft.type, title, summary: draft.summary, status: tracked ? undefined : draft.status,
        occurredAt: occurred.value, occurredHasExplicitTime: occurred.hasExplicitTime,
        startedAt: started?.value ?? null, startedHasExplicitTime: started?.hasExplicitTime ?? false,
        endedAt: tracked ? undefined : ended?.value ?? null, endedHasExplicitTime: tracked ? undefined : ended?.hasExplicitTime ?? false,
        details,
      };
      const response = await read(editing ? `/api/health/records/${editing.id}` : "/api/health/records", {
        method: editing ? "PATCH" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
      });
      const result = await response.json().catch(() => null);
      if (!response.ok || !result) {
        setError(apiErrorMessage(result, failed));
        return;
      }
      await onSaved(result as HealthRecord);
    } catch {
      setError(failed);
    } finally {
      setSaving(false);
      onSavingChange?.(false);
    }
  }

  const note = draft.type === "note";
  const symptom = draft.type === "symptom";
  const suggestions = historyValues(history, "title");
  const levels = english ? ["Mild", "Moderate", "Severe"] : ["轻度", "中度", "重度"];
  const fields = detailFields[draft.type];
  const primary = fields.filter(field => ["value", "unit", "result", "dose", "frequency", "treatment"].includes(field.key)
    || (draft.type === "visit" && field.key === "provider"));
  const extra = fields.filter(field => !primary.includes(field) && (field.key !== "reason" || Boolean(editing?.details.reason)) && (!symptom || field.key !== "severity" || Boolean(draft.details.severity && !severityKey(draft.details.severity))));
  function renderFields(items: typeof fields) {
    if (!items.length) return null;
    return <div className={styles.editorDetails} data-count={items.length}>
      {items.map(field => {
        const label = english ? field.label : field.zh;
        return <div className="field" key={field.key}>
          <span>{label} <small>{optional}</small></span>
          <SuggestedInput suggestionLabel={label} suggestions={suggestedKeys.has(field.key)
            ? [...historyValues(history, `details.${field.key}`), ...(field.key === "severity" ? levels : [])] : []}
            value={String(draft.details[field.key] ?? "")} placeholder={field.placeholder}
            onValueChange={value => setDraft(current => ({ ...current, details: { ...current.details, [field.key]: value } }))} />
        </div>;
      })}
    </div>;
  }
  const prompt = symptom ? (english ? "What’s bothering you?" : "哪里不舒服？")
    : draft.type === "visit" ? (english ? "What was the visit for?" : "因为什么去看医生？") : titleLabel;
  const matches = symptom ? suggestions.filter(value => value !== draft.title && value.toLowerCase().includes(draft.title.trim().toLowerCase())).slice(0, 4) : [];
  const name = <div className="field">
    <span>{prompt}{note && <small>{optional}</small>}</span>
    <SuggestedInput suggestionLabel={prompt} suggestions={note || symptom ? [] : suggestions}
      required={!note} maxLength={200} placeholder={symptom ? (english ? "Enter symptom" : "输入症状") : undefined} value={draft.title} onValueChange={value => setField("title", value)} />
  </div>;
  const body = <label className="field">
    <span>{note ? (english ? "Note" : "正文") : draft.type === "visit" ? (english ? "Doctor’s assessment" : "医生怎么说？") : (english ? "Notes" : "补充描述")} <small>{optional}</small></span>
    <textarea rows={3} className={note ? styles.noteBody : undefined} maxLength={5000} value={draft.summary} onChange={event => setField("summary", event.target.value)} />
  </label>;
  const options = (Object.keys(typeLabels) as HealthRecordType[]).filter(type => type !== "note" || editing?.type === "note");
  const showNotes = symptom || draft.type === "visit";
  return <form id={formId} className={`editor-card field-focus-surface ${styles.editor}`} onSubmit={submit}>
    {preview && <FormPreviewNotice />}
    {!formId && <h2>{heading}</h2>}
    {note ? body : name}
    {symptom && <>
      {matches.length > 0 && <div className={styles.historyPicks}>
        {matches.map(value => <button type="button" data-form-change key={value} onClick={() => setField("title", value)}>{value}</button>)}
      </div>}
      <div className="field">
        <span>{english ? "Severity" : "程度"} <small>{optional}</small></span>
        <div className={styles.picks} data-count="3">{severityKeys.map(level => <button type="button" data-form-change key={level}
          aria-pressed={draft.details.severity === level} onClick={() => setField("details", {
            ...draft.details, severity: draft.details.severity === level ? "" : level,
          })}>{severityLabels[level][english ? 1 : 0]}</button>)}</div>
      </div>
    </>}
    {renderFields(primary)}
    <HealthDateTime quick label={symptom ? (english ? "When did it start?" : "什么时候开始？") : dateLabel}
      timeLabel={english ? "Time" : "时间"} value={draft.occurredAt} onChange={value => setField("occurredAt", value)} />
    {showNotes && body}
    {(editing || extra.length > 0 || !showNotes || usesStatus) && <Disclosure key={draft.type} className={styles.moreDetails} title={english ? "More details" : "更多信息"} defaultOpen={Boolean(editing || (!showNotes && draft.summary) || (symptom && draft.details.severity && !severityKey(draft.details.severity)))}>
      <div className={styles.editor}>
        {note ? name : !showNotes && body}
        {editing && !editing.episode && <div className="field">
          <span>{typeLabel}</span>
          <SearchableSelect label={typeLabel} value={draft.type} onValueChange={value => selectType(value as HealthRecordType)}
            options={options.map(value => ({ value, label: typeLabels[value] }))} searchable={false} presentation="dropdown" />
        </div>}
        {renderFields(extra)}
        {usesStatus && <label className="field">
          <span>{english ? "Status" : "状态"}</span>
          <ChoiceSelect value={draft.status} onChange={event => setField("status", event.target.value as HealthRecordStatus)}>
            {Object.entries(statusLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </ChoiceSelect>
        </label>}
        {showStart && <HealthDateTime label={english ? "Start date" : "开始日期"} timeLabel={english ? "Start time" : "开始时间"}
          value={draft.startedAt} onChange={value => setField("startedAt", value)} optionalDate />}
        {!tracked && showEnd && <HealthDateTime label={english ? "End date" : "结束日期"} timeLabel={english ? "End time" : "结束时间"}
          value={draft.endedAt} onChange={value => setField("endedAt", value)} optionalDate />}
      </div>
    </Disclosure>}
    {error && <ErrorNotice>{error}</ErrorNotice>}
    {!formId && <div className="health-editor-actions">
      <button type="button" className="button secondary" onClick={onCancel}>{english ? "Cancel" : "取消"}</button>
      <button className="button primary" disabled={saving || preview}>{saving ? (english ? "Saving…" : "保存中…") : (english ? "Save" : "保存")}</button>
    </div>}
  </form>;
}

function HealthDateTime({ label, timeLabel, value, onChange, optionalDate = false, quick = false }: {
  label: string; timeLabel: string; value: string; onChange: (value: string) => void; optionalDate?: boolean; quick?: boolean;
}) {
  const date = value.slice(0, 10);
  const time = value.slice(11, 16);
  const { english } = useLocale();
  const [expanded, setExpanded] = useState(false);
  const today = currentLocalDate();
  const yesterday = shiftDate(today, -1);
  const detailed = expanded || Boolean(time) || (date !== today && date !== yesterday);
  const calendar = <DateTimeField label={label} timeLabel={timeLabel} optionalDate={optionalDate} value={{ date, time }}
    onChange={next => onChange(next.time ? `${next.date}T${next.time}` : next.date)} />;
  if (!quick || detailed) return calendar;
  return <div className="field">
    <span>{label}</span>
    <div className={styles.picks} role="group" aria-label={label}>
      {[[today, english ? "Today" : "今天"], [yesterday, english ? "Yesterday" : "昨天"]].map(([day, caption]) =>
        <button type="button" key={day} data-form-change aria-pressed={date === day}
          onClick={() => onChange(day)}>{caption}</button>)}
      <button type="button" onClick={() => setExpanded(true)}>{english ? "Date & time" : "日期与时间"}</button>
    </div>
  </div>;
}

export function SymptomUpdate({ record, entry, onSaved }: { record: HealthRecord; entry?: SymptomFollowUp; onSaved: (item: HealthRecord) => void }) {
  const { english } = useLocale();
  const lang = english ? 1 : 0;
  const { read } = useHealthData();
  const preview = useFormPreview();
  const [open, setOpen] = useState(false);
  const [when, setWhen] = useState("");
  const [change, setChange] = useState<SymptomChange>("note");
  const [severity, setSeverity] = useState<SymptomFollowUp["severity"]>();
  const [notes, setNotes] = useState("");
  const [version, setVersion] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const reopen = entry ? entry.change === "reopened" : record.status === "resolved";
  const choices = ["better", "same", "worse", "recovered"] as const;
  const formId = `follow-up-${record.id}-${entry?.id ?? "new"}`;
  const empty = change === "note" && !severity && !notes.trim();
  if (record.type !== "symptom") return null;
  async function removeEntry() {
    if (!entry || saving || preview) return;
    if (!await confirmDestructive(english ? "Delete just this follow-up? The symptom and linked records will be kept." : "删除这条跟进？原症状和关联记录都会保留。")) return;
    await save(true);
  }
  async function save(removing = false) {
    if (saving || preview || (!removing && empty)) return;
    setSaving(true);
    setError("");
    try {
      const at = removing ? null : compactDateTimePayload(when);
      const episodeAction = at ? { action: "update", id: entry?.id, occurredAt: at.value, hasExplicitTime: at.hasExplicitTime,
        change, severity: change === "recovered" ? undefined : severity, notes } : { action: "delete", id: entry?.id };
      const response = await read(`/api/health/records/${record.id}`, {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ expectedVersion: version, episodeAction }),
      });
      const item = await response.json();
      if (!response.ok) {
        if (english && response.status === 409) throw new Error("The record changed. Refresh and try again.");
        if (english && removing && response.status === 400) throw new Error("Later entries depend on this change. Review them first.");
        throw new Error(apiErrorMessage(item, english ? "Could not save." : "保存失败。"));
      }
      setOpen(false);
      onSaved(item);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally { setSaving(false); }
  }
  return <>
    <button type="button" className="text-button" onClick={() => {
      setVersion(record.updatedAt);
      setWhen(entry ? compactDateTimeValue(entry.occurredAt, entry.hasExplicitTime) : currentLocalDate());
      setChange(entry?.change ?? (reopen ? "reopened" : "note"));
      setSeverity(severityKey(entry?.severity));
      setNotes(entry?.notes ?? "");
      setError("");
      setOpen(true);
    }}>{entry ? (english ? "Edit follow-up" : "编辑跟进") : reopen ? (english ? "Reopen" : "重新开启") : (english ? "Follow up" : "跟进")}</button>
    {open && <FormSheet title={entry ? (english ? "Edit follow-up" : "编辑跟进") : record.title} formId={formId} onClose={() => setOpen(false)} busy={saving}
      submitLabel={reopen && !entry ? (english ? "Reopen" : "重新开启") : (english ? "Save" : "保存")} submitDisabled={preview || empty}>
      <form id={formId} className={styles.editor} onSubmit={event => { event.preventDefault(); void save(); }}>
        {preview && <FormPreviewNotice />}
        {!reopen && <div className={styles.picks} data-count="4">{choices.map(key => <button key={key} type="button" data-form-change aria-pressed={change === key}
          onClick={() => setChange(change === key ? "note" : key)}>{changes[key][lang]}</button>)}</div>}
        {change !== "recovered" && <div className="field">
          <span>{english ? "Current severity (optional)" : "当前程度（可选）"}</span>
          <div className={styles.picks}>{(["mild", "moderate", "severe"] as const).map(key =>
            <button key={key} type="button" data-form-change aria-pressed={severity === key}
              onClick={() => setSeverity(severity === key ? undefined : key)}>{severityLabels[key][lang]}</button>)}</div>
        </div>}
        <label className="field"><span>{english ? "What changed?" : "有什么变化？"}</span>
          <textarea rows={2} maxLength={5000} className={styles.noteBody} value={notes} onChange={e => setNotes(e.target.value)} />
        </label>
        <HealthDateTime quick label={english ? "Date" : "日期"} timeLabel={english ? "Time" : "时间"} value={when} onChange={setWhen} />
        {error && <ErrorNotice>{error}</ErrorNotice>}
        {entry && <button type="button" className="text-button danger" disabled={saving || preview} data-delete="action"
          onClick={removeEntry}>{english ? "Delete follow-up" : "删除这条跟进"}</button>}
      </form>
    </FormSheet>}
  </>;
}
