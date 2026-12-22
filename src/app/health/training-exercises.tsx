"use client";

import editor from "./training-exercise-editor.module.css";
import { TrainingPickerResults } from "./training-picker-results";
import { Fragment, useRef, useState, type ReactNode } from "react";
import { scrollFormSheetField } from "@/components/form-sheet";
import { Disclosure } from "@/components/disclosure";
import { Icon } from "@/components/icons";
import { useLocale } from "@/components/locale-controller";
import { SuggestedInput, type SuggestionActions } from "@/components/suggested-input";
import type { TrainingExerciseLog, TrainingExercisePreset } from "@/lib/types";
import { adjustTrainingExercise, exerciseTarget, exerciseTargetParts, reuseTrainingExercises, trainingExerciseKey } from "@/lib/training-session";

export function ExerciseBatchChoices({ presets, existing, onAdd, query, emptyText, bounded=false }: {
  presets: (TrainingExercisePreset & {image?:string})[]; existing: TrainingExerciseLog[]; onAdd: (items: TrainingExercisePreset[]) => void; query?: string; emptyText?: string; bounded?: boolean;
}) {
  const {english} = useLocale();
  const [picked, setPicked] = useState<TrainingExercisePreset[]>([]);
  const [phase,setPhase]=useState<"warmup"|"training">("training");
  const [showAll,setShowAll]=useState(false);
  const existingKeys = new Set(existing.map(trainingExerciseKey));
  const capacity = Math.max(0, 30 - existing.length);
  const selected = picked.map(item=>({...item,phase})).filter(item => !existingKeys.has(trainingExerciseKey(item))).slice(0, capacity);
  const selectedKeys = new Set(selected.map(trainingExerciseKey));
  const [localQuery,setLocalQuery] = useState("");
  const search = (query ?? localQuery).normalize("NFKC").trim().toLowerCase();
  const visible = presets.filter(item => (showAll || (item.phase??"training")===phase) && [item.name,item.target].join(" ").normalize("NFKC").toLowerCase().includes(search));
  const full = selected.length >= capacity;
  const footer=presets.length > 0 && <div className="training-exercise-batch-footer">
      <span role="status">{capacity === 0 ? (english?"30 exercises maximum":"已达 30 个动作上限") : (english?`${selected.length} selected · ${capacity - selected.length} slots left`:`已选 ${selected.length} 项 · 还可选 ${capacity - selected.length} 项`)}</span>
      <button type="button" className="button secondary eva-paper-action" disabled={!selected.length} data-form-change onClick={()=>{onAdd(selected);setPicked([]);}}>{english?`Add selected (${selected.length})`:`加入所选（${selected.length}）`}</button>
    </div>;
  return <TrainingPickerResults bounded={bounded} label={english?"Library results":"训练库结果"} footer={footer}>
    {query === undefined && presets.length > 8 && <label className="field"><span>{english?"Search exercises":"搜索动作"}</span><input type="search" value={localQuery} onChange={event=>setLocalQuery(event.target.value)} /></label>}
    {presets.length>0&&<div className={editor.batchDestination}>
      <span>{english?"Add to":"加入到"}</span>
      <div className="segmented segmented-control" role="group" aria-label={english?"Exercise destination":"添加到哪个分组"}>
        {(["warmup","training"] as const).map(destination=><button type="button" key={destination} aria-pressed={phase===destination} className={phase===destination?"active":""} onClick={()=>{setPhase(destination);setPicked([]);}}>{destination==="warmup"?(english?"Warm-up":"热身"):(english?"Main training":"正式训练")}</button>)}
      </div>
      <button type="button" className="text-button" aria-pressed={showAll} onClick={()=>{if(showAll)setPicked([]);setShowAll(value=>!value);}}>{showAll?(english?"Only this group":"仅看本组"):(english?"Show all":"显示全部动作")}</button>
    </div>}
    {visible.length > 0 ? <div className="training-workout-options training-exercise-batch" role="group" aria-label={english?"Choose exercises":"选择动作"}>
      {visible.map(preset => {
        const item={...preset,phase};
        const key = trainingExerciseKey(item);
        const checked = selectedKeys.has(key);
        const added = existingKeys.has(key);
        const secondary = [item.sets ? item.sets+(english?" sets":" 组") : "",item.target].filter(Boolean).join(" · ");
        return <label key={key} className="training-picker-row"><input type="checkbox" checked={added || checked} disabled={added || (!checked && full)} onChange={() => setPicked(checked ? selected.filter(value=>trainingExerciseKey(value)!==key) : [...selected,item])} />{item.image&&<img className={editor.thumb} src={item.image} alt="" />}<span><strong>{item.name}</strong>{(secondary||added)&&<small>{secondary}{secondary&&added?" · ":""}{added?(english?"Already added":"已加入"):""}</small>}</span><Icon name="check" /></label>;
      })}
    </div> : <p className="training-plan-hint">{emptyText ?? (english?"No matching exercises.":"找不到匹配的动作。")}</p>}
  </TrainingPickerResults>;
}

export function TrainingExercises({items,onChange,suggestions=[],suggestionActions,presets=[],previous=[],title,children,headerAction,recording=false,flat=false,libraryOnly=false}:{
  items:TrainingExerciseLog[]; onChange:(items:TrainingExerciseLog[])=>void; suggestions?:string[]; suggestionActions?:SuggestionActions; presets?:TrainingExercisePreset[]; previous?:TrainingExercisePreset[]; title?:string; children?:ReactNode; headerAction?:ReactNode; recording?:boolean; flat?:boolean; libraryOnly?:boolean;
}) {
  const {english}=useLocale();
  const t=(en:string,zh:string)=>english?en:zh;
  const inline=flat||libraryOnly;
  const history=new Map(presets.map(item=>[trainingExerciseKey(item),item]));
  function update(id:string,patch:Partial<TrainingExerciseLog>) {onChange(items.map(item=>item.id===id?adjustTrainingExercise(item,patch):item));}
  const newExercise=useRef<string>(null);
  function add(phase:"warmup"|"training") {
    const id=crypto.randomUUID();
    newExercise.current=id;
    onChange([...items,{id,name:"",phase,sets:null,target:"",completedSets:0,completed:false}]);
  }
  function revealAdded(card:HTMLFieldSetElement|null,id:string) {
    if(!card||newExercise.current!==id)return;
    newExercise.current=null;
    requestAnimationFrame(()=>{
      if(!card.isConnected)return;
      const name=card.querySelector<HTMLInputElement>('input:not([type="checkbox"])');
      if(!name)return;
      const sheet=card.closest<HTMLElement>(".form-sheet-body");
      if(sheet)scrollFormSheetField(sheet,card,true);
      else card.scrollIntoView({block:"nearest"});
      name.focus({preventScroll:true});
    });
  }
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
    const sideSelector=<div className={editor.side}><span>{t("Side","侧别")}</span><div className="training-exercise-side" role="group" aria-label={t(`Exercise ${index+1} side`,`动作 ${index+1} 单／双侧`)}>{(["single","both"] as const).map(side=><button key={side} type="button" className={target.side===side?"active":""} aria-pressed={target.side===side} disabled={target.reps.length>115} data-form-change onClick={()=>update(item.id,{target:exerciseTarget(target.side===side?"unspecified":side,target.reps)})}>{side==="single"?t("Single","单侧"):t("Both","双侧")}</button>)}</div></div>;
    const moveLabel=phase==="warmup"?t("Move to main training","移至正式训练"):t("Move to warm-up","移至热身");
    const moveAction=<button type="button" className={`text-button ${editor.move}`} aria-label={moveLabel} data-form-change onClick={()=>update(item.id,{phase:phase==="warmup"?"training":"warmup"})}>{inline?(phase==="warmup"?t("To main","移到正式"):t("To warm-up","移到热身")):moveLabel}</button>;
    const fields=<div className={`training-exercise-fields-body ${editor.fields}`}>
      <div className={editor.heading}>
        {libraryOnly ? <div className={editor.libraryName}>
          {item.image && <img className={editor.thumb} src={item.image} alt="" />}
          <strong>{item.name}</strong>{moveAction}
        </div> : <div className="field">{flat?<div className={editor.nameLabel}><span>{t("Exercise name","动作名称")}</span>{moveAction}</div>:<span>{t("Exercise name","动作名称")}</span>}<SuggestedInput suggestionLabel={t(`Exercise ${index+1}`,`动作 ${index+1}`)} value={item.name} maxLength={120} required showClearButton={false} suggestions={suggestions} suggestionActions={suggestionActions} onValueChange={name=>update(item.id,{name,...(name!==item.name?{libraryId:undefined,image:undefined}:{})})}/></div>}
        <div className={editor.tools}><button type="button" className="icon-button subtle" data-form-change aria-label={t(`Remove exercise ${index+1}`,`删除动作 ${index+1}`)} onClick={()=>onChange(items.filter(exercise=>exercise.id!==item.id))} data-delete="icon"><Icon name="trash"/></button></div>
      </div>
      {!libraryOnly && item.image && <img className={editor.thumb} src={item.image} alt={t("Exercise reference","动作参考图")} />}
      {lastVisible&&<div className={editor.reuseLine}><small title={lastText}>{t("Last time","上次")} {lastText}</small>{Object.keys(patch).length>0&&<button type="button" className="text-button" data-form-change onClick={()=>update(item.id,patch)}>{t("Reuse","沿用")}</button>}</div>}
      <div className={inline ? `${editor.metrics} ${editor.metricsWithSide}` : recording&&item.sets!==null ? `${editor.metrics} ${editor.metricsWithProgress}` : editor.metrics}>
        <label className="field"><span>{t("Sets","组数")}</span><input type="number" inputMode="numeric" min={1} max={50} step={1} value={item.sets??""} onChange={event=>update(item.id,{sets:event.target.value?Number(event.target.value):null})}/></label>
        <label className="field"><span>{target.side==="single"?t("Reps / time per side","每侧次数／时长"):t("Reps / duration","每组次数 / 时长")}</span><input maxLength={target.side==="unspecified"?120:115} placeholder={t("12 reps or 30 s","12 次或 30 秒")} value={target.reps} onChange={event=>update(item.id,{target:exerciseTarget(target.side,event.target.value)})}/></label>
        {inline&&sideSelector}
        {recording&&item.sets!==null&&<label className={`field ${editor.doneSets}`}><span>{t("Completed sets","实际完成组数")}</span><input type="number" inputMode="numeric" min={0} max={item.sets} value={item.completedSets} onChange={event=>update(item.id,{completedSets:Number(event.target.value)})}/></label>}
      </div>
      {!inline&&<div className={editor.options}>{sideSelector}{moveAction}</div>}
    </div>;
    return <fieldset className={`training-exercise ${editor.card} ${recording&&!flat?"training-exercise-recording":""}`} key={item.id} ref={card=>{revealAdded(card,item.id);}}>
      <legend className="sr-only">{t("Exercise","动作")} {index+1}</legend>
      {recording&&!flat?<Disclosure className={`training-record-adjust ${editor.inlineSummary}`} defaultOpen={!item.name} title={item.name||t("New exercise","新动作")} description={[item.sets?`${item.sets} ${t("sets","组")}`:"",item.target].filter(Boolean).join(" × ")||t("No target set","未设置目标")} leading={completionToggle} trailing={<output>{item.sets===null?(item.completed?t("Done","已完成"):t("Not marked","未标记")):`${item.completedSets} / ${item.sets}`}</output>}>{fields}</Disclosure>:fields}
    </fieldset>;
  }
  return <section className="training-exercises" aria-label={title??t("Exercise plan","动作安排")}>
    <div className="training-plan-links-heading"><span>{title??t("Exercise plan","动作安排")}</span>{headerAction??<small>{t("Optional","可选")}</small>}</div>
    {!items.length&&previous.some(item=>item.name.trim())&&<button type="button" className={`text-button ${editor.reuseAll}`} data-form-change onClick={()=>onChange(reuseTrainingExercises(items,previous))}><Icon name="history"/>{t("Reuse last exercises","沿用上次动作")}<span>{previous.length}</span></button>}
    {(["warmup","training"] as const).map(phase=><Fragment key={phase}>{phase==="training"&&children}{items.some(item=>(item.phase??"training")===phase)&&<div className="training-exercise-group"><h4>{phase==="warmup"?t("Warm-up","热身"):t("Main training","正式训练")}</h4>{items.filter(item=>(item.phase??"training")===phase).map(item=>row(item,phase))}</div>}</Fragment>)}
    {libraryOnly && !items.length && <p className="training-plan-hint">{t("Pick exercises from your training library.","从训练库选动作，再填组数和次数。")}</p>}
    {!libraryOnly && <div className={editor.addActions}>{(["warmup","training"] as const).map(phase=><button type="button" key={phase} className="button secondary eva-paper-action" data-form-change disabled={items.length>=30} onClick={()=>add(phase)}>{phase==="warmup"?t("Add warm-up","添加热身"):t("Add exercise","添加动作")}</button>)}</div>}
  </section>;
}
