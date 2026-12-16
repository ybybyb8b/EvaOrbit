"use client";
import { DateTimeInput } from "@/components/date-time-input";
import {NoteTextarea} from "@/components/note-textarea";
import {useFormPreview,FormPreviewNotice} from "@/components/form-preview";
import { ErrorNotice } from "@/components/error-notice";
import { Icon } from "@/components/icons";
import { ChoiceSelect } from "@/components/choice-select";
import { SearchableMultiSelect } from "@/components/searchable-multi-select";
import { SearchableSelect } from "@/components/searchable-select";
import { normalizeTrackerTimeRange, trackerDurationMinutes } from "@/lib/tracker-time-range";

import { type FormEvent, useId, useState } from "react";
import { FormSheet } from "@/components/form-sheet";
import { useLocale } from "@/components/locale-controller";
import { reconcileNativeNotifications } from "@/lib/native-bridge";
import { playNativeHaptic } from "@/lib/native-haptics";
import { responseError } from "@/lib/response-error";
import { translateUiCopy } from "@/lib/ui-copy";
import type { TrackerEntry, TrackerField } from "@/lib/types";
import styles from "./tracker-entry-editor.module.css";

function localDateTime(initialDate?: string) { const date = new Date(); date.setMinutes(date.getMinutes() - date.getTimezoneOffset()); return `${initialDate ?? date.toISOString().slice(0, 10)}T${date.toISOString().slice(11, 16)}`; }
function entryLocalTime(entry: Pick<TrackerEntry, "occurredAt">) { const date = new Date(entry.occurredAt); date.setMinutes(date.getMinutes() - date.getTimezoneOffset()); return date.toISOString().slice(0,16); }

export function TrackerEntryEditor({ trackerId, fields, initialDate, entry, onClose, onSaved, saveRecord, readOnly = false, centered = false, compact = false }: { compact?: boolean; centered?: boolean; readOnly?: boolean; trackerId: number; fields: TrackerField[]; initialDate?: string; entry?: Pick<TrackerEntry, "occurredAt" | "values" | "note"> & { id: number | string }; onClose: () => void; onSaved: () => Promise<void> | void; saveRecord?: (input: { occurredAt: string; values: Record<string, unknown>; note: string }) => Promise<void> }) {
  const previewOnly=useFormPreview();
  const { english } = useLocale();
  const [occurredAt, setOccurredAt] = useState(() => entry ? entryLocalTime(entry) : localDateTime(initialDate));
  const [note, setNote] = useState(entry?.note ?? "");
  const [values, setValues] = useState<Record<string, unknown>>(() => {
    const initial = { ...entry?.values };
    for (const field of fields) {
      if (!Object.hasOwn(initial, field.key) && Object.hasOwn(initial, String(field.id))) initial[field.key] = initial[String(field.id)];
      if (field.key !== String(field.id)) delete initial[String(field.id)];
      if (!field.archivedAt && field.type === "boolean" && initial[field.key] === undefined) initial[field.key] = entry ? false : field.defaultValue ?? false;
    }
    return initial;
  });
  const [working, setWorking] = useState(false);
  const [error, setError] = useState("");
  const activeFields = fields.filter((field) => !field.archivedAt);
  async function submit(event: FormEvent) {
    event.preventDefault(); if (working || readOnly || previewOnly) return; setWorking(true); setError("");
    try {
      const input = { occurredAt: entry && occurredAt === entryLocalTime(entry) ? entry.occurredAt : new Date(occurredAt).toISOString(), values, note };
      if (saveRecord) await saveRecord(input);
      else {
        const response = await fetch(`/api/trackers/${trackerId}/entries${entry ? `?entryId=${entry.id}` : ""}`, { method: entry ? "PATCH" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(input) });
        if (!response.ok) { setError(await responseError(response, english ? "Could not save the record. Please try again." : "保存失败，请重试。")); return; }
        try { await reconcileNativeNotifications(); } catch { /* Web Push remains the fallback. */ }
      }
      playNativeHaptic("light"); await onSaved(); onClose();
    } catch (reason) { setError(reason instanceof Error ? reason.message : english ? "Could not save the record. Please try again." : "保存失败，请重试。"); }
    finally { setWorking(false); }
  }
  function setFieldValue(field: TrackerField, value: unknown) { setValues((current) => ({ ...current, [field.key]: value })); }
  const content = <>
    <label className="field"><span>{english?"When":"时间"}</span><DateTimeInput required type="datetime-local" value={occurredAt} onChange={(event) => setOccurredAt(event.target.value)} /></label>
    {activeFields.length > 0 && <div className="tracker-values-grid">{activeFields.map((field) => compact && isBristolField(field) ? <BristolCapsules field={field} value={values[field.key]} onChange={value=>setFieldValue(field,value)} key={field.key}/> : <TrackerFieldInput field={field} value={values[field.key]} onChange={(value) => setFieldValue(field, value)} key={field.key} />)}</div>}
    {!compact && <label className="field"><span>{english?"Note":"备注"}</span><NoteTextarea maxLength={5000} value={note} onChange={(event) => setNote(event.target.value)} placeholder={english?"Optional":"选填"} /></label>}
    {error && <ErrorNotice>{error}</ErrorNotice>}
  </>;
  return <FormSheet className={`tracker-entry-sheet${centered ? " centered-modal" : ""}${compact ? ` ${styles.compact}` : ""}`} title={readOnly?(english?"View record":"查看记录"):entry?(english?"Edit record":"编辑记录"):(english?"Add details":"添加详情")} onClose={onClose} formId="tracker-entry-form" submitLabel={readOnly?undefined:english?"Save record":"保存记录"} busy={working} submitDisabled={previewOnly}><form id="tracker-entry-form" className="editor-card tracker-entry-form field-focus-surface" onSubmit={submit}>{previewOnly&&<FormPreviewNotice/>}
{readOnly ? <fieldset disabled className="tracker-entry-readonly"><p className="field-hint">只读验收，不会保存或上传。</p>{content}</fieldset> : content}
  </form></FormSheet>;
}

const bristolNumber=(option:string)=>option.match(/^(?:type\s*)?([1-7])(?:\s*型)?$/i)?.[1];
function isBristolField(field:TrackerField){
  return field.type==="single_select" && /bristol|布里斯托/i.test(`${field.key} ${field.name}`) && field.options.length===7 && new Set(field.options.map(bristolNumber).filter(Boolean)).size===7;
}
function BristolCapsules({field,value,onChange}:{field:TrackerField;value:unknown;onChange:(value:string)=>void}){
  const name=useId(),{language}=useLocale();
  return <fieldset className={styles.bristol}><legend>{translateUiCopy(field.name,language)}</legend><div className={styles.capsules}>
    {field.options.map(option=><label key={option}><input type="radio" name={name} required={field.required} value={option} checked={value===option} onChange={()=>onChange(option)}/><span>{bristolNumber(option)}</span></label>)}
  </div></fieldset>;
}

export function TrackerFieldInput({ field, value, onChange }: { field: TrackerField; value: unknown; onChange: (value: unknown) => void }) {
  const { english, language } = useLocale();
  const copy = (text: string) => translateUiCopy(text, language);
  const fieldName = copy(field.name);
  if (field.type === "time_range") return <TrackerTimeRangeInput field={field} value={value} onChange={onChange} />;
  if (field.type === "boolean") return <label className="tracker-check">
    <span className="user-content">{fieldName}</span>
    <span className="tracker-check-control">
      <input type="checkbox" checked={Boolean(value)} onChange={event => onChange(event.target.checked)} />
      <Icon name="check" />
    </span>
  </label>;
  if (field.type === "single_select" && field.options.length <= 10) return <label className="field"><span className="user-content">{fieldName}</span><ChoiceSelect required={field.required} value={typeof value === "string" ? value : ""} onChange={event=>onChange(event.target.value)}><option value="">{english?"Not selected":"未选择"}</option>{field.options.map(option=><option className="user-content" key={option} value={option}>{copy(option)}</option>)}</ChoiceSelect></label>;
  if (field.type === "single_select") return <div className="field"><span className="user-content">{fieldName}</span><SearchableSelect required={field.required} label={fieldName} value={typeof value === "string" ? value : ""} options={[{value:"",label:english?"Not selected":"未选择"},...field.options.map(option=>({value:option,label:copy(option)}))]} onValueChange={onChange} /></div>;
  if (field.type === "multi_select") {
    const selected = Array.isArray(value) ? value as string[] : [];
    const showSelectedTags = field.options.length > 10 || selected.some(option => !field.options.includes(option));
    return <fieldset className="tracker-multi-field">
      <legend className="user-content">{fieldName}</legend>
      <SearchableMultiSelect label={fieldName} required={field.required} showSelectedTags={showSelectedTags}
        options={field.options.map(option => ({ value: option, label: copy(option) }))} value={selected} onValueChange={onChange}/>
    </fieldset>;
  }
  if (field.type === "rating") return <label className="field" data-tracker-rating><span className="user-content">{fieldName}</span><ChoiceSelect required={field.required} value={typeof value === "number" ? value : ""} onChange={(event) => onChange(event.target.value ? Number(event.target.value) : null)}><option value="">{english?"Not rated":"未评分"}</option>{[1, 2, 3, 4, 5].map((score) => <option key={score} value={score}>{"★".repeat(score)}</option>)}</ChoiceSelect></label>;
  return <label className="field"><span className="user-content">{fieldName}{field.unit && ` (${field.unit})`}</span><input required={field.required} type={field.type === "number" ? "number" : "text"} step={field.type === "number" ? 10 ** -field.precision : undefined} value={typeof value === "string" || typeof value === "number" ? String(value) : ""} onChange={(event) => onChange(field.type === "number" ? (event.target.value ? Number(event.target.value) : null) : event.target.value)} /></label>;
}

function TrackerTimeRangeInput({ field, value, onChange }: { field: TrackerField; value: unknown; onChange: (value: unknown) => void }) {
  const { english } = useLocale();
  const range = value && typeof value === "object" ? value as Record<string, unknown> : {};
  function localValue(value: unknown) {
    if (typeof value !== "string" || !value) return "";
    const date = new Date(value);
    if (!Number.isFinite(date.getTime())) return "";
    date.setMinutes(date.getMinutes() - date.getTimezoneOffset());
    return date.toISOString().slice(0, 16);
  }
  function change(key: "startAt" | "endAt", next: string) {
    const nextRange = { ...range, [key]: next ? new Date(next).toISOString() : "" };
    if (!nextRange.startAt && !nextRange.endAt) { onChange(null); return; }
    try { onChange(normalizeTrackerTimeRange(nextRange)); } catch { onChange({ startAt: nextRange.startAt ?? "", endAt: nextRange.endAt ?? "" }); }
  }
  const duration = trackerDurationMinutes(value);
  const invalidOrder = Boolean(range.startAt && range.endAt && duration === null);
  return <fieldset className="tracker-time-range"><legend className="user-content">{field.name}</legend><div className="form-grid">
    <label className="field"><span>{english ? "Start" : "开始时间"}</span><DateTimeInput type="datetime-local" step="60" required={field.required || Boolean(range.endAt)} value={localValue(range.startAt)} onChange={event => change("startAt", event.target.value)} /></label>
    <label className="field"><span>{english ? "End" : "结束时间"}</span><DateTimeInput type="datetime-local" step="60" required={field.required || Boolean(range.startAt)} value={localValue(range.endAt)} ref={element => { element?.setCustomValidity(invalidOrder ? (english ? "End must be later than start" : "结束时间必须晚于开始时间") : ""); }} onChange={event => change("endAt", event.target.value)} /></label>
  </div><output>{invalidOrder ? (english ? "End must be later than start" : "结束时间必须晚于开始时间") : duration === null ? (english ? "Enter both times to calculate duration" : "填写起止时间后自动计算时长") : `${english ? "Duration" : "时长"} · ${Number(duration.toFixed(2))} ${english ? "min" : "分钟"}`}</output></fieldset>;
}
