"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { Disclosure } from "@/components/disclosure";
import { FormSheet } from "@/components/form-sheet";
import { useFormPreview } from "@/components/form-preview";
import { useHealthData } from "@/components/health-data-context";
import { useLocale } from "@/components/locale-controller";
import { ChoiceSelect } from "@/components/choice-select";
import { ErrorNotice } from "@/components/error-notice";
import { searchTrainingLibrary, parseTrainingLibraryItem, trainingCourseFromLog, trainingLibraryNameKey, libraryVideos, type LibraryVideo, type TrainingLibraryInput, type TrainingLibraryItem } from "@/lib/training-library";
import { reuseTrainingExercises } from "@/lib/training-session";
import { TRAINING_BODY_PARTS, type TrainingInputSuggestions, type TrainingExerciseLog, type TrainingExercisePreset, type TrainingLog, type TrainingType, type TrainingVideoRef } from "@/lib/types";
import { dateInEvaOrbit } from "@/lib/time";
import { TrainingVideoField } from "./training-video-field";
import { TrainingVideoList } from "./training-video-picker";
import { ExerciseBatchChoices, TrainingExercises } from "./training-exercises";
import styles from "./training-library.module.css";

const endpoint = "/api/health/training/library";
type LibraryKind = TrainingLibraryInput["kind"] | "video";
function actionChoice(item:Extract<TrainingLibraryItem,{kind:"exercise"}>) {
  return {name:item.name,sets:null,target:"",image:item.exercise.image};
}
async function readExerciseImage(file:File) {
  if(!/^image\/(jpeg|png|webp)$/.test(file.type)||file.size>12*1024*1024)throw Error("Unsupported image");
  const image=await createImageBitmap(file);
  try {
    const canvas=document.createElement("canvas");
    const draw=canvas.getContext("2d");
    if(!draw)throw Error("Image unavailable");
    const scale=Math.min(1,720/Math.max(image.width,image.height));
    canvas.width=Math.max(1,Math.round(image.width*scale));
    canvas.height=Math.max(1,Math.round(image.height*scale));
    for(const quality of [.82,.65,.48,.32]) {
      draw.fillStyle="#fff";draw.fillRect(0,0,canvas.width,canvas.height);
      draw.drawImage(image,0,0,canvas.width,canvas.height);
      const result=canvas.toDataURL("image/jpeg",quality);
      if(result.length<=120000)return result;
    }
    throw Error("Image too large");
  } finally { image.close(); }
}
const emptyExercise = (): TrainingLibraryInput => ({ kind:"exercise",name:"",exercise:{sets:null,target:"",phase:"training"} });
const emptyCourse = (): Extract<TrainingLibraryInput,{kind:"course"}> => ({ kind:"course",name:"",course:{trainingType:null,bodyParts:[],durationMinutes:null,teacher:"",notes:"",exercises:[],videos:[]} });
function videoEntry(video?:LibraryVideo):Extract<TrainingLibraryInput,{kind:"course"}> {
  const item=emptyCourse();
  return {...item,name:video?.title.slice(0,120)??"",course:{...item.course,teacher:video?.teacher??"",videoEntry:true,regularTeacher:Boolean(video?.group),videos:[{url:video?.url??""}]}};
}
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

function LibraryList({ data, kind, setKind, onSelect, onAdd, addDisabled, batch, hideLegacy = false, existingVideos, onVideos, onVideoEdit }: {
  data:ReturnType<typeof useLibrary>; kind:LibraryKind; setKind:(kind:LibraryKind)=>void;
  onSelect:(item:TrainingLibraryItem)=>void; onAdd?:()=>void; addDisabled?:boolean;
  batch?: { existing: TrainingExerciseLog[]; onAdd: (items: TrainingExercisePreset[])=>void }; hideLegacy?:boolean; existingVideos?:TrainingVideoRef[]; onVideos?:(items:TrainingVideoRef[])=>void; onVideoEdit?:(video:LibraryVideo)=>void;
}) {
  const {english} = useLocale();
  const [query,setQuery] = useState("");
  const list = kind==="video" ? [] : searchTrainingLibrary(data.items,kind,query).filter(item=>item.kind!=="course"||!item.course.videoEntry);
  const hasLegacy = !hideLegacy && (kind==="course" || data.items.some(item=>item.kind==="course"&&!item.course.videoEntry));
  return <div className={`training-workout-picker vintage-recessed-fields ${styles.picker}`}>
    <div role="group" aria-label={english ? "Template type" : "模板类型"} className={`segmented segmented-control ${styles.categoryTabs}`}>
      <button type="button" className={kind==="exercise"?"active":""} aria-pressed={kind==="exercise"} onClick={()=>{setKind("exercise");setQuery("");}}>{english?"Exercises":"动作"}</button>
      <button type="button" className={kind==="video"?"active":""} aria-pressed={kind==="video"} onClick={()=>{setKind("video");setQuery("");}}>{english?"Videos":"视频"}</button>
      {hasLegacy&&<button type="button" className={kind==="course"?"active":""} aria-pressed={kind==="course"} onClick={()=>{setKind("course");setQuery("");}}>{english?"Legacy courses":"旧课程"}</button>}
    </div>
    <div className={styles.controls}>
      <label className="field"><span>{english?"Search training library":"搜索训练库"}</span><input type="search" placeholder={kind==="exercise"?(english?"Exercise name":"动作名"):kind==="video"?(english?"Video or teacher":"视频名或老师"):(english?"Course or teacher":"课程名或教练")} value={query} onChange={event=>setQuery(event.target.value)} /></label>
      {onAdd&&<button type="button" className="button primary" disabled={addDisabled} onClick={onAdd}>{kind==="exercise"?(english?"New exercise":"新增动作"):kind==="video"?(english?"New video":"新增视频"):(english?"New course":"新增课程")}</button>}
    </div>
    {data.loading ? <p role="status">{english?"Loading…":"正在加载…"}</p>
      : data.error ? <><ErrorNotice>{data.error}</ErrorNotice><button type="button" className="text-button" onClick={data.retry}>{english?"Retry":"重试"}</button></>
      : kind==="video" ? <TrainingVideoList videos={libraryVideos(data.items)} query={query} existing={existingVideos} onAdd={onVideos} onEdit={onVideoEdit} />
      : batch && kind === "exercise" ? <ExerciseBatchChoices presets={data.items.flatMap(item=>item.kind === "exercise" ? [actionChoice(item)] : [])} existing={batch.existing} query={query} onAdd={batch.onAdd} emptyText={query.trim()?undefined:english?"Nothing saved here yet.":"这里还没有模板。"} />
      : list.length ? <div className="training-workout-options">{list.map(item=>{
        const summary = item.kind==="exercise"
          ? []
          : [item.course.teacher,item.course.durationMinutes ? item.course.durationMinutes+(english?" min":" 分钟") : "",item.course.exercises.length ? item.course.exercises.length+(english?" exercises":" 个动作") : "",item.course.videos.length ? item.course.videos.length+(english?" videos":" 个视频") : ""];
        return <button className={batch?"training-picker-row":"training-log-main"} key={item.id} type="button" onClick={()=>onSelect(item)}>
          {item.kind==="exercise"&&item.exercise.image&&<img className={styles.thumbnail} src={item.exercise.image} alt="" />}
          <span className={styles.itemCopy}><strong>{item.name}</strong>{summary.some(Boolean)&&<small>{summary.filter(Boolean).join(" · ")}</small>}</span>
        </button>;
      })}</div> : <p className="training-plan-hint">{query.trim()?(english?"No matching templates.":"找不到匹配的模板。"):(english?"Nothing saved here yet.":"这里还没有模板。")}</p>}
  </div>;
}

export function TrainingLibraryPicker({onSelect, exercises, onExercises, videos, onVideos, hideLegacy=false}:{onSelect:(item:Extract<TrainingLibraryItem,{kind:"course"}>)=>void; exercises:TrainingExerciseLog[]; onExercises:(items:TrainingExercisePreset[])=>void; videos:TrainingVideoRef[]; onVideos:(items:TrainingVideoRef[])=>void; hideLegacy?:boolean}) {
  const [opened,setOpened] = useState(false), [kind,setKind] = useState<LibraryKind>("exercise");
  const data = useLibrary(opened);
  const {english} = useLocale();
  const summaryId=useId();
  function close() { setOpened(false); requestAnimationFrame(()=>document.getElementById(summaryId)?.querySelector<HTMLElement>(".eo-disclosure-trigger")?.focus()); }
  return <div id={summaryId}><Disclosure className="training-flat-picker" title={english?"Pick from training library":"从训练库选"} open={opened} onOpenChange={setOpened}>
    {opened&&<LibraryList data={data} hideLegacy={hideLegacy} existingVideos={videos} onVideos={items=>{onVideos(items);close();}} kind={kind} setKind={setKind} onSelect={item=>{if(item.kind==="course"){onSelect(item);close();}}} batch={{existing:exercises,onAdd:items=>{onExercises(items);close();}}} />}
  </Disclosure></div>;
}

export function TrainingLibraryManager({suggestions,history=[]}:{suggestions:TrainingInputSuggestions;history?:TrainingLog[]}) {
  const library = useLibrary(true);
  const {read} = useHealthData();
  const preview = useFormPreview();
  const {english} = useLocale();
  const t=(en:string,zh:string)=>english?en:zh;
  const [kind,setKind] = useState<LibraryKind>("exercise");
  const [editing,setEditing] = useState<{ id:number|null; input:TrainingLibraryInput }|null>(null);
  const [error,setError] = useState("");
  const [busy,setBusy] = useState(false);
  const [imageBusy,setImageBusy] = useState(false);
  const [imageExpanded,setImageExpanded] = useState(false);
  const imageRequest=useRef(0);
  const lock=useRef(false);
  const formId = useId();
  const draft = editing?.input;
  const knownKeys = new Set(library.items.filter(item=>item.kind!=="course"||!item.course.videoEntry).map(item=>item.kind+":"+trainingLibraryNameKey(item.name)));
  const historicalExercises=[...new Map((suggestions.exercisePresets??[]).filter(item=>!knownKeys.has("exercise:"+trainingLibraryNameKey(item.name))).map(item=>[trainingLibraryNameKey(item.name),item])).values()];
  const hiddenCourses = new Set(suggestions.exclusions?.filter(item=>item.kind==="course").map(item=>trainingLibraryNameKey(item.value)));
  const historicalCourses = history.filter(item=>{
    const name=trainingLibraryNameKey(item.course);
    return name && item.course.trim().length<=120 && !item.workoutDeleted && !knownKeys.has("course:"+name) && !hiddenCourses.has(name);
  });
  function changeCourse(transform: (course: Extract<TrainingLibraryInput,{kind:"course"}>["course"])=>Extract<TrainingLibraryInput,{kind:"course"}>["course"]) {
    setEditing(current=>current?.input.kind==="course" ? {...current,input:{...current.input,course:transform(current.input.course)}} : current);
  }
  function change(input:TrainingLibraryInput) { setEditing(current=>current?{...current,input}:null); }
  function open(input:TrainingLibraryInput,id:number|null=null) {imageRequest.current++;setImageBusy(false);setImageExpanded(false);setError("");setEditing({id,input:structuredClone(input)});}
  function openVideo(video:LibraryVideo) {
    const saved=library.items.find(item=>item.id===video.entryId);
    if(saved)open(saved,saved.id);else open(videoEntry(video));
  }
  async function pickImage(file?:File) {
    if(!file)return;
    const request=++imageRequest.current;
    setImageBusy(true);setError("");
    try{const image=await readExerciseImage(file);if(request===imageRequest.current)setEditing(current=>current?.input.kind==="exercise"?{...current,input:{...current.input,exercise:{...current.input.exercise,image}}}:current);}
    catch{if(request===imageRequest.current)setError(t("Use a JPG, PNG or WebP photo under 12 MB.","请选择 12 MB 以内的 JPG、PNG 或 WebP 图片。"));}
    finally{if(request===imageRequest.current)setImageBusy(false);}
  }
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
    if(!editing||imageBusy) return;
    try { void write(editing.id===null?"POST":"PATCH",editing.id,parseTrainingLibraryItem(editing.input.kind==="course" ? {...editing.input,course:{...editing.input.course,videos:editing.input.course.videos.filter(video=>video.url.trim()).map(({url,title,teacher})=>({url,...(title?.trim()?{title}:{}),...(teacher?.trim()?{teacher}:{})}))}} : editing.input)); }
    catch(e) {setError(e instanceof Error?e.message:t("Check the template fields.","检查模板中填写的内容。"));}
  }
  const management = <section className={`health-section vintage-recessed-fields ${styles.management}`} aria-label={t("Training library templates","训练库模板")}>
    <LibraryList data={library} kind={kind} setKind={setKind} onSelect={item=>open(item,item.id)} onVideoEdit={openVideo} addDisabled={preview} onAdd={kind==="course"?undefined:()=>open(kind==="exercise"?emptyExercise():videoEntry())} />
    {!preview && !library.loading && !library.error && (kind==="exercise"?historicalExercises.length>0:kind==="course"&&historicalCourses.length>0) && <Disclosure className="training-flat-picker" title={t("Save from training history","从训练历史存入")}>
      <div className="training-workout-options">
        {kind==="exercise" ? historicalExercises.map((item,index)=><button key={index} type="button" className="training-picker-row" onClick={()=>open({kind:"exercise",name:item.name,exercise:{sets:null,target:""}})}>{item.name}</button>)
          : historicalCourses.map(item=><button key={item.id} type="button" className="training-picker-row" onClick={()=>open(trainingCourseFromLog(item))}><span className={styles.itemCopy}><strong>{item.course}</strong><small>{[dateInEvaOrbit(new Date(item.occurredAt)),item.teacher,item.durationMinutes ? t(`${item.durationMinutes} min`,`${item.durationMinutes} 分钟`) : ""].filter(Boolean).join(" · ")}</small></span></button>)}
      </div>
    </Disclosure>}
  </section>;
  if (!editing || !draft) return <>{management}</>;

  const exercise=draft.kind==="exercise"?draft.exercise:null;
  const course=draft.kind==="course"?draft.course:null;
  const isVideo=Boolean(course?.videoEntry);
  const courseExercises=course?.exercises.map(item=>({...item,completed:false,completedSets:0})) ?? [];
  const savedExercises=library.items.flatMap(item=>item.kind==="exercise"?[actionChoice(item)]:[]);
  return <>{management}<FormSheet key={editing.id??"new"} title={isVideo?(editing.id?t("Edit video","编辑视频"):t("New video","新增视频")):editing.id?t("Edit template","编辑模板"):draft.kind==="exercise"?t("New exercise","新增动作"):t("New course","新增课程")} onClose={()=>{imageRequest.current++;setImageBusy(false);setEditing(null);setError("");}} formId={formId} submitLabel={t("Save template","保存模板")} busy={busy} submitDisabled={preview||imageBusy}>
    <form id={formId} className="training-form vintage-recessed-fields" onSubmit={submit}>
      <label className="field"><span>{t("Name","名称")}</span><input required maxLength={120} value={draft.name} onChange={event=>change({...draft,name:event.target.value})}/></label>
      {draft.kind==="exercise" && exercise && <div className={styles.imageReference}>
        <label className="field"><span>{t("Reference photo · Optional","参考图 · 可选")}</span><input type="file" accept="image/jpeg,image/png,image/webp" disabled={imageBusy||preview} onChange={event=>{void pickImage(event.target.files?.[0]);event.target.value="";}} /></label>
        {imageBusy&&<small role="status">{t("Preparing photo…","正在处理图片…")}</small>}
        {exercise.image && <><button type="button" aria-expanded={imageExpanded} aria-label={imageExpanded?t("Shrink reference photo","缩小参考图"):t("Enlarge reference photo","放大参考图")} onClick={()=>setImageExpanded(v=>!v)}><img src={exercise.image} alt={draft.name||t("Exercise reference","动作参考图")}/></button><button type="button" className="text-button" data-form-change onClick={()=>{setImageExpanded(false);change({...draft,exercise:{...exercise,image:undefined}});}}>{t("Remove photo","移除参考图")}</button></>}
      </div>}
      {draft.kind==="course" && course && isVideo && <>
        <TrainingVideoField url={course.videos[0]?.url ?? ""} title={course.videos[0]?.title} label={t("Video link","视频链接")}
          onChange={(url,title)=>setEditing(current=>current?.input.kind==="course"?{...current,input:{...current.input,name:current.input.name||title?.slice(0,120)||"",course:{...current.input.course,videos:[{url,title:title??(current.input.course.videos[0]?.url===url?current.input.course.videos[0]?.title:undefined)}]}}}:current)}
          onResolved={(source,title)=>setEditing(current=>current?.input.kind==="course"&&current.input.course.videos[0]?.url===source&&!current.input.course.videos[0]?.title?{...current,input:{...current.input,name:current.input.name||title.slice(0,120),course:{...current.input.course,videos:[{url:source,title}]}}}:current)} />
        <label className="field"><span>{t("Teacher · Optional","老师 · 可选")}</span><input maxLength={120} value={course.teacher} onChange={event=>changeCourse(value=>({...value,teacher:event.target.value}))} /></label>
        <label className="training-exercise-check"><input type="checkbox" disabled={!course.teacher.trim()} checked={Boolean(course.teacher.trim()&&course.regularTeacher)} onChange={event=>changeCourse(value=>({...value,regularTeacher:event.target.checked}))}/>{t("Group under a regular teacher","归到常用老师")}</label>
      </>}
      {draft.kind==="course" && course && !isVideo && <>
        <label className="field"><span>{t("Minutes","时长（分钟）")}</span><input type="number" min={1} max={1440} value={course.durationMinutes??""} onChange={event=>change({...draft,course:{...course,durationMinutes:event.target.value?Number(event.target.value):null}})} /></label>
        <label className="field"><span>{t("Teacher","教练")}</span><input maxLength={120} value={course.teacher} onChange={event=>change({...draft,course:{...course,teacher:event.target.value}})} /></label>
        <label className="field"><span>{t("Training type · Optional","训练类型 · 可选")}</span><ChoiceSelect value={course.trainingType ?? ""} onChange={event=>change({...draft,course:{...course,trainingType:(event.target.value || null) as TrainingType | null}})}><option value="">{t("Unspecified","不指定")}</option>{Object.entries(typeLabels).map(([value,labels])=><option key={value} value={value}>{labels[english?0:1]}</option>)}</ChoiceSelect></label>
        <fieldset className="training-body-field"><legend>{t("Training areas","训练部位")}</legend><div className="training-body-parts">{TRAINING_BODY_PARTS.map((part,index)=><button key={part} type="button" data-form-change aria-pressed={course.bodyParts.includes(part)} className={course.bodyParts.includes(part)?"active":""} onClick={()=>change({...draft,course:{...course,bodyParts:course.bodyParts.includes(part)?course.bodyParts.filter(value=>value!==part):[...course.bodyParts,part]}})}>{english?partLabels[index]:part}</button>)}</div></fieldset>
        <section className="training-exercises" aria-label={t("Course exercises","课程动作")}>
          {savedExercises.length>0&&<Disclosure className="training-flat-picker training-exercise-history" title={t("Add saved exercises","添加库里的动作")}><ExerciseBatchChoices presets={savedExercises} existing={courseExercises} onAdd={chosen=>changeCourse(value=>({...value,exercises:reuseTrainingExercises(value.exercises.map(item=>({...item,completed:false,completedSets:0})),chosen).map(({id,name,sets,target,phase})=>({id,name,sets,target,phase}))}))} /></Disclosure>}
          <TrainingExercises presets={suggestions.exercisePresets ?? []} items={courseExercises} onChange={items=>changeCourse(value=>({...value,exercises:items.map(({id,name,sets,target,phase})=>({id,name,sets,target,phase}))}))} />
        </section>
        <div className="field"><div className="training-plan-links-heading"><span>{t("Video links","视频链接")}</span><small>{t("Optional","可选")}</small></div>
          {course.videos.map((video,index)=><div className="training-plan-link-row" key={index}>
            <TrainingVideoField url={video.url} title={video.title} label={t("Video link ","视频链接 ")+(index+1)}
              onChange={(url,title)=>changeCourse(value=>({...value,videos:value.videos.map((row,i)=>i===index?{url,title:title ?? (url ? row.title : undefined)}:row)}))}
              onResolved={(source,title)=>changeCourse(value=>({...value,videos:value.videos.map(row=>row.url===source&&!row.title?{...row,title}:row)}))} />
            <button type="button" className="text-button" data-form-change aria-label={t("Remove video link ","删除视频链接 ")+(index+1)} onClick={()=>changeCourse(value=>({...value,videos:value.videos.filter((_,i)=>i!==index)}))}>{t("Remove","移除")}</button></div>)}
          <button type="button" className="text-button" data-form-change disabled={course.videos.length>=8} onClick={()=>changeCourse(value=>({...value,videos:[...value.videos,{url:""}]}))}>{t("Add video link","添加视频链接")}</button>
        </div>
        <label className="field"><span>{t("Notes","说明")}</span>{course.notes.length>2500&&<small>{t("Shorten copied notes to 2,500 characters before saving.","历史说明超过 2500 字，请删减后保存。")}</small>}<textarea rows={3} maxLength={2500} value={course.notes} onChange={event=>change({...draft,course:{...course,notes:event.target.value}})} /></label>
      </>}
      {error&&<ErrorNotice>{error}</ErrorNotice>}
      {editing.id!==null&&!preview&&<button type="button" className="danger-text" disabled={busy} onClick={()=>{if(confirm(t("Delete this template? Existing plans and logs will stay unchanged.","删除这个模板？已有计划和记录不会受影响。")))void write("DELETE",editing.id);}}>{t("Delete template","删除模板")}</button>}
    </form>
  </FormSheet></>;
}
