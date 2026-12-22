"use client";
import { confirmDestructive } from "@/components/destructive-confirmation";
import {NoteTextarea} from "@/components/note-textarea";
import {useFormPreview,FormPreviewNotice} from "@/components/form-preview";
import {useHealthData} from "@/components/health-data-context";
import { ErrorNotice } from "@/components/error-notice";
import { Disclosure } from "@/components/disclosure";
import { Icon } from "@/components/icons";
import { Play } from "reicon-react";
import { ChoiceSelect } from "@/components/choice-select";
import { SuggestedInput } from "@/components/suggested-input";
import { showActionToast } from "@/components/action-toast";

import { useId, useRef, useState } from "react";
import { FormSheet, scrollFormSheetField } from "@/components/form-sheet";
import { useLocale } from "@/components/locale-controller";
import { compactDateTimePayload, compactDateTimeValue, currentLocalDate, DateTimeField } from "@/components/date-time-field";
import { invalidateCachedJson } from "@/lib/client-json-cache";
import { TRAINING_BODY_PARTS, type TrainingBodyPart, type TrainingInputSuggestions, type TrainingLog, type TrainingType, type TrainingExercisePreset, type TrainingVideoRef } from "@/lib/types";
import type { TrainingPlan, TrainingSessionDetails } from "@/lib/types";
import { TrainingWorkoutSummary } from "./training-workout-summary";
import { TrainingExercises } from "./training-exercises";
import { useTrainingSuggestions } from "./use-training-suggestions";
import { trainingDayDraft } from "@/lib/training-plan";
import type { OptionalTrainingDraft } from "@/lib/training-period";

import { TrainingLibraryPicker } from "./training-library";
import { TrainingVideoQuickAdd } from "./training-video-picker";
import styles from "./training-log-editor.module.css";
import { applyTrainingCourse, type AppliedCourse } from "@/lib/training-course-application";
import { type TrainingLibraryItem } from "@/lib/training-library";
import { reuseTrainingExercises } from "@/lib/training-session";
import { linkedTrainingWorkoutFacts } from "@/lib/training-workout";
import { TrainingWorkoutLinks, TrainingWorkoutPicker } from "./training-workout-picker";

export const trainingTypeLabels: Record<TrainingType, { zh: string; en: string }> = { cardio: { zh: "有氧", en: "Cardio" }, strength: { zh: "无氧", en: "Strength" }, mixed: { zh: "混合", en: "Mixed" } };
export const trainingBodyPartLabels: Record<TrainingBodyPart, { zh: string; en: string }> = { "胸": { zh: "胸", en: "Chest" }, "背": { zh: "背", en: "Back" }, "腿": { zh: "腿", en: "Legs" }, "肩": { zh: "肩", en: "Shoulders" }, "手臂": { zh: "手臂", en: "Arms" }, "核心": { zh: "核心", en: "Core" }, "全身": { zh: "全身", en: "Full body" }, "其他": { zh: "其他", en: "Other" } };
type Draft = { occurredAt: string; trainingType: TrainingType; bodyParts: TrainingBodyPart[]; teacher: string; course: string; durationMinutes: string; notes: string; trainingContent: string; sessionDetails: TrainingSessionDetails };
const noWorkouts: TrainingLog[] = [];
function emptyDraft(initialDate?: string): Draft { return { occurredAt: initialDate ?? currentLocalDate(), trainingType: "mixed", bodyParts: [], teacher: "", course: "", durationMinutes: "", notes: "", trainingContent: "", sessionDetails: { plan: null, exercises: [], videos: [] } }; }
function draftFromLog(log: TrainingLog): Draft { return { occurredAt: compactDateTimeValue(log.occurredAt, log.occurredHasExplicitTime), trainingType: log.trainingType, bodyParts: log.bodyParts, teacher: log.teacher, course: log.course, durationMinutes: log.durationMinutes === null ? "" : String(log.durationMinutes), notes: log.notes, trainingContent: log.trainingContent ?? "", sessionDetails: structuredClone(log.sessionDetails ?? { plan: null, exercises: [], videos: [] }) }; }
function getError(result: unknown, fallback: string) { return result && typeof result === "object" && "error" in result && typeof result.error === "string" ? result.error : fallback; }

export function TrainingLogEditor({ compact = false, record, sourceWorkout, initialDate, initialWorkouts = noWorkouts, suggestions: initialSuggestions, onSuggestionsChanged, planCompletion, optionalDraft, onClose, onSaved, onDeleted }: { compact?: boolean; record?: TrainingLog; sourceWorkout?: TrainingLog; initialDate?: string; initialWorkouts?: TrainingLog[]; suggestions: TrainingInputSuggestions; onSuggestionsChanged?: (data: TrainingInputSuggestions) => void; planCompletion?: { plan: TrainingPlan; requestKey: string; short?:boolean }; optionalDraft?: OptionalTrainingDraft; onClose: () => void; onSaved: (plan?: TrainingPlan, record?: TrainingLog) => Promise<void> | void; onDeleted?: () => Promise<void> | void }) {
  const preview=useFormPreview();

  const {read}=useHealthData();

  const { english } = useLocale();
  const candidates = useTrainingSuggestions(initialSuggestions, onSuggestionsChanged);
  const suggestions = candidates.data;
  const [draft, setDraft] = useState<Draft>(() => {
    if (record) return draftFromLog(record);
    if (sourceWorkout) {
      const source = draftFromLog(sourceWorkout);
      return { ...source, sessionDetails: { ...source.sessionDetails, plan:null } };
    }
    const empty = emptyDraft(initialDate);
    if (!planCompletion) return optionalDraft ? {
      ...empty, course: optionalDraft.course, trainingType: optionalDraft.trainingType, bodyParts: [...optionalDraft.bodyParts],
      teacher: optionalDraft.video?.teacher ?? "",
      sessionDetails: { ...empty.sessionDetails, videos: optionalDraft.video ? [{ ...optionalDraft.video, completed: true }] : [] },
    } : empty;
    const { plan, short } = planCompletion;
    const fields = trainingDayDraft(plan,short);
    const videoCycle=Boolean(plan.days.find(day=>day.id===plan.currentDayId)?.shortVersion);
    const sessionDetails=videoCycle ? { ...fields.sessionDetails,
      exercises:fields.sessionDetails.exercises.map(item=>({...item,completed:true,completedSets:item.sets??0})),
      videos:fields.sessionDetails.videos.map(item=>({...item,completed:true})),
    } : fields.sessionDetails;
    return { ...empty, ...fields, sessionDetails, durationMinutes: videoCycle || fields.durationMinutes === null ? "" : String(fields.durationMinutes) };
  });
  const [initialDraft] = useState(draft);
  const savingRef = useRef(false);
  const appliedCourse = useRef<AppliedCourse>(undefined);
  const explicitType = useRef(Boolean(record || planCompletion || optionalDraft));

  const [saving, setSaving] = useState(false);
  const [selectedWorkouts, setSelectedWorkouts] = useState<TrainingLog[]>(() => sourceWorkout ? [sourceWorkout] : []);
  const [lastWorkoutFacts, setLastWorkoutFacts] = useState(() => linkedTrainingWorkoutFacts(selectedWorkouts));
  const [error, setError] = useState("");
  const [areasInvalid, setAreasInvalid] = useState(false);
  const [typeNeedsChoice, setTypeNeedsChoice] = useState(false);
  const typeControl = useRef<HTMLDivElement>(null);
  const datePanelId = useId();
  const datePanel = useRef<HTMLDivElement>(null);
  const areas = useRef<HTMLFieldSetElement>(null);
  const date = draft.occurredAt.slice(0, 10);
  const today = initialDate ?? currentLocalDate();
  const t = (en: string, zh: string) => english ? en : zh;
  const workoutFacts = linkedTrainingWorkoutFacts(selectedWorkouts);
  const savedWorkoutIds = record?.sessionDetails?.workoutLogIds;
  const hasSource = Boolean(record?.workout || savedWorkoutIds?.length || workoutFacts);
  const dirty = (sourceWorkout ? selectedWorkouts.length !== 1 || selectedWorkouts[0].id !== sourceWorkout.id : selectedWorkouts.length > 0) || JSON.stringify(draft) !== JSON.stringify(initialDraft);
  const areaError = t("Choose at least one training area", "至少选一个训练部位");
  function showDate() {
    requestAnimationFrame(() => {
      const field = datePanel.current?.querySelector("input");
      field?.focus({preventScroll:true});
      if (field) scrollFormSheetField(field.closest<HTMLElement>(".form-sheet-body"),field);
    });
  }
  const sessionItems = compact ? draft.sessionDetails.videos : [...draft.sessionDetails.exercises, ...draft.sessionDetails.videos];
  const completedItems = sessionItems.filter(item => item.completed).length;
  const allCompleted = sessionItems.length > 0 && completedItems === sessionItems.length;
  const typeLabel = (type: TrainingType) => trainingTypeLabels[type][english ? "en" : "zh"];
  const bodyPartLabel = (part: TrainingBodyPart) => trainingBodyPartLabels[part][english ? "en" : "zh"];
  function toggleBodyPart(bodyPart: TrainingBodyPart) { setAreasInvalid(false); setDraft((current) => ({ ...current, bodyParts: current.bodyParts.includes(bodyPart) ? current.bodyParts.filter((item) => item !== bodyPart) : [...current.bodyParts, bodyPart] })); }
  function addVideos(items:TrainingVideoRef[]) {
    setDraft(current=>({...current,sessionDetails:{...current.sessionDetails,videos:[...current.sessionDetails.videos,...items.map(video=>({...video,completed:compact}))]}}));
  }
  function addLibraryExercises(items: TrainingExercisePreset[]) {
    setDraft(current=>({...current,sessionDetails:{...current.sessionDetails,exercises:reuseTrainingExercises(current.sessionDetails.exercises,items)}}));
  }
  function applyTemplate(item: Extract<TrainingLibraryItem,{kind:"course"}>) {
    const result = applyTrainingCourse({
      trainingType:draft.trainingType, durationMinutes:draft.durationMinutes ? Number(draft.durationMinutes) : null,
      teacher:draft.teacher, notes:draft.trainingContent, bodyParts:draft.bodyParts,
      exercises:draft.sessionDetails.exercises, videos:draft.sessionDetails.videos,
    },item.course,appliedCourse.current,hasSource || explicitType.current,hasSource);
    if (!result) { setError(t("This course exceeds the exercise or video limit. Remove a few items and try again.","加入这门课会超过动作或视频上限，请先移除部分项目。")); return; }
    setError("");
    if (result.next.bodyParts.length) setAreasInvalid(false);
    appliedCourse.current = result.applied;
    if (!record && !planCompletion && !explicitType.current) setTypeNeedsChoice(item.course.trainingType === null);
    const {trainingType,durationMinutes,teacher,notes,bodyParts,exercises,videos} = result.next;
    setDraft(current=>({...current,course:item.name,teacher,trainingType,bodyParts,durationMinutes:durationMinutes?.toString()??"",trainingContent:notes,sessionDetails:{...current.sessionDetails,exercises,videos}}));
  }
  async function submit(event: React.FormEvent) {
    event.preventDefault(); if(preview || record?.workoutDeleted)return; if (savingRef.current) return; setError("");
    if(draft.notes.length>5000){setError(t("Notes can be up to 5,000 characters.","备注最多 5000 字。"));return;}
    if (typeNeedsChoice && !hasSource) {
      setError(t("Choose a training type before saving.","这门课没设置训练类型，请先选本次训练类型。"));
      const button=typeControl.current?.querySelector("button");
      button?.focus({preventScroll:true});
      if (button) scrollFormSheetField(button.closest<HTMLElement>(".form-sheet-body"),button);
      return;
    }
    if (!draft.bodyParts.length) {
      if (compact) {
        setAreasInvalid(true);
        const firstArea = areas.current?.querySelector("button");
        firstArea?.focus({preventScroll:true});
        if (firstArea) scrollFormSheetField(firstArea.closest<HTMLElement>(".form-sheet-body"),firstArea);
      } else setError(areaError);
      return;
    }
    if (!date && compact && !workoutFacts) { showDate(); return; }
    const occurred = hasSource ? null : compactDateTimePayload(draft.occurredAt);
    savingRef.current = true; setSaving(true);
    try {
      const sessionDetails = {
        ...draft.sessionDetails,
        ...(selectedWorkouts.length ? {workoutLogIds:selectedWorkouts.map(item=>item.id)} : {}),
        // A new ad-hoc log records actual work; keep historical and planned progress separate.
        ...(compact && !record && !planCompletion ? {exercises:draft.sessionDetails.exercises.map(item=>sourceWorkout?.sessionDetails?.exercises.some(source=>source.id===item.id)?item:{...item,completed:true,completedSets:item.sets??0})} : {}),
      };
      const log = { occurredAt: occurred?.value, occurredHasExplicitTime: occurred?.hasExplicitTime, trainingType: draft.trainingType, bodyParts: draft.bodyParts, teacher: draft.teacher, course: draft.course, durationMinutes: draft.durationMinutes ? Number(draft.durationMinutes) : null, notes: draft.notes, trainingContent: draft.trainingContent, sessionDetails: sessionDetails.plan || sessionDetails.exercises.length || sessionDetails.videos.length || sessionDetails.workoutLogIds?.length ? sessionDetails : null, ...workoutFacts };
      if (record?.workout || savedWorkoutIds?.length) {
        for (const key of ["occurredAt", "occurredHasExplicitTime", "trainingType", "durationMinutes"] as const) Reflect.deleteProperty(log, key);
      }
      const payload = planCompletion ? { expectedVersion: planCompletion.plan.version, dayId: planCompletion.plan.currentDayId, requestKey: planCompletion.requestKey, log } : log;
      const response = await read(planCompletion ? "/api/health/training/plan/complete" : record ? `/api/health/training/${record.id}` : "/api/health/training", { method: planCompletion || !record ? "POST" : "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
      const result = await response.json().catch(() => null); if (!response.ok) { setError(getError(result, "Could not save training")); return; }
      invalidateCachedJson("/api/health/training/suggestions"); invalidateCachedJson("/api/health/training?pendingDetails=true"); await onSaved(planCompletion ? result.plan : undefined, (planCompletion ? result?.log : result) ?? undefined); onClose();
    } catch { setError("Could not save training"); } finally { savingRef.current = false; setSaving(false); }
  }
  async function remove() { if(preview)return; if (!record || !onDeleted || !(await confirmDestructive("Delete this training log?"))) return; setSaving(true); setError(""); try { const response = await read(`/api/health/training/${record.id}`, { method: "DELETE" }); if (!response.ok) { setError("Could not delete training"); return; } invalidateCachedJson("/api/health/training/suggestions"); if (record.sessionDetails?.workoutLogIds?.length) invalidateCachedJson("/api/health/training?pendingDetails=true"); await onDeleted(); showActionToast(english ? "Training log deleted" : "训练记录已删除", "deleted"); onClose(); } catch { setError("Could not delete training"); } finally { setSaving(false); } }
  const dateField = (<DateTimeField label={english ? "Date" : "日期"} value={{ date: draft.occurredAt.slice(0, 10), time: draft.occurredAt.length > 10 ? draft.occurredAt.slice(11, 16) : "" }} onChange={(value) => setDraft({ ...draft, occurredAt: value.date + (value.time ? `T${value.time}` : "") })} />);
  const typeField = (<div className="field" ref={typeControl}><span>{english ? "Training type" : "训练类型"}</span><ChoiceSelect value={typeNeedsChoice?"":draft.trainingType} onChange={(event) => { if (!event.target.value) return; explicitType.current=true; setTypeNeedsChoice(false); setDraft({ ...draft, trainingType: event.target.value as TrainingType }); }}>{typeNeedsChoice&&<option value="">{t("Choose type","选择类型")}</option>}{Object.keys(trainingTypeLabels).map((value) => <option value={value} key={value}>{typeLabel(value as TrainingType)}</option>)}</ChoiceSelect></div>);
  const durationField = (<label className="field"><span>{english ? "Duration (min)" : "时长（分钟）"} <small>{english ? "Optional" : "可选"}</small></span><input type="number" min="1" max="1440" step="1" placeholder={compact ? t("e.g. 30", "\u5982 30") : undefined} value={draft.durationMinutes} onChange={(event) => setDraft({ ...draft, durationMinutes: event.target.value })} /></label>);
  const bodyFields = (<fieldset className="training-body-field" ref={areas} aria-invalid={areasInvalid || undefined} aria-describedby={areasInvalid ? datePanelId+"-area-error" : undefined}><legend>{english ? "Training areas" : "训练部位"}</legend><div className="training-body-parts">{TRAINING_BODY_PARTS.map((bodyPart) => <button type="button" key={bodyPart} className={draft.bodyParts.includes(bodyPart) ? "active" : ""} aria-pressed={draft.bodyParts.includes(bodyPart)} data-form-change onClick={() => toggleBodyPart(bodyPart)}>{bodyPartLabel(bodyPart)}</button>)}</div>{areasInvalid && <p id={datePanelId+"-area-error"} role="alert" className="training-area-error">{areaError}</p>}</fieldset>);
  const templateFields = Boolean(initialDraft.teacher || initialDraft.course || draft.teacher || draft.course) && (<div className="form-grid training-form-grid"><div className="field"><span>{english ? "Teacher" : "老师"} <small>{english ? "Optional" : "可选"}</small></span><SuggestedInput suggestionLabel={english ? "Teacher" : "老师"} suggestions={suggestions.teachers} maxLength={120} value={draft.teacher} onValueChange={nextValue => setDraft({ ...draft, teacher: nextValue })} /></div><div className="field"><span>{english ? "Course" : "课程"} <small>{english ? "Optional" : "可选"}</small></span><SuggestedInput suggestionLabel={english ? "Course" : "课程"} suggestions={suggestions.courses} maxLength={160} value={draft.course} onValueChange={nextValue => setDraft({ ...draft, course: nextValue })} /></div></div>);
  const completion = <>{sessionItems.length > 0 && <div className={styles.trainingProgress}><span>{english ? "Completed" : "已完成"} {completedItems} / {sessionItems.length}</span><button type="button" className="text-button" data-form-change disabled={allCompleted} onClick={() => setDraft(current => ({ ...current, sessionDetails: { ...current.sessionDetails, exercises: compact ? current.sessionDetails.exercises : current.sessionDetails.exercises.map(item => ({ ...item, completedSets: item.sets ?? 0, completed: true })), videos: current.sessionDetails.videos.map(item => ({ ...item, completed: true })) } }))}>{planCompletion ? t("Mark all done","全部完成") : t("Mark all complete","全部标为完成")}</button></div>}</>;
  const exerciseFields = (<TrainingExercises title={english ? "Training content" : "训练内容"} items={draft.sessionDetails.exercises} recording={!compact} flat={compact} headerAction={sessionItems.length ? completion : undefined} suggestionActions={candidates.actions("exercise")} suggestions={suggestions.exercises ?? []} presets={suggestions.exercisePresets ?? []} previous={suggestions.previousExercises ?? []} onChange={exercises => setDraft(current => ({ ...current, sessionDetails: { ...current.sessionDetails, exercises } }))}>
      {draft.sessionDetails.videos.length > 0 && <section className="training-session-videos">
        <div className="training-plan-links-heading"><span>{t("Video practice","视频跟练")}</span></div>
        {draft.sessionDetails.videos.map((video,index)=>{
          const title=video.title||t(`Video ${index+1}`,`视频 ${index+1}`);
          const openLabel=t("Open video","打开视频"), removeLabel=t("Remove video","移除视频");
          return <div className={styles.sessionVideo} key={video.url}>
            <label className="training-exercise-check"><input type="checkbox" aria-label={t("Completed: ","已跟练：")+title} checked={video.completed} onChange={event=>{
              const completed=event.target.checked;
              setDraft(current=>({...current,sessionDetails:{...current.sessionDetails,videos:current.sessionDetails.videos.map((item,i)=>i===index?{...item,completed}:item)}}));
            }}/><span>{title}{video.teacher&&<small>{video.teacher}</small>}</span></label>
            <a className="icon-button subtle" href={video.url} target="_blank" rel="noopener noreferrer" aria-label={openLabel+": "+title} title={openLabel}><Play className="icon" weight="Outline" aria-hidden="true"/></a>
            <button type="button" className="icon-button subtle" data-form-change aria-label={removeLabel+": "+title} title={removeLabel} onClick={()=>setDraft(current=>({...current,sessionDetails:{...current.sessionDetails,videos:current.sessionDetails.videos.filter((_,i)=>i!==index)}}))}><Icon name="close"/></button>
          </div>;
        })}
      </section>}
      </TrainingExercises>);
  const notesValue = [draft.notes,draft.trainingContent].filter(value=>value.trim()).join("\n\n");
  const notesField = (<label className={planCompletion ? `field wide vintage-recessed-fields ${styles.planNotes}` : "field wide"}><span>{t("Notes","备注")}</span><NoteTextarea maxLength={Math.max(5000,notesValue.length)} value={notesValue} onChange={(event) => {
    const notes=event.target.value;
    if(error&&notes.length<=5000)setError("");
    setDraft(current=>({...current,notes,trainingContent:""}));
  }} /></label>);
  function changeWorkouts(selection:TrainingLog[]) {
    setSelectedWorkouts(selection);
    const facts=linkedTrainingWorkoutFacts(selection);
    if (facts) setLastWorkoutFacts(facts);
  }
  const workoutPicker = !record && <TrainingWorkoutPicker initialDate={date} initialLogs={initialWorkouts} selected={selectedWorkouts} onChange={changeWorkouts} completingPlan={Boolean(planCompletion)} compact={compact} disabled={saving || preview} />;

  const workoutDetails = <div className={styles.workoutDetailsTransition} data-linked={Boolean(workoutFacts)}>
    <div className={styles.workoutDetailsTrack} data-workout-track="manual" inert={Boolean(workoutFacts)} aria-hidden={Boolean(workoutFacts)}>
      <div className={styles.workoutDetailsClip} ref={datePanel}>
        <fieldset className={styles.manualWorkoutFields} disabled={Boolean(workoutFacts)}><div className={planCompletion ? [styles.basicFields, styles.planBasicFields, "vintage-recessed-fields"].join(" ") : styles.basicFields}>{dateField}{typeField}{durationField}</div></fieldset>
      </div>
    </div>
    <div className={styles.workoutDetailsTrack} data-workout-track="linked" inert={!workoutFacts} aria-hidden={!workoutFacts}>
      <div className={styles.workoutDetailsClip}>
        {lastWorkoutFacts && <div className={styles.workoutFacts}><span>{compactDateTimeValue(lastWorkoutFacts.occurredAt, lastWorkoutFacts.occurredHasExplicitTime).replace("T", " · ")}</span><span>{typeLabel(lastWorkoutFacts.trainingType)}</span><strong>{lastWorkoutFacts.durationMinutes !== null ? t(`${lastWorkoutFacts.durationMinutes} min`,`${lastWorkoutFacts.durationMinutes} 分钟`) : t("No duration","暂无时长")}</strong></div>}
      </div>
    </div>
  </div>;

  if (compact) return <FormSheet className={styles.temporarySheet} title={sourceWorkout ? t("Add training details","补充训练") : t("Log temporary training","记录临时训练")} onClose={onClose} formId="training-log-form" submitLabel={t("Save training","保存训练")} busy={saving} dirty={dirty} submitDisabled={preview}>
    <form id="training-log-form" className={`training-form vintage-recessed-fields ${styles.compact}`} onSubmit={event => void submit(event)}>
      {preview&&<FormPreviewNotice/>}
      {workoutPicker}
      {workoutDetails}
      {bodyFields}
      <div className={styles.exerciseGroup}>
        <TrainingLibraryPicker onSelect={applyTemplate} exercises={draft.sessionDetails.exercises} onExercises={addLibraryExercises} videos={draft.sessionDetails.videos} onVideos={addVideos} />
        {exerciseFields}<TrainingVideoQuickAdd existing={draft.sessionDetails.videos} onAdd={addVideos}/>
      </div>
      {templateFields}
      {notesField}
      {error && <ErrorNotice>{error}</ErrorNotice>}
    </form>
  </FormSheet>;

  return <FormSheet title={planCompletion ? english ? "Training session" : "本次训练" : record ? english ? "Edit training" : "编辑训练" : english ? "Log training" : "记录训练"} onClose={onClose} formId="training-log-form" submitLabel={planCompletion ? english ? "Complete & log" : "完成并记录" : record ? english ? "Save changes" : "保存修改" : english ? "Log training" : "记录训练"} busy={saving} dirty={dirty} submitDisabled={preview || record?.workoutDeleted}>
    <form id="training-log-form" className="training-form" onSubmit={(event) => void submit(event)}>{preview&&<FormPreviewNotice/>}
      {!record && !planCompletion && <p className="training-plan-hint">{english ? "Temporary training · Your plan progress stays unchanged." : "临时训练 · 不改变计划进度。"}</p>}
      {planCompletion && <p className="training-plan-hint">{english ? "Your plan advances only after this record is saved. Cancel to keep your place." : "保存这条记录后才进入下一个训练日；取消不会改变进度。"}</p>}
      {workoutPicker}
      {record?.workout && <TrainingWorkoutSummary record={record} />}
      {savedWorkoutIds && savedWorkoutIds.length > 0 && <>
        <p className="training-plan-hint">{draft.occurredAt.replace("T", " · ")}{draft.durationMinutes ? ` · ${draft.durationMinutes} ${t("min", "分钟")}` : ""}</p>
        <TrainingWorkoutLinks ids={savedWorkoutIds} />
      </>}
      {planCompletion ? workoutDetails : !hasSource && <>{dateField}{typeField}{durationField}</>}
      {planCompletion ? <div className="training-session-metadata-fields">{bodyFields}{templateFields}</div> : <Disclosure className="training-session-metadata" defaultOpen title={t("Training details","训练信息")} description={[typeLabel(workoutFacts?.trainingType ?? draft.trainingType), draft.bodyParts.map(bodyPartLabel).join(" · "), draft.teacher, draft.course].filter(Boolean).join(" · ")}><div className="training-session-metadata-fields">{bodyFields}{templateFields}</div></Disclosure>}
      <TrainingLibraryPicker hideLegacy={Boolean(record?.workout)} onSelect={applyTemplate} exercises={draft.sessionDetails.exercises} onExercises={addLibraryExercises} videos={draft.sessionDetails.videos} onVideos={addVideos} />
      {exerciseFields}
      <TrainingVideoQuickAdd existing={draft.sessionDetails.videos} onAdd={addVideos}/>
      {draft.sessionDetails.plan && <Disclosure className="training-session-reference" title={english ? "Plan reference" : "计划参考"} description={`Day ${draft.sessionDetails.plan.dayNumber}｜${draft.sessionDetails.plan.dayName}`}>{draft.sessionDetails.plan.content && <p>{draft.sessionDetails.plan.content}</p>}</Disclosure>}
      {notesField}



      {error && <ErrorNotice>{error}</ErrorNotice>}{record && !record.workout && onDeleted && <button className="danger-text training-delete" type="button" disabled={preview} onClick={() => void remove()} data-delete="action">{english ? "Delete training log" : "删除训练记录"}</button>}
    </form>
  </FormSheet>;
}
