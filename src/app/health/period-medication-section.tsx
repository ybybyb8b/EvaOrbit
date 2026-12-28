"use client";
import {DateTimeInput} from "@/components/date-time-input";
import { confirmDestructive } from "@/components/destructive-confirmation";
import {NoteTextarea} from "@/components/note-textarea";
import { Droplet, Pill, Plus } from "reicon-react";
import { Disclosure } from "@/components/disclosure";
import {useFormPreview,FormPreviewNotice} from "@/components/form-preview";
import {useHealthData,type HealthRead} from "@/components/health-data-context";
import { ErrorNotice } from "@/components/error-notice";
import { apiErrorMessage } from "@/lib/response-error";
import { useServerDataState, useDataRefresh } from "@/components/use-data-refresh";
import { BottomLogScope } from "@/components/bottom-log";
import { QuickLogPicker, type QuickLogOption } from "@/components/quick-log-picker";
import { ChoiceSelect } from "@/components/choice-select";
import { SearchableSelect } from "@/components/searchable-select";
import { ToastNotice } from "@/components/action-toast";

import { useState } from "react";
import { compactDateTimePayload, compactDateTimeValue, currentLocalDate, DateTimeField } from "@/components/date-time-field";
import { FormSheet } from "@/components/form-sheet";
import { Icon } from "@/components/icons";
import { useLocale } from "@/components/locale-controller";
import { flushPendingMenstrualFlowToHealthKit, syncMenstrualFlowToHealthKit } from "@/lib/healthkit-menstrual-flow";
import { PERIOD_MEDICATION_REMINDER_SOURCE } from "@/lib/reminder-source-registry";
import { dateRange, EVAORBIT_TIME_ZONE } from "@/lib/time";
import { healthPeriodHistoryFrom } from "@/lib/health-period-range";
import { periodDayForDate } from "@/lib/timeline";
import type { MedicationDoseEvent, MedicationPreset, MenstrualFlowRecord, MenstrualPeriod, ScheduledNotification } from "@/lib/types";

type Saved = () => void | Promise<void>;
type PeriodLogKind = "start" | "flow" | "dose" | "preset";
const flowLabels = { none: { en: "No flow", zh: "无" }, unspecified: { en: "Unspecified", zh: "未指定" }, light: { en: "Light", zh: "少量" }, medium: { en: "Medium", zh: "中等" }, heavy: { en: "Heavy", zh: "大量" } } as const;
function flowLabel(flow: MenstrualFlowRecord["flow"], english: boolean) { return flowLabels[flow][english ? "en" : "zh"]; }

async function jsonRequest<T>(read:HealthRead,url: string, init?: RequestInit) { const response = await read(url, init), body = await response.json().catch(() => null); if (!response.ok) throw new Error(apiErrorMessage(body, "Could not save this record")); return body as T; }
function formatWhen(value: string, hasTime = true, english = false) { return new Date(value).toLocaleString(english ? "en-US" : "zh-CN", { month: "short", day: "numeric", hour: hasTime ? "2-digit" : undefined, minute: hasTime ? "2-digit" : undefined, timeZone: EVAORBIT_TIME_ZONE }); }
function periodLabel(item: MenstrualPeriod, english: boolean) { return `${item.startedOn}${item.endedOn ? ` - ${item.endedOn}` : english ? " · Active" : " · 进行中"}`; }
function periodLength(item: MenstrualPeriod) { return item.endedOn ? Math.floor((Date.parse(`${item.endedOn}T12:00:00Z`) - Date.parse(`${item.startedOn}T12:00:00Z`)) / 86_400_000) + 1 : null; }

export function PeriodMedicationSection({ initialPeriods, initialFlows, initialPresets, initialDoses, initialReminders }: { initialPeriods: MenstrualPeriod[]; initialFlows: MenstrualFlowRecord[]; initialPresets: MedicationPreset[]; initialDoses: MedicationDoseEvent[]; initialReminders: ScheduledNotification[] }) {
  const preview=useFormPreview();

  const {read}=useHealthData();

  useDataRefresh("/health", () => reload());
  const { english } = useLocale();
  const [periods, setPeriods] = useServerDataState(initialPeriods), [flows, setFlows] = useServerDataState(initialFlows), [presets, setPresets] = useServerDataState(initialPresets), [doses, setDoses] = useServerDataState(initialDoses), [reminders, setReminders] = useServerDataState(initialReminders);
  const [open, setOpen] = useState<"start" | "period" | "flow" | "dose" | "preset" | null>(null), [editingFlow, setEditingFlow] = useState<MenstrualFlowRecord>(), [editingDose, setEditingDose] = useState<MedicationDoseEvent>(), [editingPreset, setEditingPreset] = useState<MedicationPreset>();
  const [editingPeriod, setEditingPeriod] = useState<MenstrualPeriod>();
  const [endingPeriod, setEndingPeriod] = useState(false);
  const [logPickerOpen, setLogPickerOpen] = useState(false);
  const [message, setMessage] = useState(""), [error, setError] = useState("");
  const today = currentLocalDate();
  const currentContext = periodDayForDate([...periods].sort((a,b) => b.startedOn.localeCompare(a.startedOn)), today, today);
  const current = currentContext?.period ?? null;
  const currentFlows = current ? flows.filter((item) => item.periodId === current.id) : [];
  const currentDoses = current ? doses.filter((item) => item.periodId === current.id) : [];
  const currentDay = currentContext?.day ?? null;
  const logOptions: QuickLogOption<PeriodLogKind>[] = [
    current
      ? { kind: "flow", icon: Droplet, en: "Log flow", zh: "记录经量" }
      : { kind: "start", icon: Droplet, en: "Start period", zh: "开始经期" },
    { kind: "dose", icon: Pill, en: "Log dose", zh: "记录服药", disabled: !presets.length },
    ...(!presets.length ? [{ kind: "preset" as const, icon: Plus, en: "Add medication", zh: "添加药物配置" }] : []),
  ];

  function chooseLog(kind: PeriodLogKind) {
    setLogPickerOpen(false);
    if (kind === "flow") setEditingFlow(undefined);
    if (kind === "dose") setEditingDose(undefined);
    if (kind === "preset") setEditingPreset(undefined);
    setOpen(kind);
  }

  async function reload() {
    const from = healthPeriodHistoryFrom(currentLocalDate()), fromInstant = encodeURIComponent(dateRange(from).from);
    const [p, f, m, d, n, a] = await Promise.all([read(`/api/health/periods?limit=30&from=${from}`, { cache: "no-store" }), read(`/api/health/menstrual-flow?limit=30&from=${fromInstant}`, { cache: "no-store" }), read("/api/health/medications?limit=100", { cache: "no-store" }), read(`/api/health/medication-doses?limit=30&from=${fromInstant}`, { cache: "no-store" }), read("/api/notifications", { cache: "no-store" }), read("/api/health/periods?activeOnly=true&limit=1", { cache: "no-store" })]);
    const active: MenstrualPeriod[] = a.ok ? await a.json() : periods.filter(item => !item.endedOn);
    const oldActive = active.find(item => item.startedOn < from);
    const [activeFlows, activeDoses] = oldActive ? await Promise.all([jsonRequest<MenstrualFlowRecord[]>(read,`/api/health/menstrual-flow?periodId=${oldActive.id}&limit=30`, { cache: "no-store" }), jsonRequest<MedicationDoseEvent[]>(read,`/api/health/medication-doses?periodId=${oldActive.id}&limit=30`, { cache: "no-store" })]) : [[], []];
    if (p.ok) { const recent: MenstrualPeriod[] = await p.json(); setPeriods([...new Map([...recent, ...active].map(item => [item.id, item])).values()].sort((x,y) => y.startedOn.localeCompare(x.startedOn))); }
    if (f.ok) { const recent: MenstrualFlowRecord[] = await f.json(); setFlows([...new Map([...recent, ...activeFlows].map(item => [item.id, item])).values()].sort((x,y) => y.occurredAt.localeCompare(x.occurredAt))); }
    if (d.ok) { const recent: MedicationDoseEvent[] = await d.json(); setDoses([...new Map([...recent, ...activeDoses].map(item => [item.id, item])).values()].sort((x,y) => y.takenAt.localeCompare(x.takenAt))); }
    if (m.ok) setPresets(await m.json());
    if (n.ok) { const body = await n.json(); setReminders((body.upcoming ?? []).filter((item: ScheduledNotification) => item.sourceType === PERIOD_MEDICATION_REMINDER_SOURCE)); }
  }
  async function saved(text: string) { setOpen(null); setEditingFlow(undefined); setEditingDose(undefined); setEditingPreset(undefined); setMessage(text); setError(""); await reload(); }
  async function remove(kind: "flow" | "dose" | "preset", id: number) {
    if(preview)return;
    if (!(await confirmDestructive(english ? kind === "preset" ? "Archive this medication preset?" : "Delete this record?" : kind === "preset" ? "归档这个药物配置？" : "删除这条记录？", kind === "preset" ? "archive" : "delete"))) return;
    setError("");
    try { const base = kind === "flow" ? "menstrual-flow" : kind === "dose" ? "medication-doses" : "medications"; const response = await read(`/api/health/${base}/${id}`, { method: "DELETE" }); if (!response.ok) throw new Error(apiErrorMessage(await response.json().catch(() => null), "Could not remove this record")); if (kind === "flow") void flushPendingMenstrualFlowToHealthKit(); await saved(english ? kind === "preset" ? "Medication archived" : "Record deleted" : kind === "preset" ? "药物配置已归档" : "记录已删除"); } catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)); }
  }

  return <section className="health-section period-medication-section" aria-labelledby="period-medication-title">
    <BottomLogScope label={english ? "Log period or medication" : "记录经期或用药"} onClick={() => setLogPickerOpen(true)} />
    {logPickerOpen && <FormSheet className="period-log-picker-sheet" title={english ? "Log period or medication" : "记录经期或用药"} onClose={() => setLogPickerOpen(false)}>
      <QuickLogPicker options={logOptions} onChoose={chooseLog}/>
    </FormSheet>}
    {open === "start" && <StartPeriodEditor initialDate={currentLocalDate()} onClose={() => setOpen(null)} onSaved={() => saved(english ? "Period started" : "经期已开始")} />}
    {open === "period" && editingPeriod && <PeriodEditor record={editingPeriod} ending={endingPeriod} onClose={() => setOpen(null)} onSaved={() => saved(english ? "Period updated" : "经期已更新")} />}
    {open === "flow" && <PeriodFlowEditor initialDate={currentLocalDate()} periods={periods} record={editingFlow} onClose={() => setOpen(null)} onSaved={() => saved(english ? "Menstrual flow saved" : "经量记录已保存")} />}
    {open === "dose" && <MedicationDoseEditor initialDate={currentLocalDate()} periods={periods} presets={presets} record={editingDose} onClose={() => setOpen(null)} onSaved={() => saved(english ? "Dose saved" : "服药记录已保存")} />}
    {open === "preset" && <MedicationPresetEditor record={editingPreset} onClose={() => setOpen(null)} onSaved={() => saved(english ? "Medication settings saved" : "药物配置已保存")} />}
    <div className="section-heading"><div><h2 id="period-medication-title">{english ? "Current period" : "当前经期"}</h2></div></div>
    {message && <ToastNotice message={message} onShown={() => setMessage("")} />}{error && <ErrorNotice role="alert">{error}</ErrorNotice>}
    {!current ? <div className="period-empty"><div><strong>{english ? "No active period" : "当前没有进行中的经期"}</strong><p>{english ? "Start when bleeding begins. Earlier records remain in Home Timeline." : "经期开始时再记录，历史继续在首页 Timeline 查看。"}</p></div><div className="period-primary-actions page-log-controls"><button className="button primary" onClick={() => setOpen("start")}>{english ? "Start period" : "开始经期"}</button></div></div> : <>
      <div className="period-overview"><div className="period-day"><span>{english ? "Current period" : "当前周期"}</span><strong>{english ? `Day ${currentDay}` : `第 ${currentDay} 天`}</strong><small>{english ? `Started ${current.startedOn}` : `${current.startedOn} 开始`}</small></div><dl><div><dt>{english ? "Recent flow" : "最近经量"}</dt><dd>{currentFlows[0] ? `${flowLabel(currentFlows[0].flow, english)} · ${formatWhen(currentFlows[0].occurredAt, currentFlows[0].occurredHasExplicitTime, english)}` : (english ? "Not logged" : "尚未记录")}</dd></div><div><dt>{english ? "Recent dose" : "最近服药"}</dt><dd>{currentDoses[0] ? `${currentDoses[0].medicationNameSnapshot}${currentDoses[0].doseText ? ` · ${currentDoses[0].doseText}` : ""}` : (english ? "Not logged" : "尚未记录")}</dd></div><div><dt>{english ? "Next reminder" : "下一次提醒"}</dt><dd>{reminders[0] ? formatWhen(reminders[0].scheduledAt, true, english) : presets.some((item) => item.reminderEnabled && item.periodLinkEnabled) ? (english ? "Waiting for a dose" : "等待服药记录") : (english ? "Off" : "关闭")}</dd></div></dl></div>
      <div className="period-primary-actions page-log-controls"><button className="button primary" onClick={() => { setEditingFlow(undefined); setOpen("flow"); }}><Icon name="plus" />{english ? "Log flow" : "记录经量"}</button><button className="button secondary" disabled={!presets.length} onClick={() => { setEditingDose(undefined); setOpen("dose"); }}><Icon name="plus" />{english ? "Log dose" : "记录服药"}</button></div><div className="period-management-actions"><button className="text-button" onClick={() => { setEditingPeriod(current); setEndingPeriod(false); setOpen("period"); }}>{english ? "Edit period" : "编辑经期"}</button>{!current.endedOn && <button className="text-button period-end-action" onClick={() => { setEditingPeriod(current); setEndingPeriod(true); setOpen("period"); }}>{english ? "End period" : "结束经期"}</button>}</div>
      <Disclosure className="training-history period-records" title={english ? "Edit recent records" : "编辑近期记录"} description={english ? "Current period" : "当前周期"} trailing={currentFlows.length + currentDoses.length}>{currentFlows.length ? <RecordList items={currentFlows.slice(0, 4).map((item) => ({ id: item.id, time: formatWhen(item.occurredAt, item.occurredHasExplicitTime, english), title: flowLabel(item.flow, english), detail: item.source === "apple_health" ? "Apple Health" : item.notes || (english ? "Menstrual flow" : "经量记录"), edit: item.source === "apple_health" ? undefined : () => { setEditingFlow(item); setOpen("flow"); }, remove: item.source === "apple_health" ? undefined : () => void remove("flow", item.id), english }))} /> : null}{currentDoses.length ? <RecordList items={currentDoses.slice(0, 4).map((item) => ({ id: item.id, time: formatWhen(item.takenAt, true, english), title: item.medicationNameSnapshot, detail: item.doseText || item.notes || (english ? "Dose recorded" : "已记录服用"), edit: () => { setEditingDose(item); setOpen("dose"); }, remove: () => void remove("dose", item.id), english }))} /> : null}</Disclosure>
    </>}
    {periods.some((item) => item.endedOn) && <EarlierPeriods periods={periods.filter((item) => item.endedOn)} english={english} edit={(item) => { setEditingPeriod(item); setEndingPeriod(false); setOpen("period"); }} />}
    <MedicationPresets presets={presets} reminders={reminders} english={english} add={() => { setEditingPreset(undefined); setOpen("preset"); }} edit={(item) => { setEditingPreset(item); setOpen("preset"); }} remove={(id) => void remove("preset", id)} />
  </section>;
}

function EarlierPeriods({ periods, english, edit }: { periods: MenstrualPeriod[]; english: boolean; edit: (item: MenstrualPeriod) => void }) { return <Disclosure className="period-history" title={english ? "Last six months" : "近半年经期"} description={english ? "Earlier records are available in Home Timeline" : "更早记录可在首页 Timeline 查看"} trailing={periods.length}><div className="period-history-list">{periods.map((item) => { const days = periodLength(item); return <button type="button" key={item.id} onClick={() => edit(item)} aria-label={english ? `Edit period ${periodLabel(item, true)}` : `编辑经期 ${periodLabel(item, false)}`}><span><strong>{periodLabel(item, english)}</strong><small>{days} {english ? (days === 1 ? "day" : "days") : "天"}</small></span><Icon name="edit" /></button>; })}</div></Disclosure>; }

function MedicationPresets({ presets, reminders, english, add, edit, remove }: { presets: MedicationPreset[]; reminders: ScheduledNotification[]; english: boolean; add: () => void; edit: (item: MedicationPreset) => void; remove: (id: number) => void }) {
  const preview=useFormPreview();
 return <Disclosure className="training-history medication-presets" title={english ? "Medication presets" : "药物配置"} trailing={presets.length}><button className="text-button medication-add" onClick={add}><Icon name="plus" />{english ? "Add medication" : "新增药物配置"}</button>{presets.length ? <div className="weight-record-list">{presets.map((item) => { const next = reminders.find((reminder) => reminder.sourceId === item.id); return <article key={item.id}><button onClick={() => edit(item)}><strong>{item.name}</strong><span>{item.defaultDoseText || `${item.minReminderIntervalMinutes} min`}</span><span>{next ? (english ? `Next reminder ${formatWhen(next.scheduledAt, true, true)}` : `下次提醒 ${formatWhen(next.scheduledAt)}`) : item.reminderEnabled && item.periodLinkEnabled ? (english ? "Enabled · waits for a dose" : "已开启 · 等待服药记录") : (english ? "Reminder off" : "提醒关闭")}</span><Icon name="edit" /></button><button className="text-button" disabled={preview} onClick={() => remove(item.id)}>{english ? "Archive" : "归档"}</button></article>; })}</div> : <p className="health-inline-empty">{english ? "Add a medication before logging a dose." : "先新增药物配置，再记录服用。"}</p>}</Disclosure>; }
function RecordList({ items }: { items: Array<{ id: number; time: string; title: string; detail: string; edit?: () => void; remove?: () => void; english: boolean }> }) {
  const preview=useFormPreview();
 return <div className="weight-record-list">{items.map((item) => <article key={item.id}><button onClick={item.edit} disabled={!item.edit} title={!item.edit ? (item.english ? "Edit this imported record in Apple Health" : "请在 Apple Health 中修改这条导入记录") : undefined}><time>{item.time}</time><strong>{item.title}</strong><span>{item.detail}</span>{item.edit && <Icon name="edit" />}</button>{item.remove && <button className="text-button" disabled={preview} onClick={item.remove} data-delete="inline">{item.english ? "Delete" : "删除"}</button>}</article>)}</div>; }

export function StartPeriodEditor({ initialDate, onClose, onSaved }: { initialDate: string; onClose: () => void; onSaved: Saved }) {
  const preview=useFormPreview();

  const {read}=useHealthData();

  const { english } = useLocale(); const [occurred, setOccurred] = useState(initialDate), [flow, setFlow] = useState<MenstrualFlowRecord["flow"]>("medium"), [notes, setNotes] = useState(""), [saving, setSaving] = useState(false), [error, setError] = useState("");
  async function submit(event: React.FormEvent) { event.preventDefault(); if(preview)return; setSaving(true); setError(""); let periodId: number | undefined; try { const when = compactDateTimePayload(occurred); const period = await jsonRequest<MenstrualPeriod>(read,"/api/health/periods", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ startedOn: occurred.slice(0, 10), endedOn: null, notes: "" }) }); periodId = period.id; const record = await jsonRequest<MenstrualFlowRecord>(read,"/api/health/menstrual-flow", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ periodId, occurredAt: when.value, occurredHasExplicitTime: when.hasExplicitTime, flow, isCycleStart: true, notes }) }); try { await syncMenstrualFlowToHealthKit(record); } catch { /* remains pending for Sync Now */ } await onSaved(); } catch (reason) { if (periodId) await read(`/api/health/periods/${periodId}`, { method: "DELETE" }).catch(() => undefined); setError(reason instanceof Error ? reason.message : String(reason)); } finally { setSaving(false); } }
  return <FormSheet title={english ? "Start period" : "开始经期"} onClose={onClose} formId="start-period-form" submitLabel={english ? "Start period" : "开始经期"} busy={saving} submitDisabled={preview}><form id="start-period-form" className="weight-settings-form" onSubmit={submit}>{preview&&<FormPreviewNotice/>}<DateTimeField label={english ? "Start date and optional time" : "开始日期（时间可选）"} value={{ date: occurred.slice(0, 10), time: occurred.length > 10 ? occurred.slice(11, 16) : "" }} onChange={(value) => setOccurred(value.date + (value.time ? `T${value.time}` : ""))} /><FlowField value={flow} onChange={setFlow} english={english} /><label className="field"><span>{english ? "Notes" : "备注"}</span><NoteTextarea value={notes} onChange={(event) => setNotes(event.target.value)} /></label>{error && <ErrorNotice>{error}</ErrorNotice>}</form></FormSheet>;
}

function PeriodEditor({ record, ending = false, onClose, onSaved }: { record: MenstrualPeriod; ending?: boolean; onClose: () => void; onSaved: Saved }) {
  const preview=useFormPreview();

  const {read}=useHealthData();

  const { english } = useLocale();
  const [startedOn, setStartedOn] = useState(record.startedOn), [endedOn, setEndedOn] = useState(record.endedOn ?? (ending ? currentLocalDate() : "")), [notes, setNotes] = useState(record.notes), [saving, setSaving] = useState(false), [error, setError] = useState("");
  async function submit(event: React.FormEvent) { event.preventDefault(); if(preview)return; setSaving(true); setError(""); try { await jsonRequest(read,`/api/health/periods/${record.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ startedOn, endedOn: endedOn || null, notes }) }); await onSaved(); } catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)); } finally { setSaving(false); } }
  return <FormSheet title={ending ? (english ? "End period" : "结束经期") : (english ? "Edit period" : "编辑经期")} onClose={onClose} formId="period-form" submitLabel={english ? "Save" : "保存"} busy={saving} submitDisabled={preview}><form id="period-form" className="weight-settings-form health-editor-form" onSubmit={submit}>{preview&&<FormPreviewNotice/>}<label className="field"><span>{english ? "Start date" : "开始日期"}</span><DateTimeInput required type="date" value={startedOn} onChange={(event) => setStartedOn(event.target.value)} /></label><label className="field"><span>{english ? "End date (last day of bleeding)" : "结束日期（最后有经量的一天）"}</span><DateTimeInput type="date" required={ending} min={startedOn} value={endedOn} onChange={(event) => setEndedOn(event.target.value)} /><small>{english ? "Leave blank if the period is still ongoing." : "仍在经期中可留空。"}</small></label><label className="field"><span>{english ? "Notes (optional)" : "备注（可选）"}</span><NoteTextarea value={notes} onChange={(event) => setNotes(event.target.value)} /></label>{error && <ErrorNotice>{error}</ErrorNotice>}</form></FormSheet>;
}

export function PeriodFlowEditor({ initialDate, periods, record, onClose, onSaved }: { initialDate: string; periods: MenstrualPeriod[]; record?: MenstrualFlowRecord; onClose: () => void; onSaved: Saved }) {
  const preview=useFormPreview();

  const {read}=useHealthData();

  const { english } = useLocale(), active = periodDayForDate(periods, initialDate, currentLocalDate())?.period ?? null;
  const [occurred, setOccurred] = useState(record ? compactDateTimeValue(record.occurredAt, record.occurredHasExplicitTime) : initialDate), [flow, setFlow] = useState<MenstrualFlowRecord["flow"]>(record?.flow ?? "medium"), [periodId, setPeriodId] = useState(record?.periodId ? String(record.periodId) : ""), [choosePeriod, setChoosePeriod] = useState(Boolean(record && record.periodId !== active?.id) || !active), [notes, setNotes] = useState(record?.notes ?? ""), [saving, setSaving] = useState(false), [error, setError] = useState("");
  async function submit(event: React.FormEvent) { event.preventDefault(); if(preview)return; setSaving(true); setError(""); try { const when = compactDateTimePayload(occurred); const body = { periodId: choosePeriod ? (periodId ? Number(periodId) : null) : record ? record.periodId : periodDayForDate(periods, occurred.slice(0, 10), currentLocalDate())?.period.id ?? null, occurredAt: when.value, occurredHasExplicitTime: when.hasExplicitTime, flow, isCycleStart: record?.isCycleStart ?? false, notes }; const saved = await jsonRequest<MenstrualFlowRecord>(read,record ? `/api/health/menstrual-flow/${record.id}` : "/api/health/menstrual-flow", { method: record ? "PATCH" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }); try { await syncMenstrualFlowToHealthKit(saved); } catch { /* remains pending for Sync Now */ } await onSaved(); } catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)); } finally { setSaving(false); } }
  return <FormSheet title={record ? (english ? "Edit menstrual flow" : "编辑经量记录") : (english ? "Log menstrual flow" : "记录经量")} onClose={onClose} formId="menstrual-flow-form" submitLabel={english ? "Save" : "保存"} busy={saving} submitDisabled={preview}><form id="menstrual-flow-form" className="weight-settings-form" onSubmit={submit}>{preview&&<FormPreviewNotice/>}<DateTimeField label={english ? "Date and optional time" : "日期（时间可选）"} value={{ date: occurred.slice(0, 10), time: occurred.length > 10 ? occurred.slice(11, 16) : "" }} onChange={(value) => setOccurred(value.date + (value.time ? `T${value.time}` : ""))} /><FlowField value={flow} onChange={setFlow} english={english} />{!record?.isCycleStart && <label className="weight-reminder-toggle"><span><strong>{english ? "Backfill or choose another period" : "补录或选择其他经期"}</strong><small>{active ? (english ? "Normally linked to the active period automatically." : "日常记录会自动关联当前经期。") : (english ? "Choose only when this belongs to an earlier period." : "仅在补录历史时选择。")}</small></span><input role="switch" className="toggle-switch" type="checkbox" checked={choosePeriod} onChange={(event) => setChoosePeriod(event.target.checked)} /></label>}{choosePeriod && !record?.isCycleStart && <PeriodField periods={periods} value={periodId} onChange={setPeriodId} english={english} />}<label className="field"><span>{english ? "Notes" : "备注"}</span><NoteTextarea value={notes} onChange={(event) => setNotes(event.target.value)} /></label>{error && <ErrorNotice>{error}</ErrorNotice>}</form></FormSheet>;
}

function FlowField({ value, onChange, english }: { value: MenstrualFlowRecord["flow"]; onChange: (value: MenstrualFlowRecord["flow"]) => void; english: boolean }) { return <label className="field"><span>{english ? "Menstrual flow" : "经量"}</span><ChoiceSelect value={value} onChange={(event) => onChange(event.target.value as MenstrualFlowRecord["flow"])}>{Object.keys(flowLabels).map((key) => <option value={key} key={key}>{flowLabel(key as MenstrualFlowRecord["flow"], english)}</option>)}</ChoiceSelect></label>; }
function PeriodField({ periods, value, onChange, english }: { periods: MenstrualPeriod[]; value: string; onChange: (value: string) => void; english: boolean }) { return periods.length > 10 ? <div className="field"><span>{english ? "Related period (optional)" : "关联经期（可选）"}</span><SearchableSelect label={english ? "Related period" : "关联经期"} value={value} onValueChange={onChange} options={[{value:"",label:english ? "Not linked" : "未关联"},...periods.map(item=>({value:String(item.id),label:periodLabel(item,english)}))]} /></div> : <label className="field"><span>{english ? "Related period (optional)" : "关联经期（可选）"}</span><ChoiceSelect value={value} onChange={(event) => onChange(event.target.value)}><option value="">—</option>{periods.map((item) => <option key={item.id} value={item.id}>{periodLabel(item, english)}</option>)}</ChoiceSelect></label>; }

export function MedicationDoseEditor({ initialDate, periods, presets, record, onClose, onSaved }: { initialDate: string; periods: MenstrualPeriod[]; presets: MedicationPreset[]; record?: MedicationDoseEvent; onClose: () => void; onSaved: Saved }) {
  const preview = useFormPreview();
  const { read } = useHealthData();
  const { english } = useLocale();
  const today = currentLocalDate();
  const initial = record ? compactDateTimeValue(record.takenAt, true) : initialDate;
  const [when, setWhen] = useState({ date: initial.slice(0, 10), time: initial.slice(11, 16) });
  const [presetId, setPresetId] = useState(String(record?.medicationPresetId ?? (presets.length === 1 ? presets[0].id : "")));
  const [doseText, setDoseText] = useState(record?.doseText ?? "");
  const [periodId, setPeriodId] = useState(record?.periodId ? String(record.periodId) : "");
  const initialPeriodId = periodDayForDate(periods, initial.slice(0, 10), today)?.period.id ?? null;
  const [choosePeriod, setChoosePeriod] = useState(Boolean(record && record.periodId !== initialPeriodId));
  const [notes, setNotes] = useState(record?.notes ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const medicationLabel = english ? "Medication" : "药物";
  const doseLabel = english ? "Amount taken (optional)" : "本次用量（可选）";
  const medicationOptions = presets.map(item => ({ value: String(item.id), label: item.name }));
  if (record && !medicationOptions.some(option => option.value === String(record.medicationPresetId))) {
    medicationOptions.unshift({ value: String(record.medicationPresetId), label: record.medicationNameSnapshot });
  }
  const defaultDose = presets.find(item => String(item.id) === presetId)?.defaultDoseText?.trim();

  function changeMedication(value: string) {
    if (value === presetId) return;
    setPresetId(value);
    setDoseText("");
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (preview) return;
    setSaving(true);
    setError("");
    try {
      if (!when.date || !when.time) throw new Error(english ? "Taken date and time are required" : "服药日期和时间均为必填");
      if (!presetId) throw new Error(english ? "Choose a medication" : "请选择药物");
      const taken = compactDateTimePayload(`${when.date}T${when.time}`);
      const relatedPeriodId = choosePeriod
        ? (periodId ? Number(periodId) : null)
        : record ? record.periodId : periodDayForDate(periods, when.date, currentLocalDate())?.period.id ?? null;
      await jsonRequest(read, record ? `/api/health/medication-doses/${record.id}` : "/api/health/medication-doses", {
        method: record ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ medicationPresetId: Number(presetId), periodId: relatedPeriodId, takenAt: taken.value, doseText, notes }),
      });
      await onSaved();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setSaving(false);
    }
  }

  return <FormSheet
    title={record ? (english ? "Edit dose" : "编辑服药记录") : (english ? "Log dose" : "记录服药")}
    onClose={onClose}
    formId="medication-dose-form"
    submitLabel={english ? "Save" : "保存"}
    busy={saving}
    submitDisabled={preview || medicationOptions.length === 0}
  >
    <form id="medication-dose-form" className="medication-dose-form field-focus-surface" onSubmit={submit}>
      {preview && <FormPreviewNotice />}
      <div className="date-time-field date-time-inline">
        <label className="field">
          <span>{english ? "Taken date" : "服药日期"}</span>
          <DateTimeInput required type="date" value={when.date} onChange={event => setWhen({ ...when, date: event.target.value })} />
        </label>
        <div className="field medication-dose-time">
          <label htmlFor="medication-dose-time">{english ? "Taken time" : "服药时间"}</label>
          <DateTimeInput id="medication-dose-time" required type="time" value={when.time} onChange={event => setWhen({ ...when, time: event.target.value })} />
          {!record && when.date === today && <button type="button" data-form-change className="text-button" onClick={() => setWhen({ ...when, time: new Date().toTimeString().slice(0, 5) })}>
            {english ? "Now" : "现在"}
          </button>}
        </div>
      </div>
      <div className="field">
        <span>{medicationLabel}</span>
        {medicationOptions.length === 0
          ? <div className="muted">{english ? "Add a medication in Period & Medication to log a dose." : "请先在「经期与用药」添加药物配置。"}</div>
          : medicationOptions.length > 10
            ? <SearchableSelect label={medicationLabel} required value={presetId} onValueChange={changeMedication} options={medicationOptions} />
            : <ChoiceSelect aria-label={medicationLabel} required value={presetId} onChange={event => changeMedication(event.target.value)}>
              {medicationOptions.length > 1 && <option value="">{english ? "Choose medication" : "选择药物"}</option>}
              {medicationOptions.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
            </ChoiceSelect>}
      </div>
      <div className="field">
        <label htmlFor="medication-dose-amount">{doseLabel}</label>
        <input id="medication-dose-amount" maxLength={200} value={doseText} onChange={event => setDoseText(event.target.value)} placeholder={english ? "e.g. 2 tablets" : "例如：2 片"} />
        {defaultDose && defaultDose !== doseText && <button type="button" data-form-change className="text-button medication-dose-default" onClick={() => setDoseText(defaultDose)}>
          {english ? "Use preset amount:" : "填入预设用量："} {defaultDose}
        </button>}
      </div>
      <Disclosure title={english ? "Notes & period link" : "备注与经期关联"} defaultOpen={Boolean(record?.notes) || choosePeriod}>
        <label className="field">
          <span>{english ? "Notes" : "备注"}</span>
          <NoteTextarea value={notes} onChange={event => setNotes(event.target.value)} />
        </label>
        <label className="weight-reminder-toggle">
          <span>
            <strong>{english ? "Choose period manually" : "手动选择经期"}</strong>
            <small>{record
              ? (english ? "Keep the existing link unless you change it." : "默认保留原有的经期关联。")
              : (english ? "Automatically links to the period covering the date." : "默认关联服药日期所在的经期。")}</small>
          </span>
          <input role="switch" className="toggle-switch" type="checkbox" checked={choosePeriod} onChange={event => setChoosePeriod(event.target.checked)} />
        </label>
        {choosePeriod && <PeriodField periods={periods} value={periodId} onChange={setPeriodId} english={english} />}
      </Disclosure>
      {error && <ErrorNotice>{error}</ErrorNotice>}
    </form>
  </FormSheet>;
}
export function MedicationPresetEditor({ record, onClose, onSaved }: { record?: MedicationPreset; onClose: () => void; onSaved: (item: MedicationPreset) => void | Promise<void> }) {
  const preview=useFormPreview();

  const {read}=useHealthData();

  const { english } = useLocale(); const [name, setName] = useState(record?.name ?? ""), [dose, setDose] = useState(record?.defaultDoseText ?? ""), [interval, setInterval] = useState(String(record?.minReminderIntervalMinutes ?? 360)), [reminder, setReminder] = useState(record?.reminderEnabled ?? false), [linked, setLinked] = useState(record?.periodLinkEnabled ?? false), [notes, setNotes] = useState(record?.notes ?? ""), [saving, setSaving] = useState(false), [error, setError] = useState("");
  async function submit(event: React.FormEvent) { event.preventDefault(); if(preview)return; setSaving(true); setError(""); try { const item = await jsonRequest<MedicationPreset>(read,record ? `/api/health/medications/${record.id}` : "/api/health/medications", { method: record ? "PATCH" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name, defaultDoseText: dose, minReminderIntervalMinutes: Number(interval), reminderEnabled: reminder, periodLinkEnabled: linked, notes }) }); await onSaved(item); } catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)); } finally { setSaving(false); } }
  return <FormSheet title={record ? (english ? "Edit medication preset" : "编辑药物配置") : (english ? "Add medication preset" : "新增药物配置")} onClose={onClose} formId="medication-preset-form" submitLabel={english ? "Save" : "保存"} busy={saving} submitDisabled={preview}><form id="medication-preset-form" className="weight-settings-form" onSubmit={submit}>{preview&&<FormPreviewNotice/>}<label className="field"><span>{english ? "Medication name" : "药物名称"}</span><input required maxLength={200} value={name} onChange={(event) => setName(event.target.value)} /></label><label className="field"><span>{english ? "Long-term usage note (optional)" : "长期用量说明（可选）"}</span><input maxLength={200} value={dose} onChange={(event) => setDose(event.target.value)} placeholder={english ? "Use the medicine instructions" : "例如：按药品说明记录"} /></label><label className="field"><span>{english ? "Minimum reminder interval (minutes)" : "最小提醒间隔（分钟）"}</span><input required type="number" min={1} max={43200} step={1} value={interval} onChange={(event) => setInterval(event.target.value)} /></label><label className="weight-reminder-toggle"><span><strong>{english ? "Enable reminders" : "开启提醒"}</strong><small>{english ? "After a linked dose, calculate the next optional reminder from this interval." : "记录关联经期的实际服用后，按此间隔计算下一次可选提示。"}</small></span><input role="switch" className="toggle-switch" type="checkbox" checked={reminder} onChange={(event) => setReminder(event.target.checked)} /></label><label className="weight-reminder-toggle"><span><strong>{english ? "Link during the first three period days" : "经期前三天联动"}</strong><small>{english ? "No dose or interval is inferred from the medication name." : "不会根据药名推断剂量或间隔。"}</small></span><input role="switch" className="toggle-switch" type="checkbox" checked={linked} onChange={(event) => setLinked(event.target.checked)} /></label><label className="field"><span>{english ? "Notes" : "备注"}</span><NoteTextarea value={notes} onChange={(event) => setNotes(event.target.value)} /></label>{error && <ErrorNotice>{error}</ErrorNotice>}</form></FormSheet>;
}
