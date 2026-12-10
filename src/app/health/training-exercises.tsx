"use client";

import editor from "./training-exercise-editor.module.css";
import { Fragment, useState, type ReactNode } from "react";
import { Disclosure } from "@/components/disclosure";
import { Icon } from "@/components/icons";
import { useLocale } from "@/components/locale-controller";
import { SuggestedInput, type SuggestionActions } from "@/components/suggested-input";
import type { TrainingExerciseLog, TrainingExercisePreset } from "@/lib/types";
import { adjustTrainingExercise, exerciseTarget, exerciseTargetParts, reuseTrainingExercises, trainingExerciseKey } from "@/lib/training-session";

export function ExerciseBatchChoices({ presets, existing, onAdd, query, emptyText }: {
  presets: (TrainingExercisePreset & {image?:string})[]; existing: TrainingExerciseLog[]; onAdd: (items: TrainingExercisePreset[]) => void; query?: string; emptyText?: string;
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
        const secondary = [item.sets ? item.sets+(english?" sets":" 组") : "",item.target].filter(Boolean).join(" · ");
        return <label key={key} className="training-picker-row"><input type="checkbox" checked={added || checked} disabled={added || (!checked && full)} onChange={() => setPicked(checked ? selected.filter(value=>trainingExerciseKey(value)!==key) : [...selected,item])} />{item.image&&<img className={editor.thumb} src={item.image} alt="" />}<span><strong>{item.name}</strong>{(secondary||added)&&<small>{secondary}{secondary&&added?" · ":""}{added?(english?"Already added":"已加入"):""}</small>}</span><Icon name="check" /></label>;
      })}
    </div> : <p className="training-plan-hint">{emptyText ?? (english?"No matching exercises.":"找不到匹配的动作。")}</p>}
    {presets.length > 0 && <div className="training-exercise-batch-footer">
      <span role="status">{capacity === 0 ? (english?"30 exercises maximum":"已达 30 个动作上限") : (english?`${selected.length} selected · ${capacity - selected.length} slots left`:`已选 ${selected.length} 项 · 还可选 ${capacity - selected.length} 项`)}</span>
      <button type="button" className="button secondary eva-paper-action" disabled={!selected.length} data-form-change onClick={()=>{onAdd(selected.map(({name,sets,target,phase})=>({name,sets,target,phase})));setPicked([]);}}>{english?`Add selected (${selected.length})`:`加入所选（${selected.length}）`}</button>
    </div>}
  </>;
}

export function TrainingExercises({items,onChange,suggestions=[],suggestionActions,presets=[],previous=[],title,children,recording=false,flat=false}:{
  items:TrainingExerciseLog[]; onChange:(items:TrainingExerciseLog[])=>void; suggestions?:string[]; suggestionActions?:SuggestionActions; presets?:TrainingExercisePreset[]; previous?:TrainingExercisePreset[]; title?:string; children?:ReactNode; recording?:boolean; flat?:boolean;
}) {
  const {english}=useLocale();
  const t=(en:string,zh:string)=>english?en:zh;
  const history=new Map(presets.map(item=>[trainingExerciseKey(item),item]));
  function update(id:string,patch:Partial<TrainingExerciseLog>) {onChange(items.map(item=>item.id===id?adjustTrainingExercise(item,patch):item));}
  function add(phase:"warmup"|"training") {onChange([...items,{id:crypto.randomUUID(),name:"",phase,sets:null,target:"",completedSets:0,completed:false}]);}
  function row(item:TrainingExerciseLog,phase:"warmup"|"training") {
    const index=items.indexOf(item);
    const target=exerciseTargetParts(item.target);
    const last=history.get(trainingExerciseKey(item));
    const lastTarget=last?exerciseTargetParts(last.target):null;
    const patch:Partial<TrainingExerciseLog>={};
    if(last&&item.sets===null&&last.sets!==null)patch.sets=last.sets;
    if(lastTarget&&!target.reps.trim()&&(lastTarget.reps||target.side==="unspecified"&&lastTarget.side!=="unspecified")) {
      patch.target=exerciseTarget(target.side==="unspecified"?lastTarget.side:target.side,lastTarget.reps);
    }
    const lastText=last&&lastTarget?[last.sets!==null?t(`${last.sets} sets`,`${last.sets} 组`):"",lastTarget.side==="single"?t(`per side ${lastTarget.reps}`,`每侧 ${lastTarget.reps}`):lastTarget.side==="both"?t(`both sides ${lastTarget.reps}`,`双侧 ${lastTarget.reps}`):lastTarget.reps].filter(Boolean).join(" × "):"";
    const lastVisible=lastText && (last?.sets!==item.sets||last?.target!==item.target);
    const completionToggle=<label className={`training-record-toggle ${editor.done}`}><input type="checkbox" checked={item.completed} aria-label={t(`Complete ${item.name || `exercise ${index+1}`}`,`完成${item.name||`动作 ${index+1}`}`)} onChange={event=>update(item.id,{completed:event.target.checked,completedSets:event.target.checked?item.sets??0:0})}/></label>;
    const fields=<div className={`training-exercise-fields-body ${editor.fields}`}>
      <div className={editor.heading}>
        <div className="field"><span>{t("Exercise name","动作名称")}</span><SuggestedInput suggestionLabel={t(`Exercise ${index+1}`,`动作 ${index+1}`)} value={item.name} maxLength={120} required suggestions={suggestions} suggestionActions={suggestionActions} onValueChange={name=>update(item.id,{name})}/></div>
        <div className={editor.tools}>{recording&&flat&&completionToggle}<button type="button" className="icon-button subtle" data-form-change aria-label={t(`Remove exercise ${index+1}`,`删除动作 ${index+1}`)} onClick={()=>onChange(items.filter(exercise=>exercise.id!==item.id))}><Icon name="close"/></button></div>
      </div>
      {lastVisible&&<div className={editor.reuseLine}><small title={lastText}>{t("Last time","上次")} {lastText}</small>{Object.keys(patch).length>0&&<button type="button" className="text-button" data-form-change onClick={()=>update(item.id,patch)}>{t("Reuse","沿用")}</button>}</div>}
      <div className={editor.metrics}>
        <label className="field"><span>{t("Sets","组数")}</span><input type="number" inputMode="numeric" min={1} max={50} step={1} value={item.sets??""} onChange={event=>update(item.id,{sets:event.target.value?Number(event.target.value):null})}/></label>
        <label className="field"><span>{target.side==="single"?t("Reps / time per side","每侧次数／时长"):t("Reps / duration","每组次数 / 时长")}</span><input maxLength={target.side==="unspecified"?120:115} placeholder={t("12 reps or 30 s","12 次或 30 秒")} value={target.reps} onChange={event=>update(item.id,{target:exerciseTarget(target.side,event.target.value)})}/></label>
      </div>
      <div className={editor.options}>
        <div className={editor.side}><span>{t("Side","侧别")}</span><div className="training-exercise-side" role="group" aria-label={t(`Exercise ${index+1} side`,`动作 ${index+1} 单／双侧`)}>{(["single","both"] as const).map(side=><button key={side} type="button" className={target.side===side?"active":""} aria-pressed={target.side===side} disabled={target.reps.length>115} data-form-change onClick={()=>update(item.id,{target:exerciseTarget(target.side===side?"unspecified":side,target.reps)})}>{side==="single"?t("Single","单侧"):t("Both","双侧")}</button>)}</div></div>
        {recording&&item.sets!==null&&<label className={`field ${editor.doneSets}`}><span>{t("Completed sets","实际完成组数")}</span><input type="number" inputMode="numeric" min={0} max={item.sets} value={item.completedSets} onChange={event=>update(item.id,{completedSets:Number(event.target.value)})}/></label>}
        <button type="button" className={`text-button ${editor.move}`} data-form-change onClick={()=>update(item.id,{phase:phase==="warmup"?"training":"warmup"})}>{phase==="warmup"?t("Move to main training","移至正式训练"):t("Move to warm-up","移至热身")}</button>
      </div>
    </div>;
    return <fieldset className={`training-exercise ${editor.card} ${recording&&!flat?"training-exercise-recording":""}`} key={item.id}>
      <legend className="sr-only">{t("Exercise","动作")} {index+1}</legend>
      {recording&&!flat?<Disclosure className="training-record-adjust" defaultOpen={!item.name} title={item.name||t("New exercise","新动作")} description={[item.sets?`${item.sets} ${t("sets","组")}`:"",item.target].filter(Boolean).join(" × ")||t("No target set","未设置目标")} leading={completionToggle} trailing={<output>{item.sets===null?(item.completed?t("Done","已完成"):t("Not marked","未标记")):`${item.completedSets} / ${item.sets}`}</output>}>{fields}</Disclosure>:fields}
    </fieldset>;
  }
  return <section className="training-exercises" aria-label={title??t("Exercise plan","动作安排")}>
    <div className="training-plan-links-heading"><span>{title??t("Exercise plan","动作安排")}</span><small>{t("Optional","可选")}</small></div>
    {!items.length&&previous.some(item=>item.name.trim())&&<button type="button" className={`text-button ${editor.reuseAll}`} data-form-change onClick={()=>onChange(reuseTrainingExercises(items,previous))}><Icon name="history"/>{t("Reuse last exercises","沿用上次动作")}<span>{previous.length}</span></button>}
    {(["warmup","training"] as const).map(phase=><Fragment key={phase}>{phase==="training"&&children}{items.some(item=>(item.phase??"training")===phase)&&<div className="training-exercise-group"><h4>{phase==="warmup"?t("Warm-up","热身"):t("Main training","正式训练")}</h4>{items.filter(item=>(item.phase??"training")===phase).map(item=>row(item,phase))}</div>}</Fragment>)}
    <div className={editor.addActions}>{(["warmup","training"] as const).map(phase=><button type="button" key={phase} className="button secondary eva-paper-action" data-form-change disabled={items.length>=30} onClick={()=>add(phase)}>{phase==="warmup"?t("Add warm-up","添加热身"):t("Add exercise","添加动作")}</button>)}</div>
  </section>;
}
