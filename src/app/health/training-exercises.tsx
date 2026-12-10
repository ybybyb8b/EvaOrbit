"use client";

import { Fragment, useState, type ReactNode } from "react";
import { Disclosure } from "@/components/disclosure";
import { Icon } from "@/components/icons";
import { useLocale } from "@/components/locale-controller";
import { SuggestedInput, type SuggestionActions } from "@/components/suggested-input";
import type { TrainingExerciseLog, TrainingExercisePreset } from "@/lib/types";
import { adjustTrainingExercise, exerciseTarget, exerciseTargetParts, reuseTrainingExercises, trainingExerciseKey, type ExerciseSide } from "@/lib/training-session";

export function ExerciseBatchChoices({ presets, existing, onAdd, query, emptyText }: {
  presets: TrainingExercisePreset[]; existing: TrainingExerciseLog[]; onAdd: (items: TrainingExercisePreset[]) => void; query?: string; emptyText?: string;
}) {
  const {english} = useLocale();
  const [picked, setPicked] = useState<TrainingExercisePreset[]>([]);
  const existingKeys = new Set(existing.map(trainingExerciseKey));
  const capacity = Math.max(0, 30 - existing.length);
  const selected = picked.filter(item => !existingKeys.has(trainingExerciseKey(item))).slice(0, capacity);
  const selectedKeys = new Set(selected.map(trainingExerciseKey));
  const [localQuery,setLocalQuery] = useState("");
  const search = (query ?? localQuery).normalize("NFKC").trim().toLowerCase();
  const visible = presets.filter(item => [item.name,item.target].join(" ").normalize("NFKC").toLowerCase().includes(search));
  const full = selected.length >= capacity;
  return <>
    {query === undefined && presets.length > 8 && <label className="field"><span>{english?"Search exercises":"搜索动作"}</span><input type="search" value={localQuery} onChange={event=>setLocalQuery(event.target.value)} /></label>}
    {visible.length > 0 ? <div className="training-workout-options training-exercise-batch" role="group" aria-label={english?"Choose exercises":"选择动作"}>
      {visible.map(item => {
        const key = trainingExerciseKey(item);
        const checked = selectedKeys.has(key);
        const added = existingKeys.has(key);
        const secondary = [item.phase === "warmup" ? (english?"Warm-up":"热身") : (english?"Main training":"正式训练"),item.sets ? item.sets+(english?" sets":" 组") : "",item.target].filter(Boolean).join(" · ");
        return <label key={key} className="training-picker-row"><input type="checkbox" checked={added || checked} disabled={added || (!checked && full)} onChange={() => setPicked(checked ? selected.filter(value=>trainingExerciseKey(value)!==key) : [...selected,item])} /><span><strong>{item.name}</strong><small>{secondary}{added ? (english?" · Already added":" · 已加入") : ""}</small></span><Icon name="check" /></label>;
      })}
    </div> : <p className="training-plan-hint">{emptyText ?? (english?"No matching exercises.":"找不到匹配的动作。")}</p>}
    {presets.length > 0 && <div className="training-exercise-batch-footer">
      <span role="status">{capacity === 0 ? (english?"30 exercises maximum":"已达 30 个动作上限") : (english?`${selected.length} selected · ${capacity - selected.length} slots left`:`已选 ${selected.length} 项 · 还可选 ${capacity - selected.length} 项`)}</span>
      <button type="button" className="button secondary eva-paper-action" disabled={!selected.length} data-form-change onClick={()=>{onAdd(selected);setPicked([]);}}>{english?`Add selected (${selected.length})`:`加入所选（${selected.length}）`}</button>
    </div>}
  </>;
}

export function TrainingExercises({ items, onChange, suggestions = [], suggestionActions, presets = [], previous = [], title, children, recording = false, flat = false }: { items: TrainingExerciseLog[]; onChange: (items: TrainingExerciseLog[]) => void; suggestions?: string[]; suggestionActions?: SuggestionActions; presets?: TrainingExercisePreset[]; previous?: TrainingExercisePreset[]; title?: string; children?: ReactNode; recording?: boolean; flat?: boolean }) {
  const { english } = useLocale();
  const t = (en: string, zh: string) => english ? en : zh;
  function update(id: string, patch: Partial<TrainingExerciseLog>) {
    onChange(items.map(item => {
      if (item.id !== id) return item;
      return adjustTrainingExercise(item, patch);
    }));
  }
  const currentNames = new Set(items.map(trainingExerciseKey));
  const available = presets.filter(item => !currentNames.has(trainingExerciseKey(item)));
  const canReuse = previous.some(item => !currentNames.has(trainingExerciseKey(item))) && items.length < 30;
  return <section className="training-exercises" aria-label={title ?? t("Exercise plan", "动作安排")}>
    <div className="training-plan-links-heading"><span>{title ?? t("Exercise plan", "动作安排")}</span><small>{t("Optional", "可选")}</small></div>
    {canReuse && !items.length && <button type="button" className="text-button training-reuse-previous" data-form-change onClick={() => onChange(reuseTrainingExercises(items, previous))}><Icon name="history" /><span><strong>{t("Reuse last exercises", "沿用上次动作")}</strong><small>{previous.map(item => item.name).join(" · ")}</small></span><span className="training-reuse-count">{previous.length}</span></button>}
    {available.length > 0 && items.length < 30 && <Disclosure className="training-exercise-history training-flat-picker" title={t("Add from history", "从历史动作添加")} defaultOpen={!recording}><ExerciseBatchChoices presets={available} existing={items} onAdd={chosen => onChange(reuseTrainingExercises(items,chosen))} /></Disclosure>}
    {!items.length && !flat && <p className="training-plan-hint">{t("Add an exercise once. Next time, its sets, reps and side are ready to reuse.", "动作只需填一次，下次直接沿用组数、次数和单／双侧。")}</p>}
    {(["warmup", "training"] as const).map(phase => <Fragment key={phase}>{phase === "training" && children}{items.some(item => (item.phase ?? "training") === phase) && <div className="training-exercise-group"><h4>{phase === "warmup" ? t("Warm-up", "热身") : t("Main training", "正式训练")}</h4>{items.filter(item => (item.phase ?? "training") === phase).map(item => { const index = items.indexOf(item); const target = exerciseTargetParts(item.target); const fields = <div className="training-exercise-fields-body">
      <div className="training-exercise-name"><div className="field"><span>{t("Exercise name", "动作名称")}</span><SuggestedInput suggestionLabel={t(`Exercise ${index + 1}`, `动作 ${index + 1}`)} value={item.name} maxLength={120} required suggestions={suggestions} suggestionActions={suggestionActions} onValueChange={name => update(item.id, { name })} /></div><button type="button" className="icon-button subtle" data-form-change aria-label={t(`Remove exercise ${index + 1}`, `删除动作 ${index + 1}`)} onClick={() => onChange(items.filter(exercise => exercise.id !== item.id))}><Icon name="close" /></button></div>
      <button type="button" className="text-button training-exercise-move" data-form-change onClick={() => update(item.id, { phase: phase === "warmup" ? "training" : "warmup" })}>{phase === "warmup" ? t("Move to main training", "移至正式训练") : t("Move to warm-up", "移至热身")}</button>
      <div className="training-exercise-target"><label className="field"><span>{t("Sets", "组数")}</span><input type="number" inputMode="numeric" min={1} max={50} step={1} placeholder={t("Optional", "可选")} value={item.sets ?? ""} onChange={event => update(item.id, { sets: event.target.value ? Number(event.target.value) : null })} /></label><label className="field"><span>{target.side === "single" ? t("Reps / time per side", "每侧次数 / 时长") : t("Reps / duration", "每组次数 / 时长")}</span><input maxLength={target.side === "unspecified" ? 120 : 115} placeholder={t("e.g. 12 reps / 30 sec", "如 12 次 / 30 秒")} value={target.reps} onChange={event => update(item.id, { target: exerciseTarget(target.side, event.target.value) })} /></label>
      <div className="field training-exercise-side-field"><span>{t("Side", "侧别")}</span><div className="training-exercise-side" role="group" aria-label={t(`Exercise ${index + 1} side`, `动作 ${index + 1} 单／双侧`)}>{(["single", "both"] as ExerciseSide[]).map(side => <button key={side} type="button" className={target.side === side ? "active" : ""} aria-pressed={target.side === side} disabled={side !== "unspecified" && target.reps.length > 115} data-form-change onClick={() => update(item.id, { target: exerciseTarget(target.side === side ? "unspecified" : side, target.reps) })}>{side === "single" ? t("Single", "单侧") : t("Both", "双侧")}</button>)}</div></div></div>
      {recording && item.sets !== null && <label className="field"><span>{t("Completed sets", "实际完成组数")}</span><input type="number" inputMode="numeric" min={0} max={item.sets} value={item.completedSets} onChange={event => update(item.id, { completedSets: Number(event.target.value) })} /></label>}
      </div>; const completionToggle = <label className="training-record-toggle"><input type="checkbox" checked={item.completed} aria-label={t(`Complete ${item.name || `exercise ${index + 1}`}`, `完成${item.name || `动作 ${index + 1}`}`)} onChange={event => update(item.id, { completed: event.target.checked, completedSets: event.target.checked ? item.sets ?? 0 : 0 })} /></label>; return <fieldset className={flat ? "training-exercise training-exercise-flat" : recording ? "training-exercise training-exercise-recording" : "training-exercise"} key={item.id}>
      <legend className="sr-only">{t("Exercise", "动作")} {index + 1}</legend>
      {recording && flat ? <div className="training-exercise-flat-row">{completionToggle}{fields}</div> : recording ? <Disclosure className="training-record-adjust" defaultOpen={!item.name} title={item.name || t("New exercise", "新动作")} description={[item.sets ? `${item.sets} ${t("sets", "组")}` : "", item.target].filter(Boolean).join(" × ") || t("No target set", "未设置目标")}
        leading={completionToggle}
        trailing={<output>{item.sets === null ? item.completed ? t("Done", "已完成") : t("Not marked", "未标记") : `${item.completedSets} / ${item.sets}`}</output>}>
        {fields}
      </Disclosure> : fields}
    </fieldset>; })}</div>}</Fragment>)}
    <div className="training-exercise-add-actions">{(["warmup", "training"] as const).map(phase => <button type="button" key={phase} className="text-button training-plan-add-link" disabled={items.length >= 30} data-form-change onClick={() => onChange([...items, { id: crypto.randomUUID(), name: "", phase, sets: null, target: "", completedSets: 0, completed: false }])}><Icon name="plus" />{phase === "warmup" ? t("Add warm-up", "添加热身动作") : t("Add training exercise", "添加训练动作")}</button>)}</div>
  </section>;
}
