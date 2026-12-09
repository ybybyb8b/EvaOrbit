"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { Disclosure } from "@/components/disclosure";
import { FormSheet } from "@/components/form-sheet";
import { useFormPreview } from "@/components/form-preview";
import { useHealthData } from "@/components/health-data-context";
import { useLocale } from "@/components/locale-controller";
import { ChoiceSelect } from "@/components/choice-select";
import { ErrorNotice } from "@/components/error-notice";
import { searchTrainingLibrary, parseTrainingLibraryItem, trainingLibraryNameKey, type TrainingLibraryInput, type TrainingLibraryItem } from "@/lib/training-library";
import { exerciseTarget, exerciseTargetParts, reuseTrainingExercises } from "@/lib/training-session";
import { TRAINING_BODY_PARTS, type TrainingInputSuggestions, type TrainingType } from "@/lib/types";
import { TrainingExercises } from "./training-exercises";
import styles from "./training-library.module.css";

const endpoint = "/api/health/training/library";
const emptyExercise = (): TrainingLibraryInput => ({ kind:"exercise",name:"",exercise:{sets:null,target:"",phase:"training"} });
const emptyCourse = (): TrainingLibraryInput => ({ kind:"course",name:"",course:{trainingType:"mixed",bodyParts:[],durationMinutes:null,teacher:"",notes:"",exercises:[],videos:[]} });
const typeLabels = { mixed:["Mixed","混合"], cardio:["Cardio","有氧"], strength:["Strength","力量"] } as const;
const partLabels = ["Chest","Back","Legs","Shoulders","Arms","Core","Full body","Other"];

function useLibrary(enabled: boolean) {
  const {read} = useHealthData();
  const {english} = useLocale();
  const [state,setState] = useState<{ items:TrainingLibraryItem[]; error:string } | null>(null);
  const [retry,setRetry] = useState(0);
  useEffect(()=>{
    if (!enabled) return;
    const controller = new AbortController();
    void read(endpoint,{signal:controller.signal,cache:"no-store"}).then(async response=>{
      if (!response.ok) throw new Error();
      const items: TrainingLibraryItem[] = await response.json();
      if (!controller.signal.aborted) setState({items,error:""});
    }).catch(()=>{ if (!controller.signal.aborted) setState({items:[],error:english?"Could not load the training library. Check your connection and retry.":"训练库加载失败，检查网络后重试。"}); });
    return ()=>controller.abort();
  },[enabled,read,retry,english]);
  return { items:state?.items ?? [], loading:!state, error:state?.error, retry:()=>{setState(null);setRetry(n=>n+1);} };
}

function LibraryList({ data, kind, setKind, onSelect, onAdd, addDisabled }: {
  data:ReturnType<typeof useLibrary>; kind:TrainingLibraryInput["kind"]; setKind:(kind:TrainingLibraryInput["kind"])=>void;
  onSelect:(item:TrainingLibraryItem)=>void; onAdd?:()=>void; addDisabled?:boolean;
}) {
  const {english} = useLocale();
  const [query,setQuery] = useState("");
  const list = searchTrainingLibrary(data.items,kind,query);
  return <div className="training-workout-picker">
    <div role="group" aria-label={english?"Template type":"模板类型"} className={"training-body-parts "+styles.tabs}>
      <button type="button" className={kind==="exercise"?"active":""} aria-pressed={kind==="exercise"} onClick={()=>{setKind("exercise");setQuery("");}}>{english?"Exercises":"动作"}</button>
      <button type="button" className={kind==="course"?"active":""} aria-pressed={kind==="course"} onClick={()=>{setKind("course");setQuery("");}}>{english?"Courses":"课程"}</button>
    </div>
    <div className={styles.controls}>
      <label className="field"><span>{english?"Search training library":"搜索训练库"}</span><input type="search" placeholder={kind==="exercise"?(english?"Exercise name":"动作名"):(english?"Course or teacher":"课程名或教练")} value={query} onChange={event=>setQuery(event.target.value)} /></label>
      {onAdd&&<button type="button" className="button primary" disabled={addDisabled} onClick={onAdd}>{kind==="exercise"?(english?"New exercise":"新增动作"):(english?"New course":"新增课程")}</button>}
    </div>
    {data.loading ? <p role="status">{english?"Loading…":"正在加载…"}</p>
      : data.error ? <><ErrorNotice>{data.error}</ErrorNotice><button type="button" className="text-button" onClick={data.retry}>{english?"Retry":"重试"}</button></>
      : list.length ? <div className="training-workout-options">{list.map(item=>{
        const summary = item.kind==="exercise"
          ? [item.exercise.sets ? item.exercise.sets+(english?" sets":" 组") : "",item.exercise.target]
          : [item.course.teacher,item.course.durationMinutes ? item.course.durationMinutes+(english?" min":" 分钟") : "",item.course.exercises.length ? item.course.exercises.length+(english?" exercises":" 个动作") : "",item.course.videos.length ? item.course.videos.length+(english?" videos":" 个视频") : ""];
        return <button className="training-log-main" key={item.id} type="button" onClick={()=>onSelect(item)}>
          <span className={styles.itemCopy}><strong>{item.name}</strong>{summary.some(Boolean)&&<small>{summary.filter(Boolean).join(" · ")}</small>}</span>
        </button>;
      })}</div> : <p className="training-plan-hint">{query.trim()?(english?"No matching templates.":"找不到匹配的模板。"):(english?"Nothing saved here yet.":"这里还没有模板。")}</p>}
  </div>;
}

export function TrainingLibraryPicker({onSelect}:{onSelect:(item:TrainingLibraryItem)=>void}) {
  const [opened,setOpened] = useState(false), [kind,setKind] = useState<TrainingLibraryInput["kind"]>("exercise");
  const data = useLibrary(opened);
  const {english} = useLocale();
  const summaryId=useId();
  return <div id={summaryId}><Disclosure title={english?"Pick from training library":"从训练库选"} open={opened} onOpenChange={setOpened}>
    {opened&&<LibraryList data={data} kind={kind} setKind={setKind} onSelect={item=>{ onSelect(item); setOpened(false); requestAnimationFrame(()=>document.getElementById(summaryId)?.querySelector<HTMLElement>(".eo-disclosure-trigger")?.focus()); }} />}
  </Disclosure></div>;
}

export function TrainingLibraryManager({suggestions,onClose}:{suggestions:TrainingInputSuggestions;onClose:()=>void}) {
  const library = useLibrary(true);
  const {read} = useHealthData();
  const preview = useFormPreview();
  const {english} = useLocale();
  const t=(en:string,zh:string)=>english?en:zh;
  const [kind,setKind] = useState<TrainingLibraryInput["kind"]>("exercise");
  const [editing,setEditing] = useState<{ id:number|null; input:TrainingLibraryInput }|null>(null);
  const [error,setError] = useState("");
  const [busy,setBusy] = useState(false);
  const lock=useRef(false);
  const formId = useId();
  const draft = editing?.input;
  const knownKeys = new Set(library.items.map(item=>item.kind+":"+trainingLibraryNameKey(item.name)));
  const historicalExercises=(suggestions.exercisePresets??[]).filter(item=>!knownKeys.has("exercise:"+trainingLibraryNameKey(item.name)));
  const historicalCourses=[...new Map(suggestions.presets.filter(item=>item.course.trim()&&!knownKeys.has("course:"+trainingLibraryNameKey(item.course))).map(item=>[trainingLibraryNameKey(item.course),item])).values()];
  function change(input:TrainingLibraryInput) { setEditing(current=>current?{...current,input}:null); }
  function open(input:TrainingLibraryInput,id:number|null=null) {setError("");setEditing({id,input:structuredClone(input)});}
  async function write(method:"POST"|"PATCH"|"DELETE",id:number|null,input?:TrainingLibraryInput) {
    if (preview || lock.current) return;
    lock.current=true;setBusy(true);setError("");
    try {
      const response = await read(id===null?endpoint:endpoint+"?id="+id,{method,...(input?{headers:{"Content-Type":"application/json"},body:JSON.stringify(input)}:{})});
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || t("Could not save training library changes.","训练库修改未保存。"));
      setEditing(null); library.retry();
    } catch(e) {setError(e instanceof Error?e.message:t("Could not update training library.","训练库修改失败。"));}
    finally {lock.current=false;setBusy(false);}
  }
  function submit(event:FormEvent) {
    event.preventDefault();
    if(!editing) return;
    try { void write(editing.id===null?"POST":"PATCH",editing.id,parseTrainingLibraryItem(editing.input)); }
    catch(e) {setError(e instanceof Error?e.message:t("Check the template fields.","检查模板中填写的内容。"));}
  }
  if (!editing || !draft) return <FormSheet title={t("Training library","训练库")} onClose={onClose}>
    <LibraryList data={library} kind={kind} setKind={setKind} onSelect={item=>open(item,item.id)} addDisabled={preview} onAdd={()=>open(kind==="exercise"?emptyExercise():emptyCourse())} />
    {!preview && !library.loading && !library.error && (kind==="exercise"?historicalExercises.length>0:historicalCourses.length>0) && <Disclosure title={t("Save from training history","从训练历史存入")}>
      <div className="training-workout-options">
        {kind==="exercise" ? historicalExercises.map((item,index)=><button key={index} type="button" className="training-log-main" onClick={()=>open({kind:"exercise",name:item.name,exercise:{sets:item.sets,target:item.target,phase:item.phase}})}>{item.name}</button>)
          : historicalCourses.map(item=><button key={trainingLibraryNameKey(item.course)} type="button" className="training-log-main" onClick={()=>open({kind:"course",name:item.course,course:{trainingType:item.trainingType,teacher:item.teacher,durationMinutes:item.durationMinutes,bodyParts:item.bodyParts,notes:"",exercises:[],videos:[]}})}>{item.course}</button>)}
      </div>
    </Disclosure>}
  </FormSheet>;

  const exercise=draft.kind==="exercise"?draft.exercise:null;
  const course=draft.kind==="course"?draft.course:null;
  const side=exercise?exerciseTargetParts(exercise.target):null;
  const savedExercises=library.items.flatMap(item=>item.kind==="exercise"?[{name:item.name,...item.exercise}]:[]);
  return <FormSheet key={editing.id??"new"} title={editing.id?t("Edit template","编辑模板"):kind==="exercise"?t("New exercise","新增动作"):t("New course","新增课程")} onClose={()=>{setEditing(null);setError("");}} formId={formId} submitLabel={t("Save template","保存模板")} busy={busy} submitDisabled={preview}>
    <form id={formId} className="training-form" onSubmit={submit}>
      <label className="field"><span>{t("Name","名称")}</span><input required maxLength={120} value={draft.name} onChange={event=>change({...draft,name:event.target.value})}/></label>
      {draft.kind==="exercise" && exercise && side && <>
        <label className="field"><span>{t("Sets","组数")}</span><input type="number" min={1} max={50} value={exercise.sets??""} onChange={event=>change({...draft,exercise:{...exercise,sets:event.target.value?Number(event.target.value):null}})} /></label>
        <label className="field"><span>{t("Reps / duration","每组次数 / 时长")}</span><input maxLength={side.side==="unspecified"?120:115} placeholder={t("e.g. 12 reps / 30 sec","例如 12 次 / 30 秒")} value={side.reps} onChange={event=>change({...draft,exercise:{...exercise,target:exerciseTarget(side.side,event.target.value)}})} /></label>
        <label className="field"><span>{t("Side","侧别")}</span><ChoiceSelect value={side.side} onChange={event=>change({...draft,exercise:{...exercise,target:exerciseTarget(event.target.value as typeof side.side,side.reps.slice(0,event.target.value==="unspecified"?120:115))}})}><option value="unspecified">{t("Unspecified","不指定")}</option><option value="single">{t("Single","单侧")}</option><option value="both">{t("Both","双侧")}</option></ChoiceSelect></label>
        <label className="field"><span>{t("Phase","分组")}</span><ChoiceSelect value={exercise.phase??"training"} onChange={event=>change({...draft,exercise:{...exercise,phase:event.target.value==="warmup"?"warmup":"training"}})}><option value="training">{t("Main training","正式训练")}</option><option value="warmup">{t("Warm-up","热身")}</option></ChoiceSelect></label>
      </>}
      {draft.kind==="course" && course && <>
        <label className="field"><span>{t("Minutes","时长（分钟）")}</span><input type="number" min={1} max={1440} value={course.durationMinutes??""} onChange={event=>change({...draft,course:{...course,durationMinutes:event.target.value?Number(event.target.value):null}})} /></label>
        <label className="field"><span>{t("Teacher","教练")}</span><input maxLength={120} value={course.teacher} onChange={event=>change({...draft,course:{...course,teacher:event.target.value}})} /></label>
        <label className="field"><span>{t("Training type","训练类型")}</span><ChoiceSelect value={course.trainingType} onChange={event=>change({...draft,course:{...course,trainingType:event.target.value as TrainingType}})}>{Object.entries(typeLabels).map(([value,labels])=><option key={value} value={value}>{labels[english?0:1]}</option>)}</ChoiceSelect></label>
        <fieldset className="training-body-field"><legend>{t("Training areas","训练部位")}</legend><div className="training-body-parts">{TRAINING_BODY_PARTS.map((part,index)=><button key={part} type="button" data-form-change aria-pressed={course.bodyParts.includes(part)} className={course.bodyParts.includes(part)?"active":""} onClick={()=>change({...draft,course:{...course,bodyParts:course.bodyParts.includes(part)?course.bodyParts.filter(value=>value!==part):[...course.bodyParts,part]}})}>{english?partLabels[index]:part}</button>)}</div></fieldset>
        <div className="field"><div className="training-plan-links-heading"><span>{t("Video links","视频链接")}</span></div>
          {course.videos.map((video,index)=><div className="training-plan-link-row" key={index}><input aria-label={t("Video link ","视频链接 ")+(index+1)} type="url" required maxLength={250} value={video.url} onChange={event=>change({...draft,course:{...course,videos:course.videos.map((value,i)=>i===index?{url:event.target.value}:value)}})} /><button type="button" className="text-button" data-form-change onClick={()=>change({...draft,course:{...course,videos:course.videos.filter((_,i)=>i!==index)}})}>{t("Remove","移除")}</button></div>)}
          <button type="button" className="text-button" data-form-change disabled={course.videos.length>=8} onClick={()=>change({...draft,course:{...course,videos:[...course.videos,{url:""}]}})}>{t("Add video link","添加视频链接")}</button>
        </div>
        {savedExercises.length>0&&<label className="field"><span>{t("Add a saved exercise","添加库里的动作")}</span><ChoiceSelect value="" onChange={event=>{
          if(event.target.value==="")return;
          const chosen=savedExercises[Number(event.target.value)];
          if(!chosen)return;
          const exercises=reuseTrainingExercises(course.exercises.map(item=>({...item,completed:false,completedSets:0})),[chosen]).map(({id,name,sets,target,phase})=>({id,name,sets,target,phase}));
          change({...draft,course:{...course,exercises}});
        }}><option value="">{t("Select an exercise","选择动作")}</option>{savedExercises.map((item,index)=><option key={index} value={index}>{item.name}</option>)}</ChoiceSelect></label>}
        <TrainingExercises items={course.exercises.map(item=>({...item,completed:false,completedSets:0}))} onChange={items=>change({...draft,course:{...course,exercises:items.map(({id,name,sets,target,phase})=>({id,name,sets,target,phase}))}})} />
        <label className="field"><span>{t("Notes","说明")}</span><textarea rows={3} maxLength={2500} value={course.notes} onChange={event=>change({...draft,course:{...course,notes:event.target.value}})} /></label>
      </>}
      {error&&<ErrorNotice>{error}</ErrorNotice>}
      {editing.id!==null&&!preview&&<button type="button" className="danger-text" disabled={busy} onClick={()=>{if(confirm(t("Delete this template? Existing plans and logs will stay unchanged.","删除这个模板？已有计划和记录不会受影响。")))void write("DELETE",editing.id);}}>{t("Delete template","删除模板")}</button>}
    </form>
  </FormSheet>;
}
