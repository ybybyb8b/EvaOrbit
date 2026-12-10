"use client";
import { Disclosure } from "@/components/disclosure";
import {useFormPreview} from "@/components/form-preview";
import {useHealthData} from "@/components/health-data-context";

import { ErrorNotice } from "@/components/error-notice";
import { useRef, useState } from "react";
import { ChoiceSelect } from "@/components/choice-select";
import { FormSheet } from "@/components/form-sheet";
import { Icon } from "@/components/icons";
import { useLocale } from "@/components/locale-controller";
import { TRAINING_BODY_PARTS, type TrainingInputSuggestions, type TrainingPlan, type TrainingPlanDay, type TrainingType, type TrainingExercisePreset, type TrainingVideoRef } from "@/lib/types";
import { parseTrainingPlanWrite, retainedTrainingDay, trainingTemplate } from "@/lib/training-plan";
import { trainingBodyPartLabels, trainingTypeLabels } from "./training-log-editor";
import { TrainingExercises } from "./training-exercises";
import { TrainingVideoField } from "./training-video-field";
import { useTrainingSuggestions } from "./use-training-suggestions";
import { suggestionValue } from "@/lib/training-suggestions";

import { TrainingLibraryPicker } from "./training-library";
import { applyTrainingCourse, type AppliedCourse } from "@/lib/training-course-application";
import { type TrainingLibraryItem } from "@/lib/training-library";
import { reuseTrainingExercises } from "@/lib/training-session";

export function TrainingPlanEditor({ plan, exerciseSuggestions = [], suggestions, onSuggestionsChanged, onSaved, onClose }: { plan: TrainingPlan | null; exerciseSuggestions?: string[]; suggestions?: TrainingInputSuggestions; onSuggestionsChanged?: (data: TrainingInputSuggestions) => void; onSaved: (plan: TrainingPlan) => void; onClose: () => void }) {
  const preview=useFormPreview();

  const {read}=useHealthData();

  const { english } = useLocale();
  const t = (en: string, zh: string) => english ? en : zh;
  const [draft, setDraft] = useState(() => plan ?? { ...trainingTemplate(), version: 0, updatedAt: "" });
  const [fallbackSuggestions] = useState<TrainingInputSuggestions>(() => ({ teachers: [], courses: [], presets: [], exercises: exerciseSuggestions }));
  const candidates = useTrainingSuggestions(suggestions ?? fallbackSuggestions, onSuggestionsChanged);
  const [saving, setSaving] = useState(false);
  const lock = useRef(false);
  const appliedCourses = useRef(new Map<string, AppliedCourse>());
  const explicitTypes = useRef(new Set<string>());
  const autoDayNames = useRef(new Map<string,string>());
  const [error, setError] = useState("");
  const [expandedDayId, setExpandedDayId] = useState<string | null>(() => plan?.currentDayId ?? plan?.days[0]?.id ?? (plan ? null : "day-1"));
  const [errorDayId, setErrorDayId] = useState<string | null>(null);
  function updateDay(id: string, patch: Partial<TrainingPlanDay>) { setDraft(current => ({ ...current, days: current.days.map(day => day.id === id ? { ...day, ...patch } : day) })); }
  function dayExercises(day:TrainingPlanDay) { return (day.exercises??[]).map(exercise=>({...exercise,completedSets:0,completed:false})); }
  function addLibraryExercises(day:TrainingPlanDay,items:TrainingExercisePreset[]) {
    updateDay(day.id,{exercises:reuseTrainingExercises(dayExercises(day),items).map(({id,name,sets,target,phase})=>({id,name,sets,target,phase}))});
  }
  function dayVideos(day:TrainingPlanDay) {
    return day.videoUrls.filter(url=>url.trim()).map(url=>({url,...(day.videoTitles?.[url]?{title:day.videoTitles[url]}:{}),...(day.videoTeachers?.[url]?{teacher:day.videoTeachers[url]}:{})}));
  }
  function addVideos(day:TrainingPlanDay,items:TrainingVideoRef[]) {
    updateDay(day.id,{videoUrls:[...day.videoUrls.filter(url=>url.trim()),...items.map(video=>video.url)],
      videoTitles:{...day.videoTitles,...Object.fromEntries(items.flatMap(video=>video.title?[[video.url,video.title]]:[]))},
      videoTeachers:{...day.videoTeachers,...Object.fromEntries(items.flatMap(video=>video.teacher?[[video.url,video.teacher]]:[]))}});
  }
  function applyTemplate(day:TrainingPlanDay,item:Extract<TrainingLibraryItem,{kind:"course"}>) {
    const videos = dayVideos(day).map(video=>({...video,completed:false}));
    const result = applyTrainingCourse({trainingType:day.trainingType,durationMinutes:day.durationMinutes,teacher:day.courseTeacher??"",notes:day.content,bodyParts:day.bodyParts,exercises:dayExercises(day),videos},item.course,appliedCourses.current.get(day.id),explicitTypes.current.has(day.id));
    if(!result) { setErrorDayId(day.id);setError(t("This course exceeds the exercise or video limit. Remove a few items and try again.","加入这门课会超过动作或视频上限，请先移除部分项目。"));return; }
    setError("");setErrorDayId(null);
    appliedCourses.current.set(day.id,result.applied);
    const {trainingType,durationMinutes,teacher,notes,bodyParts,exercises}=result.next;
    const videoUrls=result.next.videos.map(video=>video.url);
    const videoTitles=Object.fromEntries(result.next.videos.flatMap(video=>video.title?[[video.url,video.title]]:[]));
    const videoTeachers=Object.fromEntries(result.next.videos.flatMap(video=>video.teacher?[[video.url,video.teacher]]:[]));
    const autoName=!day.name || day.name===autoDayNames.current.get(day.id);
    if (autoName) autoDayNames.current.set(day.id,item.name);
    updateDay(day.id,{name:autoName?item.name:day.name,courseName:item.name,courseTeacher:teacher,trainingType,durationMinutes,bodyParts,content:notes,videoUrls,videoTitles,videoTeachers,exercises:exercises.map(({id,name,sets,target,phase})=>({id,name,sets,target,phase}))});
  }
  function replaceDays(days: TrainingPlanDay[]) {
    setDraft(current => ({ ...current, days, currentDayId: retainedTrainingDay(current.days, days, current.currentDayId) }));
    setExpandedDayId(current => days.some(day => day.id === current) ? current : retainedTrainingDay(draft.days, days, current));
  }
  function addDay() {
    const day: TrainingPlanDay = { id: crypto.randomUUID(), name: "", trainingType: "mixed", bodyParts: [], durationMinutes: null, content: "", videoUrls: [] };
    replaceDays([...draft.days, day]); setExpandedDayId(day.id);
    requestAnimationFrame(() => document.getElementById(`training-day-${day.id}-name`)?.focus());
  }
  function move(index: number, offset: number) {
    const days = [...draft.days];
    [days[index], days[index + offset]] = [days[index + offset], days[index]];
    replaceDays(days);
  }
  async function submit(event: React.FormEvent) {
    event.preventDefault(); if(preview)return;
    if (lock.current) return;
    setError(""); setErrorDayId(null);
    try {
      const days = draft.days.map((day, index) => {
        try {
          return parseTrainingPlanWrite({ name: draft.name.trim() || "Plan", days: [{ ...day, videoUrls: day.videoUrls.map(url => url.trim()).filter(Boolean), videoTitles: Object.fromEntries(Object.entries(day.videoTitles ?? {}).filter(([, title]) => title.trim())) }], currentDayId: day.id, expectedVersion: draft.version }).days[0];
        } catch (error) {
          setExpandedDayId(day.id); setErrorDayId(day.id);
          requestAnimationFrame(() => document.getElementById(`training-day-${day.id}`)?.scrollIntoView({ block: "nearest" }));
          throw new Error(`Day ${index + 1} · ${error instanceof Error ? error.message : t("Check this day", "请检查训练日内容")}`);
        }
      });
      const payload = parseTrainingPlanWrite({ ...draft, days, expectedVersion: draft.version });
      lock.current = true; setSaving(true);
      const response = await read("/api/health/training/plan", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
      const result = await response.json();
      if (!response.ok) { setError(result.error ?? t("Could not save plan", "未能保存计划")); return; }
      onSaved(result); onClose();
    } catch (error) { setError(error instanceof Error ? error.message : t("Could not save plan", "未能保存计划")); }
    finally { lock.current = false; setSaving(false); }
  }
  return <FormSheet title={t("Edit training plan", "编辑训练计划")} onClose={onClose} formId="training-plan-form" submitLabel={t("Save plan", "保存计划")} busy={saving} submitDisabled={preview}>
    <form id="training-plan-form" className="training-form training-plan-form" onSubmit={event => void submit(event)} onInvalidCapture={event => {
      const field = event.target;
      if (!(field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement)) return;
      const day = field.closest<HTMLElement>(".training-plan-day");
      if (!day) return;
      event.preventDefault();
      const dayId = day.id.slice("training-day-".length);
      setExpandedDayId(dayId); setErrorDayId(dayId);
      setError(field.validity.valueMissing ? t("Fill in this field before saving.", "请填写此项后再保存。") : field.validationMessage);
      requestAnimationFrame(() => { field.focus(); field.scrollIntoView({ block: "nearest" }); });
    }}>
      <label className="field"><span>{t("Plan name", "计划名称")}</span><input required maxLength={120} value={draft.name} onChange={event => setDraft({ ...draft, name: event.target.value })} /></label>
      <div className="training-plan-list-heading"><strong>{t(`${draft.days.length} training days`, `${draft.days.length} 个训练日`)}</strong><span>{t("In order · No fixed dates", "按顺序循环 · 不限日期")}</span></div>
      {error && !errorDayId && <ErrorNotice role="alert">{error}</ErrorNotice>}
      <div className="training-plan-days">{draft.days.map((day, index) => <Disclosure className="training-plan-day" key={day.id} id={`training-day-${day.id}`} open={expandedDayId === day.id} onOpenChange={open=>setExpandedDayId(current=>open?day.id:current===day.id?null:current)} title={`Day ${index + 1} · ${day.name || t("Untitled training day", "未命名训练日")}`} description={[trainingTypeLabels[day.trainingType][english ? "en" : "zh"], day.durationMinutes ? `${day.durationMinutes} ${t("min", "分钟")}` : "", day.videoUrls.filter(url => url.trim()).length ? t(`${day.videoUrls.filter(url => url.trim()).length} videos`, `${day.videoUrls.filter(url => url.trim()).length} 个视频`) : ""].filter(Boolean).join(" · ")}>

        <fieldset className="training-plan-day-body" disabled={saving}>
          <legend className="sr-only">{t("Edit", "编辑")} Day {index + 1}</legend>
          {error && errorDayId === day.id && <ErrorNotice role="alert">{error}</ErrorNotice>}
          <div className="training-plan-basics">
            <label className="field"><span>{t("Day name", "训练日名称")}</span><input id={`training-day-${day.id}-name`} required maxLength={120} value={day.name} onChange={event => updateDay(day.id, { name: event.target.value })} /></label>
            <label className="field"><span>{t("Minutes", "预计分钟")} <small>{t("Optional", "可选")}</small></span><input type="number" inputMode="numeric" min={1} max={1440} step={1} placeholder="—" value={day.durationMinutes ?? ""} onChange={event => updateDay(day.id, { durationMinutes: event.target.value ? Number(event.target.value) : null })} /></label>
          </div>
          <label className="field"><span>{t("Training type", "训练类型")}</span><ChoiceSelect value={day.trainingType} onChange={event => { explicitTypes.current.add(day.id); updateDay(day.id, { trainingType: event.target.value as TrainingType }); }}>{Object.entries(trainingTypeLabels).map(([value, labels]) => <option key={value} value={value}>{labels[english ? "en" : "zh"]}</option>)}</ChoiceSelect></label>
          <fieldset className="training-body-field"><legend>{t("Training areas", "训练部位")}</legend><div className="training-body-parts">{TRAINING_BODY_PARTS.map(part => <button type="button" key={part} className={day.bodyParts.includes(part) ? "active" : ""} aria-pressed={day.bodyParts.includes(part)} data-form-change onClick={() => updateDay(day.id, { bodyParts: day.bodyParts.includes(part) ? day.bodyParts.filter(item => item !== part) : [...day.bodyParts, part] })}>{trainingBodyPartLabels[part][english ? "en" : "zh"]}</button>)}</div></fieldset>
          <label className="field"><span>{t("Training content", "训练内容")}</span><textarea rows={3} maxLength={2500} value={day.content} onChange={event => updateDay(day.id, { content: event.target.value })} /></label>
          <TrainingLibraryPicker onSelect={item=>applyTemplate(day,item)} exercises={dayExercises(day)} onExercises={items=>addLibraryExercises(day,items)} videos={dayVideos(day)} onVideos={videos=>addVideos(day,videos)} />
          {day.courseName&&<div className="training-plan-links-heading"><span>{t("Course","课程")} · {day.courseName}</span><button type="button" className="text-button" data-form-change onClick={()=>updateDay(day.id,{courseName:"",courseTeacher:""})}>{t("Clear course label","清除课程名称")}</button></div>}
          <TrainingExercises presets={candidates.data.exercisePresets ?? []} suggestionActions={candidates.actions("exercise")} items={(day.exercises ?? []).map(exercise => ({ ...exercise, completedSets: 0, completed: false }))} suggestions={[...new Set([...(candidates.data.exercises ?? []), ...draft.days.flatMap(item => (item.exercises ?? []).map(exercise => exercise.name)).filter(name => name.trim() && !candidates.excludedExercises.has(suggestionValue(name)))])]} onChange={items => updateDay(day.id, { exercises: items.map(({ id, name, sets, target, phase }) => ({ id, name, sets, target, ...(phase === undefined ? {} : { phase }) })) })} />
          <div className="field training-plan-links"><div className="training-plan-links-heading"><span>{t("Video links", "视频链接")} <small>{t("Optional", "可选")}</small></span>{day.videoUrls.length > 0 && <small>{day.videoUrls.length}/8</small>}</div>
            {day.videoUrls.map((url, videoIndex) => <div className="training-plan-link-row" key={videoIndex}><div>{day.videoTeachers?.[url]&&<small>{day.videoTeachers[url]}</small>}<TrainingVideoField url={url} title={day.videoTitles?.[url]} label={`${t("Video link", "视频链接")} ${videoIndex + 1}`} onChange={(value, title) => setDraft(current => ({ ...current, days: current.days.map(item => item.id === day.id ? { ...item, videoUrls: item.videoUrls.map((previous, i) => i === videoIndex ? value : previous), videoTitles: { ...item.videoTitles, [value]: title ?? "" } } : item) }))} onResolved={(source, title) => setDraft(current => ({ ...current, days: current.days.map(item => item.id === day.id && item.videoUrls.includes(source) ? { ...item, videoTitles: { ...item.videoTitles, [source]: title } } : item) }))} /></div><button type="button" className="icon-button subtle" aria-label={`${t("Remove video link", "删除视频链接")} ${videoIndex + 1}`} data-form-change onClick={() => updateDay(day.id, { videoUrls: day.videoUrls.filter((_, i) => i !== videoIndex) })}><Icon name="close" /></button></div>)}
            <button type="button" className="text-button training-plan-add-link" disabled={day.videoUrls.length >= 8} data-form-change onClick={() => updateDay(day.id, { videoUrls: [...day.videoUrls, ""] })}><Icon name="plus" />{t("Add video link", "添加视频链接")}</button>
          </div>
          <div className="training-plan-day-actions"><div>
            <button type="button" className="text-button" disabled={index === 0} data-form-change onClick={() => move(index, -1)} aria-label={`${t("Move up", "上移")} Day ${index + 1}`}><Icon name="arrow" />{t("Move up", "上移")}</button>
            <button type="button" className="text-button" disabled={index === draft.days.length - 1} data-form-change onClick={() => move(index, 1)} aria-label={`${t("Move down", "下移")} Day ${index + 1}`}><Icon name="arrow" />{t("Move down", "下移")}</button>
          </div><button type="button" className="text-button training-plan-remove-day" data-form-change onClick={() => replaceDays(draft.days.filter(item => item.id !== day.id))} aria-label={`${t("Remove", "删除")} Day ${index + 1}`}><Icon name="trash" />{t("Remove day", "删除此日")}</button></div>
        </fieldset>
      </Disclosure>)}</div>
      {!draft.days.length && <div className="training-plan-empty"><strong>{t("Build your first training day", "添加第一个训练日")}</strong><p>{t("Start with a name and training areas. Videos and duration are optional.", "填写名称和训练部位即可，视频与时长可稍后补充。")}</p></div>}
      <button type="button" className="button secondary training-plan-add-day" disabled={saving || draft.days.length >= 30} data-form-change onClick={addDay}><Icon name="plus" />{t("Add training day", "添加训练日")}</button>
    </form>
  </FormSheet>;
}
