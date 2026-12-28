"use client";
import {DateTimeInput} from "@/components/date-time-input";
import { confirmDestructive } from "@/components/destructive-confirmation";
import {PageTitle,PageNavigationActions} from "@/components/page-navigation-heading";
import {NoteTextarea} from "@/components/note-textarea";
import {Disclosure} from "@/components/disclosure";
import {useBusinessRequest} from "@/components/business-request-context";
import {useFormPreview,FormPreviewNotice} from "@/components/form-preview";
import {useCatsData} from "@/components/cats-data-context";
import { ErrorNotice } from "@/components/error-notice";
import { PageLoading } from "@/components/page-loading";
import { useRememberedState } from "@/components/use-remembered-state";
import { useServerDataState, useDataRefresh } from "@/components/use-data-refresh";
import { useUiCopyScope } from "@/components/ui-copy-scope";
import { PageLogAction } from "@/components/bottom-log-core";
import { ChoiceSelect } from "@/components/choice-select";
import { SearchableSelect } from "@/components/searchable-select";
import { ToastNotice, showActionToast } from "@/components/action-toast";

import type { FormEvent } from "react";
import { useRef, useState } from "react";
import { useSectionSwipe } from "@/components/use-section-swipe";
import { Icon } from "@/components/icons";
import { ImageUploadField } from "@/components/image-upload-field";
import { useLocale } from "@/components/locale-controller";
import { MAX_AVATAR_BYTES } from "@/lib/avatar";
import { responseError } from "@/lib/response-error";
import { FormSheet } from "@/components/form-sheet";
import type { CatMeasurement, CatMedication, CatRecordKind, CatRoutine, CatTimelineEntry, Pet, Reminder } from "@/lib/types";
import { latestCatRecords, isCatHealthRecord } from "@/lib/cat-presentation";
import { CatLogPicker, catRecordTitles } from "../cat-log-picker";
import { CatHealthOverview } from "./cat-health-overview";
import { CatRecordEditor } from "../cat-record-editor";
import { CatAvatar, routineCadence, routineDueLabel, routineDueState, routineLastDoneLabel } from "../cats-view";
import { ReminderEditor } from "../reminder-editor";
import { RoutineEditor } from "../routine-editor";
import { reconcileNativeNotifications } from "@/lib/native-bridge";
import { invalidateCachedJson } from "@/lib/client-json-cache";

type Detail = { pet: Pet; timeline: CatTimelineEntry[]; reminders: Reminder[]; routines: CatRoutine[]; medications: CatMedication[]; measurements: CatMeasurement[] };
type Tab = "timeline" | "health" | "routine" | "profile";
const sections = ["timeline", "health", "routine", "profile"] as const;


function timelineType(item: CatTimelineEntry) { return item.eventType.replaceAll("_", " ").replace(/\b\w/g, value => value.toUpperCase()); }

export function PetDetailView({ initial }: { initial: Detail }) {
  const businessFetch=useBusinessRequest(); const previewOnly=useFormPreview(); const {read}=useCatsData();
  useDataRefresh("/cats", () => load());
  const copyScope = useUiCopyScope<HTMLDivElement>();
  const [detail, setDetail] = useServerDataState(initial); const [tab, setTab] = useRememberedState<Tab>("PetDetailView:tab", "timeline"); const [editor, setEditor] = useState<"log" | "record" | "care" | "reminder" | "routine" | null>(null); const [editing, setEditing] = useState<{ kind: CatRecordKind; id: number; record: Record<string, unknown> }>(); const [editingRoutine, setEditingRoutine] = useState<CatRoutine>(); const [editingReminder, setEditingReminder] = useState<Reminder>(); const [expanded, setExpanded] = useState<string | null>(null); const [recordDetails, setRecordDetails] = useState<Record<string, Record<string, unknown>>>({}); const [error, setError] = useState(""); const [message, setMessage] = useState(""); const [sheetBusy, setSheetBusy] = useState(false);
  const [recordKind, setRecordKind] = useState<CatRecordKind>("event");
  const [filter, setFilter] = useState<"all" | "health" | CatRecordKind>("all");
  const [careBusy, setCareBusy] = useState(false);
  const swipeNav = useRef<HTMLElement>(null);
  useSectionSwipe({ active: tab, sections, rootRef: copyScope, feedbackRef: swipeNav, onChange: setTab, enabled: editor === null && !careBusy, ignoreSelector: ".cat-health-chart, .cat-record-details, form", interactiveSurfaceSelector: ".cat-timeline .eo-disclosure-trigger" });
  function newRecord(kind: CatRecordKind) { setEditing(undefined); setRecordKind(kind); setEditor("record"); }
  async function careAction(action: () => Promise<void>) { if(previewOnly)return; if (careBusy) return; setCareBusy(true); setError(""); try { await action(); } catch { setError("Could not update care. Please retry."); } finally { setCareBusy(false); } }
  async function load() { const response = await read(`/api/cats/pets/${detail.pet.id}`); if (response.ok) setDetail(await response.json()); }
  async function edit(item: CatTimelineEntry) { const response = await read(`/api/cats/records/${item.kind}/${item.id}`); if (!response.ok) return; setEditing({ kind: item.kind, id: item.id, record: await response.json() }); setEditor("record"); }
  async function toggle(item: CatTimelineEntry) { const key = `${item.kind}-${item.id}`; if (expanded === key) { setExpanded(null); return; } setExpanded(key); if (recordDetails[key]) return; const response = await read(`/api/cats/records/${item.kind}/${item.id}`); if (response.ok) { const record = await response.json(); setRecordDetails(current => ({ ...current, [key]: record })); } else { setExpanded(null); setError("Could not load this data"); } }
  async function remove(item: CatTimelineEntry) { if(previewOnly)return; if (!(await confirmDestructive(`Delete “${item.title}”?`))) return; const response = await businessFetch(`/api/cats/records/${item.kind}/${item.id}`, { method: "DELETE" }); if (response.ok) { await load(); showActionToast("Record deleted", "deleted"); } else setError((await response.json()).error); }
  async function routineAction(routine: CatRoutine, action: "complete" | "undo" | "delete") { if(previewOnly)return; if (action === "delete" && !(await confirmDestructive(`Delete routine “${routine.title}”? Records will remain.`))) return; const response = await businessFetch(`/api/cats/routines/${routine.id}${action === "complete" ? "/complete" : ""}`, { method: action === "delete" ? "DELETE" : action === "undo" ? "PATCH" : "POST", ...(action !== "delete" ? {headers:{"Content-Type":"application/json"},body:JSON.stringify(action==="undo"?{undoEventId:routine.undoableEventId}:{expectedNextDueAt:routine.nextDueAt,expectedLastCompletedAt:routine.lastCompletedAt})} : {}) }); if (response.ok) { setMessage(action === "complete" ? "Routine completed" : action==="undo"?"Completion undone":"Routine deleted"); await load(); try { await reconcileNativeNotifications(); } catch { /* Web fallback remains active. */ } } else setError((await response.json()).error); }
  async function reminderAction(reminder:Reminder,action:"complete"|"cancel"){ if(previewOnly)return;if(action==="cancel"&&!(await confirmDestructive(`Cancel “${reminder.title}”?`, "cancelTask")))return;const response=await businessFetch(`/api/reminders/${reminder.id}${action==="complete"?"/complete":""}`,{method:action==="complete"?"POST":"DELETE"});if(response.ok){setMessage(action==="complete"?"One-time task completed":"One-time task cancelled");await load();try{await reconcileNativeNotifications();}catch{/* Web fallback remains active. */}}else setError((await response.json()).error);}
  const records = latestCatRecords(detail.timeline);
  const visible = records.filter(item => filter === "all" || (filter === "health" ? isCatHealthRecord(item) : item.kind === filter));
  return <div ref={copyScope} className="page pet-detail-page"><header className="pet-profile-head"><CatAvatar pet={detail.pet} size={66}/><div><span className="eyebrow">CAT</span><PageTitle>{detail.pet.name}</PageTitle>{!detail.pet.isActive && <small>Archived</small>}</div><PageNavigationActions><div className="page-actions">{detail.pet.isActive && <PageLogAction label="Log cat care" onClick={() => setEditor("log")}><Icon name="plus"/>Log</PageLogAction>}</div></PageNavigationActions></header><nav ref={swipeNav} className="cat-tabs" aria-label="Cat sections">{sections.map(value => <button key={value} aria-current={tab === value ? "page" : undefined} className={tab === value ? "active" : ""} onClick={() => setTab(value)}>{value === "routine" ? "Care" : value === "health" ? "Health overview" : value[0].toUpperCase() + value.slice(1)}</button>)}</nav>
    {message && <ToastNotice message={message} onShown={() => setMessage("")} />}
    {editor === "log" && <FormSheet title="Log cat care" onClose={() => setEditor(null)}><CatLogPicker onRecord={newRecord} onPlan={() => setEditor("care")}/></FormSheet>}
    {editor === "record" && <FormSheet title={editing ? "Edit record" : catRecordTitles[recordKind]} onClose={() => { setEditor(null); setEditing(undefined); }} submitLabel={editing ? "Save changes" : "Save record"} busy={sheetBusy} submitDisabled={previewOnly}><CatRecordEditor key={editing ? `${editing.kind}-${editing.id}` : recordKind} initialKind={recordKind} pets={[detail.pet]} initialPetId={detail.pet.id} editing={editing} onSavingChange={setSheetBusy} onCancel={() => { setEditor(null); setEditing(undefined); }} onSaved={async saved => { if (editing) { const key = `${editing.kind}-${editing.id}`; setRecordDetails(current => ({ ...current, [key]: saved })); } await load(); setEditor(null); setEditing(undefined); setMessage(editing ? "Record updated" : "Record saved"); }}/></FormSheet>}
    {editor === "routine" && <FormSheet title={editingRoutine ? "Edit routine" : "Add routine"} onClose={() => { setEditor(null); setEditingRoutine(undefined); }} submitLabel="Save routine" busy={sheetBusy} submitDisabled={previewOnly}><RoutineEditor pets={[detail.pet]} initialPetId={detail.pet.id} initialScope="cat" editing={editingRoutine} onSavingChange={setSheetBusy} onCancel={() => { setEditor(null); setEditingRoutine(undefined); }} onSaved={value => { setEditor(null); setEditingRoutine(undefined); setMessage(value); void load(); }}/></FormSheet>}
    {editor === "care" && <FormSheet title="Plan care" onClose={() => setEditor(null)}><section className="editor-card care-choice"><div className="editor-title"><div><h2>Plan care</h2></div><button type="button" className="text-button" onClick={() => setEditor(null)}>Cancel</button></div><div className="care-choice-grid"><button type="button" onClick={() => { setEditingReminder(undefined); setEditor("reminder"); }}><strong>One-time</strong><span>Do once on a specific date</span></button><button type="button" onClick={() => { setEditingRoutine(undefined); setEditor("routine"); }}><strong>Routine</strong><span>Repeat on a schedule</span></button></div></section></FormSheet>}
    {editor === "reminder" && <FormSheet title={editingReminder ? "Edit one-time task" : "Do once"} onClose={() => { setEditor(null); setEditingReminder(undefined); }} submitLabel={editingReminder ? "Save changes" : "Save one-time task"} busy={sheetBusy} submitDisabled={previewOnly}><ReminderEditor pets={[detail.pet]} initialPetId={detail.pet.id} editing={editingReminder} onSavingChange={setSheetBusy} onCancel={() => { setEditor(null); setEditingReminder(undefined); }} onSaved={() => { setEditor(null); setEditingReminder(undefined); setMessage(editingReminder ? "One-time task updated" : "One-time task created"); void load(); }}/></FormSheet>}
    {tab === "health" && <CatHealthOverview petId={detail.pet.id} measurements={detail.measurements} medications={detail.medications} timeline={records} canRecord={detail.pet.isActive} onRecord={newRecord} onOpen={item => { setTab("timeline"); setFilter("all"); void toggle(item); setExpanded(`${item.kind}-${item.id}`); }} onHistory={() => { setFilter("health"); setTab("timeline"); }}/>}
    {tab === "timeline" && <div className="cat-timeline-toolbar"><div className="field"><span>Show records</span><SearchableSelect label="Show records" presentation="dropdown" searchable={false} value={filter} onValueChange={value => setFilter(value as typeof filter)} options={[{value:"all",label:"All records"},{value:"health",label:"Health history"},{value:"event",label:"Care records"},{value:"symptom",label:"Symptoms"},{value:"vet_visit",label:"Vet visits"},{value:"medication",label:"Medication"},{value:"measurement",label:"Measurements"}]}/></div></div>}
    {tab === "timeline" && (
      <Timeline items={visible} expanded={expanded} recordDetails={recordDetails} onToggle={toggle} onEdit={edit} onRemove={remove}/>
    )}
    {tab === "routine" && (
      <><div className="section-heading"><h2>Care plans</h2></div><fieldset className="cat-care-fieldset" disabled={careBusy}><OneTimeTasks items={detail.reminders.filter(item=>item.scheduleType==="one_time"&&item.sourceType!=="cat_routine"&&item.isActive&&item.nextDueAt)} onEdit={item=>{setEditingReminder(item);setEditor("reminder");}} onComplete={item=>void careAction(() => reminderAction(item,"complete"))} onCancel={item=>void careAction(() => reminderAction(item,"cancel"))}/><RoutineTab routines={detail.routines} records={records.filter(item => item.kind === "event" && item.metadata.sourceType === "cat_routine")} onComplete={routine => void careAction(() => routineAction(routine, "complete"))} onUndo={routine=>void careAction(()=>routineAction(routine,"undo"))} onEdit={routine => { setEditingRoutine(routine); setEditor("routine"); }} onDelete={routine => void careAction(() => routineAction(routine, "delete"))}/></fieldset></>
    )}
    {tab === "profile" && <ProfileSection detail={detail} onChanged={pet => setDetail({ ...detail, pet })}/>} {error && <ErrorNotice>{error}</ErrorNotice>}
  </div>;
}

function OneTimeTasks({items,onEdit,onComplete,onCancel}:{items:Reminder[];onEdit:(item:Reminder)=>void;onComplete:(item:Reminder)=>void;onCancel:(item:Reminder)=>void}){ const previewOnly=useFormPreview();if(!items.length)return null;return <section className="pet-one-time"><div className="section-heading compact"><span className="eyebrow">ONE-TIME</span></div><div className="cats-one-time-list">{items.map(item=><article key={item.id}><div><strong>{item.title}</strong><small>{new Date(item.nextDueAt!).toLocaleDateString("en-US",{month:"short",day:"numeric",year:"numeric"})}{item.dueHasExplicitTime?` · ${new Date(item.nextDueAt!).toLocaleTimeString("en-US",{hour:"2-digit",minute:"2-digit"})}`:" · Date only"}</small></div><div className="routine-card-actions"><button className="text-button" onClick={()=>onEdit(item)}>Edit</button><button disabled={previewOnly} className="text-button danger" onClick={()=>onCancel(item)}>Cancel</button><button disabled={previewOnly} className="button primary compact" onClick={()=>onComplete(item)}>Done</button></div></article>)}</div></section>}

function Timeline({ items, expanded, recordDetails, onToggle, onEdit, onRemove }: { items: CatTimelineEntry[]; expanded: string | null; recordDetails: Record<string, Record<string, unknown>>; onToggle: (item: CatTimelineEntry) => void; onEdit: (item: CatTimelineEntry) => void; onRemove: (item: CatTimelineEntry) => void }) {
  const previewOnly=useFormPreview();
  return <section className="cat-timeline">{items.length ? items.map(item => {
    const key = `${item.kind}-${item.id}`, type = timelineType(item);
    const showType = type.localeCompare(item.title.trim(), undefined, { sensitivity: "accent" }) !== 0;
    return <Disclosure key={key} className="cat-timeline-entry" open={expanded === key} onOpenChange={()=>void onToggle(item)} title={item.title} description={<><time>{new Date(item.occurredAt).toLocaleDateString("en-US", { month: "short", day: "numeric" })}{item.occurredHasExplicitTime && ` ${new Date(item.occurredAt).toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit" })}`}</time>{showType && ` · ${type}`}{item.summary && ` · ${item.summary}`}</>}>
      <RecordDetails record={recordDetails[key]}/><div className="cat-record-actions"><button onClick={() => void onEdit(item)}><Icon name="edit"/>Edit</button><button disabled={previewOnly} className="danger" onClick={() => void onRemove(item)} data-delete="inline"><Icon name="trash"/>Delete</button></div>
    </Disclosure>;
  }) : <div className="cats-inline-empty">No records</div>}</section>;
}

function RoutineTab({ routines, records, onComplete, onUndo, onEdit, onDelete }: { routines: CatRoutine[]; records: CatTimelineEntry[]; onComplete: (routine: CatRoutine) => void; onUndo: (routine: CatRoutine) => void; onEdit: (routine: CatRoutine) => void; onDelete: (routine: CatRoutine) => void }) { const previewOnly=useFormPreview();
  return <div className="routine-tab"><section className="pet-routine-list">{routines.length ? routines.map(routine => {
    const state = routineDueState(routine.nextDueAt);
    const lastDone = routine.lastCompletedOn ?? routine.lastCompletedAt ?? records.find(item => String(item.metadata.sourceId) === String(routine.id))?.occurredAt;
    return <article key={routine.id} className={`routine-status-card ${state} ${!routine.enabled ? "disabled" : ""}`}>
      <div className="routine-card-copy"><div className="routine-card-heading"><strong>{routine.title}</strong><span className={`routine-due ${state}`}>{routineDueLabel(routine.nextDueAt)}</span></div><small className="routine-meta">{routineCadence(routine)} · {routineLastDoneLabel(lastDone)}</small></div>
      <div className="routine-card-actions"><button className="text-button" onClick={() => onEdit(routine)}>Edit</button><button disabled={previewOnly} className="danger-icon" title="Delete routine" onClick={() => onDelete(routine)} data-delete="icon"><Icon name="trash"/></button>{routine.undoableEventId&&<button disabled={previewOnly} className="text-button" onClick={()=>onUndo(routine)}>Undo completion</button>}{routine.enabled && <button disabled={previewOnly} className="button primary compact" onClick={() => onComplete(routine)}>Done</button>}</div>
    </article>;
  }) : <div className="cats-inline-empty">No routines yet</div>}</section><section className="routine-records"><div className="section-heading compact"><span className="eyebrow">RECENT RECORDS</span></div>{records.length ? records.slice(0, 10).map(item => <article key={item.id}><div><strong>{item.title}</strong><small>{item.occurredHasExplicitTime?new Date(item.occurredAt).toLocaleString():new Date(item.occurredAt).toLocaleDateString()}</small></div></article>) : <p className="empty-copy">Completed routines will appear here.</p>}</section></div>;
}

function RecordDetails({ record }: { record?: Record<string, unknown> }) {
  if (!record) return <PageLoading title="记录详情" englishTitle="record details" inline />;
  const fields: Array<[string,string]> = [["title","Title"],["eventType","Care type"],["occurredAt","Date"],["name","Medication"],["dose","Dose"],["unit","Unit"],["frequencyText","Frequency"],["startedAt","Started at"],["endedAt","Ended at"],["active","Currently active"],["measurementType","Measurement"],["value","Value"],["severity","Severity"],["bodyArea","Body area"],["description","Description"],["reason","Reason"],["clinic","Clinic"],["doctor","Doctor"],["symptoms","Symptoms"],["diagnosis","Diagnosis"],["examinations","Examinations / tests"],["treatment","Treatment"],["prescriptions","Prescriptions"],["cost","Cost"],["followUpAt","Follow-up notification"],["note","Note"],["notes","Notes"]];
  const details = record;
  function display(key: string, value: unknown) {
    if (["occurredAt","startedAt","endedAt","followUpAt"].includes(key)) {
      const flag = key.replace(/At$/, "HasExplicitTime");
      return details[flag] === false ? new Date(String(value)).toLocaleDateString() : new Date(String(value)).toLocaleString();
    }
    return typeof value === "boolean" ? (value ? "Yes" : "No") : String(value).replaceAll("_", " ");
  }
  return <dl className="cat-record-details">{fields.filter(([key]) => record[key] !== null && record[key] !== "" && record[key] !== undefined).map(([key,label]) => <div key={key}><dt>{label}</dt><dd>{display(key,record[key])}</dd></div>)}</dl>;
}

function age(birthday: string | null) { if (!birthday) return "Not set"; const born = new Date(`${birthday}T00:00:00`); const now = new Date(); let years = now.getFullYear() - born.getFullYear(); if (now < new Date(now.getFullYear(), born.getMonth(), born.getDate())) years--; return `${years} year${years === 1 ? "" : "s"}`; }
function ProfileSection({ detail, onChanged }: { detail: Detail; onChanged: (pet: Pet) => void }) {
  const businessFetch=useBusinessRequest();
  const previewOnly=useFormPreview();
  const {english}=useLocale();
  const [editing,setEditing]=useState(false);
  const [working,setWorking]=useState(false);
  const [photoError,setPhotoError]=useState("");
  const pet=detail.pet;

  async function changePhoto(file?: File){
    if(previewOnly||working)return;
    const failure=file?(english?"Could not upload the photo.":"照片上传失败。"):(english?"Could not remove the photo.":"无法移除照片。");
    setWorking(true);
    setPhotoError("");
    try{
      const body=new FormData();
      if(file)body.set("file",file);
      const response=await businessFetch("/api/cats/pets/"+pet.id+"/avatar",file?{method:"POST",body}:{method:"DELETE"});
      if(!response.ok)throw new Error(await responseError(response,failure));
      invalidateCachedJson("/api/cats/pets");
      onChanged(await response.json());
      showActionToast(file?(english?"Photo updated":"照片已更新"):(english?"Photo removed":"照片已移除"),file?"success":"deleted");
    }catch(reason){setPhotoError(reason instanceof Error?reason.message:failure);}
    finally{setWorking(false);}
  }

  if(editing)return <ProfileEditor detail={detail} onChanged={updated=>{onChanged(updated);setEditing(false);}} onCancel={()=>setEditing(false)}/>;
  return <section className="pet-profile-view">
    <div className="pet-profile-identity"><div><h2>{pet.name}</h2><p>{pet.sex ? pet.sex[0].toUpperCase()+pet.sex.slice(1) : "Sex not set"}</p></div></div>
    <ImageUploadField title={english?"Cat photo":"猫咪照片"} shape="round" icon="cats" thumbnail={<CatAvatar pet={pet} size={54}/>}
      hasImage={Boolean(pet.avatarUrl)} maxBytes={MAX_AVATAR_BYTES} disabled={previewOnly} busy={working} error={photoError}
      onSelect={file=>void changePhoto(file)} onRemove={pet.avatarUrl?()=>void changePhoto():undefined}/>
    <dl><div><dt>Birthday</dt><dd>{pet.birthday ? new Date(`${pet.birthday}T00:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : "Not set"}</dd></div><div><dt>Adoption date</dt><dd>{pet.adoptionDate ? new Date(`${pet.adoptionDate}T00:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : "Not set"}</dd></div><div><dt>Age</dt><dd>{age(pet.birthday)}</dd></div></dl><div className="profile-notes"><span className="eyebrow">NOTES</span><p>{pet.notes || "No notes yet."}</p></div><button className="button primary" onClick={() => setEditing(true)}>Edit profile</button>{pet.isActive && <div className="danger-zone"><span className="eyebrow">DANGER ZONE</span><p>Archive this cat while keeping all historical records.</p><ArchiveButton detail={detail} onChanged={onChanged}/></div>}</section>;
}

function ArchiveButton({ detail, onChanged }: { detail: Detail; onChanged: (pet: Pet) => void }) {
  const businessFetch=useBusinessRequest(); const previewOnly=useFormPreview(); async function archive() { if(previewOnly)return; if (!(await confirmDestructive(`Archive ${detail.pet.name}? Historical records will remain.`, "archive"))) return; const response = await businessFetch(`/api/cats/pets/${detail.pet.id}`, { method: "DELETE" }); if (response.ok) { invalidateCachedJson("/api/cats/pets"); onChanged({ ...detail.pet, isActive: false }); showActionToast("Cat archived", "deleted"); } } return <button disabled={previewOnly} type="button" className="text-button danger" onClick={() => void archive()}>Archive cat</button>; }
function ProfileEditor({ detail, onChanged, onCancel }: { detail: Detail; onChanged: (pet: Pet) => void; onCancel: () => void }) {
  const businessFetch=useBusinessRequest(); const previewOnly=useFormPreview(); const [draft, setDraft] = useState(detail.pet); const [error, setError] = useState(""); async function submit(event: FormEvent) { event.preventDefault(); if(previewOnly)return; const response = await businessFetch(`/api/cats/pets/${detail.pet.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(draft) }); if (response.ok) { invalidateCachedJson("/api/cats/pets"); onChanged(await response.json()); } else setError((await response.json()).error); } return <form data-section-swipe-pause className="editor-card pet-profile-form" onSubmit={submit}>{previewOnly&&<FormPreviewNotice/>}<div className="editor-title"><div><span className="eyebrow">PROFILE</span><h2>Edit profile</h2></div><button type="button" className="text-button" onClick={onCancel}>Cancel</button></div><div className="form-grid"><label className="field"><span>Name</span><input required value={draft.name} onChange={e => setDraft({ ...draft, name: e.target.value })}/></label><label className="field"><span>Sex</span><ChoiceSelect value={draft.sex ?? ""} onChange={e => setDraft({ ...draft, sex: e.target.value as Pet["sex"] || null })}><option value="">Not set</option><option value="female">Female</option><option value="male">Male</option><option value="unknown">Unknown</option></ChoiceSelect></label><label className="field"><span>Birthday</span><DateTimeInput type="date" defaultMode="entry" value={draft.birthday ?? ""} onChange={e => setDraft({ ...draft, birthday: e.target.value || null })}/></label><label className="field"><span>Adoption date</span><DateTimeInput type="date" defaultMode="entry" value={draft.adoptionDate ?? ""} onChange={e => setDraft({ ...draft, adoptionDate: e.target.value || null })}/></label><label className="field wide"><span>Notes</span><NoteTextarea value={draft.notes} onChange={e => setDraft({ ...draft, notes: e.target.value })}/></label></div>{error && <ErrorNotice>{error}</ErrorNotice>}<button disabled={previewOnly} className="button primary">Save profile</button></form>; }
