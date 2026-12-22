"use client";

import { confirmDestructive } from "@/components/destructive-confirmation";
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type FormEvent } from "react";
import { Disclosure } from "@/components/disclosure";
import { FormSheet } from "@/components/form-sheet";
import { useFormPreview } from "@/components/form-preview";
import { HealthLink, useHealthData } from "@/components/health-data-context";
import { useLocale } from "@/components/locale-controller";
import { ChoiceSelect } from "@/components/choice-select";
import { SuggestedInput } from "@/components/suggested-input";
import { ImageUploadField } from "@/components/image-upload-field";
import { ErrorNotice } from "@/components/error-notice";
import { Icon } from "@/components/icons";
import { searchTrainingLibrary, parseTrainingLibraryItem, trainingCourseFromLog, trainingLibraryNameKey, libraryVideos, type LibraryVideo, type TrainingLibraryInput, type TrainingLibraryItem } from "@/lib/training-library";
import { importTrainingVideoCover, isBilibiliVideoUrl, readTrainingVideoBookmark, trainingVideoBookmark } from "@/lib/training-video";
import { reuseTrainingExercises } from "@/lib/training-session";
import { TRAINING_BODY_PARTS, type TrainingInputSuggestions, type TrainingExerciseLog, type TrainingExercisePreset, type TrainingLog, type TrainingType, type TrainingVideoRef } from "@/lib/types";
import { dateInEvaOrbit } from "@/lib/time";
import { TrainingVideoField } from "./training-video-field";
import { TrainingVideoList, trainingVideoAreaLabel } from "./training-video-picker";
import { ExerciseBatchChoices, TrainingExercises } from "./training-exercises";
import styles from "./training-library.module.css";

import type { TrainingLibrarySection } from "@/lib/training-library-navigation";

const endpoint = "/api/health/training/library";
type LibraryKind = TrainingLibraryInput["kind"] | "video";
type ExercisePhase = "training" | "warmup";
type SavedExercise = Extract<TrainingLibraryItem, { kind: "exercise" }>;
function actionChoice(item:Extract<TrainingLibraryItem,{kind:"exercise"}>) {
  return {name:item.name,sets:null,target:"",phase:item.exercise.phase,image:item.exercise.image,libraryId:item.id};
}
const libraryImageMaxBytes=12*1024*1024;
async function readLibraryImage(file:File) {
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
const emptyExercise = (phase: ExercisePhase): TrainingLibraryInput => ({ kind:"exercise",name:"",exercise:{sets:null,target:"",phase} });
const emptyCourse = (): Extract<TrainingLibraryInput,{kind:"course"}> => ({ kind:"course",name:"",course:{trainingType:null,bodyParts:[],durationMinutes:null,teacher:"",notes:"",exercises:[],videos:[]} });
function videoEntry(video?:LibraryVideo):Extract<TrainingLibraryInput,{kind:"course"}> {
  const item=emptyCourse();
  return {...item,name:video?.title.slice(0,120)??"",course:{...item.course,teacher:video?.teacher??"",bodyParts:video?.bodyParts??[],videoEntry:true,regularTeacher:Boolean(video?.group),videos:[{url:video?.url??""}]}};
}
type SavedVideo = Extract<TrainingLibraryItem,{kind:"course"}>;
type TeacherGroup = {key:string;name:string;regular:boolean;items:SavedVideo[];profileId?:number};
const isLegacyCourse=(item:TrainingLibraryItem)=>item.kind==="course"&&!item.course.videoEntry&&!item.course.teacherEntry;
function videoTeachers(items:TrainingLibraryItem[]) {
  const groups=new Map<string,TeacherGroup>();
  for (const item of items) {
    if (item.kind!=="course" || !item.course.videoEntry) continue;
    const name=(item.course.videos[0]?.teacher || item.course.teacher).trim();
    if (!name) continue;
    const key=trainingLibraryNameKey(name);
    const group=groups.get(key)??{key,name,regular:false,items:[]};
    group.regular ||= Boolean(item.course.regularTeacher);
    group.items.push(item);
    groups.set(key,group);
  }
  for (const item of items) {
    if (item.kind!=="course" || !item.course.teacherEntry) continue;
    const key=trainingLibraryNameKey(item.name);
    groups.set(key,{key,name:item.name,regular:Boolean(item.course.regularTeacher),items:groups.get(key)?.items??[],profileId:item.id});
  }
  return [...groups.values()];
}
const typeLabels = { mixed:["Mixed","混合"], cardio:["Cardio","有氧"], strength:["Strength","力量"] } as const;


function useLibrary(enabled: boolean) {
  const {read,trainingLibrary} = useHealthData();
  const {english} = useLocale();
  const [state,setState] = useState<{ snapshot?:TrainingLibraryItem[]; items?:TrainingLibraryItem[]; failed?:boolean }>();
  const [retry,setRetry] = useState(0);
  useEffect(()=>{
    if (!enabled) return;
    const controller = new AbortController();
    void read(endpoint,{signal:controller.signal,cache:"no-store"}).then(async response=>{
      if (!response.ok) throw new Error();
      const items: TrainingLibraryItem[] = await response.json();
      if (!controller.signal.aborted) setState({snapshot:trainingLibrary,items});
    }).catch(()=>{
      if (!controller.signal.aborted) setState(previous=>({snapshot:trainingLibrary,items:previous?.snapshot===trainingLibrary?previous?.items:undefined,failed:true}));
    });
    return ()=>controller.abort();
  },[enabled,read,retry,trainingLibrary]);
  const current=state?.snapshot===trainingLibrary?state:undefined;
  const items=current?.items??trainingLibrary;
  const error=!items&&current?.failed?(english?"Could not load the training library. Check your connection and retry.":"训练库加载失败，检查网络后重试。") : undefined;
  return { items:items??[], loading:!items&&!error, error, retry:()=>{setState(previous=>previous&&{...previous,failed:false});setRetry(n=>n+1);} };
}

function ExercisePhotoViewer({ name, image, onClose }: { name: string; image: string; onClose: () => void }) {
  const { english } = useLocale();
  const dialog = useRef<HTMLDialogElement>(null);
  const closeTimer = useRef<number>(undefined);
  const [visible, setVisible] = useState(false);

  useLayoutEffect(() => {
    const node = dialog.current;
    if (!node) return;
    if (!node.open) node.showModal();
    let reveal = 0;
    const prepare = window.requestAnimationFrame(() => {
      reveal = window.requestAnimationFrame(() => setVisible(true));
    });
    return () => {
      window.cancelAnimationFrame(prepare);
      window.cancelAnimationFrame(reveal);
      window.clearTimeout(closeTimer.current);
    };
  }, []);

  function dismiss() {
    const node = dialog.current;
    if (!node?.open || closeTimer.current !== undefined) return;
    if (!visible || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      node.close();
      return;
    }
    setVisible(false);
    closeTimer.current = window.setTimeout(() => node.close(), 240);
  }

  return <dialog ref={dialog} className={styles.exerciseViewer} role="dialog" aria-modal="true" aria-label={english ? `${name} reference photo` : `${name}参考图`} data-visible={visible}
    onCancel={event => { event.preventDefault(); dismiss(); }} onClose={onClose}
    onClick={event => { if (event.target === event.currentTarget) dismiss(); }}
    onTransitionEnd={event => { if (event.target === event.currentTarget && event.propertyName === "opacity" && closeTimer.current !== undefined) event.currentTarget.close(); }}>
    <button type="button" aria-label={english ? "Close photo" : "关闭大图"} onClick={dismiss}>
      <img src={image} alt={name} />
    </button>
  </dialog>;
}

function LibraryList({ data, kind, setKind, onSelect, onAdd, addDisabled, batch, hideLegacy = false, existingVideos, onVideos, onVideoEdit, onManageTeachers, onExerciseImage, section }: {
  data:ReturnType<typeof useLibrary>; kind:LibraryKind; setKind:(kind:LibraryKind)=>void;
  onSelect:(item:TrainingLibraryItem)=>void; onAdd?:(phase:ExercisePhase)=>void; addDisabled?:boolean; onExerciseImage?:(item:SavedExercise)=>void;
  batch?: { existing: TrainingExerciseLog[]; onAdd: (items: TrainingExercisePreset[])=>void }; hideLegacy?:boolean; existingVideos?:TrainingVideoRef[]; onVideos?:(items:TrainingVideoRef[])=>void; onVideoEdit?:(video:LibraryVideo)=>void; onManageTeachers?:()=>void; section?:TrainingLibrarySection;
}) {
  const {english} = useLocale();
  const [query,setQuery] = useState("");
  const [phase,setPhase] = useState<ExercisePhase>("training");
  const list = kind==="video" ? [] : searchTrainingLibrary(data.items,kind,query).filter(item=>item.kind!=="course"||isLegacyCourse(item));
  const exerciseGrid = kind === "exercise" && Boolean(onExerciseImage);
  const phaseLabel = (value: ExercisePhase) => value === "training" ? (english ? "Main exercises" : "正式动作") : (english ? "Warm-up" : "热身");
  const exercises = exerciseGrid ? list.filter((item): item is SavedExercise => item.kind === "exercise" && (item.exercise.phase ?? "training") === phase) : [];
  const hasLegacy = !hideLegacy && (kind==="course" || data.items.some(isLegacyCourse));
  const ownsResults = Boolean(batch && !data.loading && !data.error && (kind==="video" || kind==="exercise"));
  const scrollOuter = Boolean(batch && !ownsResults);
  return <div className={`training-workout-picker vintage-recessed-fields ${styles.picker} ${batch?styles.boundedPicker:""}`}>
    {!section && <div className={onVideoEdit?styles.libraryNavigation:undefined}>
    <div role="group" aria-label={english ? "Template type" : "模板类型"} className={`segmented segmented-control ${styles.categoryTabs}`}>
      <button type="button" className={kind==="video"?"active":""} aria-pressed={kind==="video"} onClick={()=>{setKind("video");setQuery("");}}>{english?"Videos":"视频"}</button>
      <button type="button" className={kind==="exercise"?"active":""} aria-pressed={kind==="exercise"} onClick={()=>{setKind("exercise");setQuery("");}}>{english?"Exercises":"动作"}</button>
      {hasLegacy&&!onVideoEdit&&<button type="button" className={kind==="course"?"active":""} aria-pressed={kind==="course"} onClick={()=>{setKind("course");setQuery("");}}>{english?"Legacy courses":"旧课程"}</button>}
    </div>
      {hasLegacy&&onVideoEdit&&<button type="button" className={"text-button "+styles.legacyNavigation} aria-pressed={kind==="course"} onClick={()=>{setKind("course");setQuery("");}}>{english?"Legacy courses":"旧课程"}</button>}
    </div>}
    {exerciseGrid && <div className={styles.exerciseToolbar}>
      <div className={styles.exercisePhases} role="group" aria-label={english ? "Exercise phase" : "动作分组"}>
        {(["training", "warmup"] as const).map(value => <button key={value} type="button" aria-pressed={phase === value} onClick={() => setPhase(value)}>{phaseLabel(value)}</button>)}
      </div>
      {onAdd && <button type="button" className={`text-button ${styles.exerciseAdd}`} disabled={addDisabled} onClick={() => onAdd(phase)}><Icon name="plus" />{english ? "New exercise" : "新增动作"}</button>}
    </div>}
    <div className={styles.controls}>
      <label className="field"><span className={exerciseGrid||(kind==="video"&&onVideoEdit) ? "sr-only" : undefined}>{english?"Search training library":"搜索训练库"}</span><input type="search" placeholder={exerciseGrid?(english?"Search exercises":"搜索动作"):kind==="exercise"?(english?"Exercise name":"动作名"):kind==="video"?(english?"Video or teacher":"视频名或老师"):(english?"Course or teacher":"课程名或教练")} value={query} onChange={event=>setQuery(event.target.value)} /></label>
      {!exerciseGrid&&onAdd&&<button type="button" className="button primary" disabled={addDisabled} onClick={()=>onAdd(phase)}>{kind==="exercise"?(english?"New exercise":"新增动作"):kind==="video"?(english?"New video":"新增视频"):(english?"New course":"新增课程")}</button>}
    </div>
    <div className={ownsResults ? styles.pickerPane : scrollOuter ? styles.pickerResults : undefined} tabIndex={scrollOuter ? 0 : undefined} role={scrollOuter ? "region" : undefined} aria-label={scrollOuter ? (english?"Library results":"训练库结果") : undefined}>
    {data.loading ? <p role="status">{english?"Loading…":"正在加载…"}</p>
      : data.error ? <><ErrorNotice>{data.error}</ErrorNotice><button type="button" className="text-button" onClick={data.retry}>{english?"Retry":"重试"}</button></>
      : kind==="video" ? <TrainingVideoList bounded={ownsResults} videos={libraryVideos(data.items)} query={query} existing={existingVideos} onAdd={onVideos} onEdit={onVideoEdit} onManageTeachers={onManageTeachers} collection={Boolean(onVideoEdit)} />
      : batch && kind === "exercise" ? <ExerciseBatchChoices bounded={ownsResults} presets={data.items.flatMap(item=>item.kind === "exercise" ? [actionChoice(item)] : [])} existing={batch.existing} query={query} onAdd={batch.onAdd} emptyText={query.trim()?undefined:english?"Nothing saved here yet.":"这里还没有模板。"} />
      : exerciseGrid ? <section aria-label={phaseLabel(phase)}>
        {exercises.length > 0 ? <ul className={styles.exerciseGrid}>
          {exercises.map(item => <li key={item.id} className={styles.exerciseCard}>
            {item.exercise.image ? <button type="button" className={styles.exerciseImage} aria-label={english ? `View photo for ${item.name}` : `查看${item.name}大图`} onClick={() => onExerciseImage?.(item)}>
              <img src={item.exercise.image} alt="" loading="lazy" decoding="async" />
            </button> : <div className={styles.exerciseImage}>{english ? "No reference photo" : "暂无参考图"}</div>}
            <button type="button" className={styles.exerciseTitle} onClick={() => onSelect(item)}>{item.name}</button>
          </li>)}
        </ul> : <p className="training-plan-hint">{query.trim() ? (english ? "No matching exercises in this group." : "当前分组没有匹配的动作。") : (english ? "No exercises in this group yet." : "当前分组还没有动作。")}</p>}
      </section> : list.length ? <div className="training-workout-options">{list.map(item=>{
        const summary = item.kind==="exercise"
          ? []
          : [item.course.teacher,item.course.durationMinutes ? item.course.durationMinutes+(english?" min":" 分钟") : "",item.course.exercises.length ? item.course.exercises.length+(english?" exercises":" 个动作") : "",item.course.videos.length ? item.course.videos.length+(english?" videos":" 个视频") : ""];
        return <button className={batch?"training-picker-row":"training-log-main"} key={item.id} type="button" onClick={()=>onSelect(item)}>
          {item.kind==="exercise"&&item.exercise.image&&<img className={styles.thumbnail} src={item.exercise.image} alt="" />}
          <span className={styles.itemCopy}><strong>{item.name}</strong>{summary.some(Boolean)&&<small>{summary.filter(Boolean).join(" · ")}</small>}</span>
        </button>;
      })}</div> : <p className="training-plan-hint">{query.trim()?(english?"No matching templates.":"找不到匹配的模板。"):(english?"Nothing saved here yet.":"这里还没有模板。")}</p>}
    </div>
  </div>;
}

export function TrainingLibraryPicker({onSelect, exercises, onExercises, videos, onVideos, hideLegacy=false, linkItems=false}:{onSelect:(item:Extract<TrainingLibraryItem,{kind:"course"}>)=>void; exercises:TrainingExerciseLog[]; onExercises:(items:TrainingExercisePreset[])=>void; videos:TrainingVideoRef[]; onVideos:(items:TrainingVideoRef[])=>void; hideLegacy?:boolean; linkItems?:boolean}) {
  const [opened,setOpened] = useState(false), [kind,setKind] = useState<LibraryKind>("video");
  const data = useLibrary(opened);
  const {english} = useLocale();
  const summaryId=useId();
  function close() { setOpened(false); requestAnimationFrame(()=>document.getElementById(summaryId)?.querySelector<HTMLElement>(".eo-disclosure-trigger")?.focus()); }
  return <div id={summaryId}><Disclosure className="training-flat-picker" title={english?"Pick from training library":"从训练库选"} open={opened} onOpenChange={setOpened}>
    {opened&&<LibraryList data={data} hideLegacy={hideLegacy} existingVideos={videos} onVideos={items=>{onVideos(linkItems?items:items.map(({url,title,teacher})=>({url,title,teacher})));close();}} kind={kind} setKind={setKind} onSelect={item=>{if(item.kind==="course"){onSelect(item);close();}}} batch={{existing:exercises,onAdd:items=>{onExercises(linkItems?items:items.map(({name,sets,target,phase})=>({name,sets,target,phase})));close();}}} />}
  </Disclosure></div>;
}

export function TrainingLibraryManager({suggestions,history=[],section}:{suggestions:TrainingInputSuggestions;history?:TrainingLog[];section?:TrainingLibrarySection}) {
  const library = useLibrary(true);
  const {read,local} = useHealthData();
  const preview = useFormPreview();
  const {english} = useLocale();
  const t=(en:string,zh:string)=>english?en:zh;
  const [selectedKind,setKind] = useState<LibraryKind>("video");
  const kind = section ?? selectedKind;
  const [editing,setEditing] = useState<{ id:number|null; input:TrainingLibraryInput }|null>(null);
  const [bookmarkStatus,setBookmarkStatus]=useState<"copied"|"failed"|null>(null);
  const [viewingExercise,setViewingExercise] = useState<SavedExercise | null>(null);
  const [error,setError] = useState("");
  const [busy,setBusy] = useState(false);
  const [imageBusy,setImageBusy] = useState(false);
  const [imageError,setImageError] = useState("");
  const [coverSettled,setCoverSettled]=useState("");
  const [originalVideo,setOriginalVideo]=useState<{url:string;cover?:string}>({url:""});
  const [imageExpanded,setImageExpanded] = useState(false);
  const imageRequest=useRef(0);
  const lock=useRef(false);
  const formId = useId();
  const [teacherGroup,setTeacherGroup]=useState(true);
  const teacherTab=useRef<HTMLButtonElement>(null);
  const savedTeacherIds=useRef(new Map<string,number>());
  const [teacherDraft,setTeacherDraft] = useState<ReturnType<typeof videoTeachers> | null>(null);
  const teachers = videoTeachers(library.items);
  const teacherNamesError = t("Give each teacher a distinct, non-empty name.","老师名称不能为空或重复。");
  const teacherDirty=Boolean(teacherDraft&&(teacherDraft.length!==teachers.length||teacherDraft.some((row,index)=>row.name!==teachers[index]?.name||row.regular!==teachers[index]?.regular)));
  const draft = editing?.input;
  const knownKeys = new Set(library.items.filter(item=>item.kind!=="course"||isLegacyCourse(item)).map(item=>item.kind+":"+trainingLibraryNameKey(item.name)));
  const hiddenCourses = new Set(suggestions.exclusions?.filter(item=>item.kind==="course").map(item=>trainingLibraryNameKey(item.value)));
  const historicalCourses = history.filter(item=>{
    const name=trainingLibraryNameKey(item.course);
    return name && item.course.trim().length<=120 && !item.workoutDeleted && !knownKeys.has("course:"+name) && !hiddenCourses.has(name);
  });
  function changeCourse(transform: (course: Extract<TrainingLibraryInput,{kind:"course"}>["course"])=>Extract<TrainingLibraryInput,{kind:"course"}>["course"]) {
    setEditing(current=>current?.input.kind==="course" ? {...current,input:{...current.input,course:transform(current.input.course)}} : current);
  }
  function change(input:TrainingLibraryInput) { setEditing(current=>current?{...current,input}:null); }
  const open=useCallback((input:TrainingLibraryInput,id:number|null=null,previousUrl?:string)=>{setOriginalVideo({url:previousUrl??(id!==null&&input.kind==="course"?input.course.videos[0]?.url??"":""),cover:input.kind==="course"?input.course.sourceCoverImage:undefined});imageRequest.current++;setImageBusy(false);setImageExpanded(false);setImageError("");setCoverSettled("");setError("");setEditing({id,input:structuredClone(input)});},[]);
  useEffect(()=>{
    if(preview || !window.location.hash.startsWith("#eoVideo="))return;
    const frame=requestAnimationFrame(()=>{
      const bookmark=readTrainingVideoBookmark(window.location.hash);
      window.history.replaceState(window.history.state,"",window.location.pathname+window.location.search);
      if(!bookmark)return;
      const draft=videoEntry({url:bookmark.url,title:bookmark.title,group:""});
      open(draft,null,bookmark.url);
      if(!bookmark.cover)return;
      const current=++imageRequest.current;
      setImageBusy(true);
      void importTrainingVideoCover(bookmark.cover,(url,init)=>fetch(url,{...init,credentials:"omit",referrerPolicy:"no-referrer"}))
        .then(image=>{
          if(imageRequest.current!==current)return;
          setOriginalVideo(previous=>previous.url===bookmark.url?{...previous,cover:image}:previous);
          setEditing(previous=>previous?.id===null&&previous.input.kind==="course"&&previous.input.course.videos[0]?.url===bookmark.url
            ?{...previous,input:{...previous.input,course:{...previous.input.course,sourceCoverImage:image}}}:previous);
        })
        .catch(()=>{
          if(imageRequest.current===current) setImageError(english?"Cover unavailable. You can upload one manually.":"暂未导入封面，可以手动上传。");
        })
        .finally(()=>{if(imageRequest.current===current)setImageBusy(false);});
    });
    return ()=>cancelAnimationFrame(frame);
  },[open,preview,english]);
  async function copyVideoBookmark() {
    try { await navigator.clipboard.writeText(trainingVideoBookmark(window.location.origin));setBookmarkStatus("copied"); }
    catch {setBookmarkStatus("failed");}
  }
  function openVideo(video:LibraryVideo) {
    const saved=library.items.find(item=>item.id===video.entryId);
    if(saved)open(saved,saved.id);else open(videoEntry(video),null,video.url);
  }
  async function pickImage(file?:File) {
    if(!file)return;
    const request=++imageRequest.current;
    setImageBusy(true);setImageError("");
    try {
      const image=await readLibraryImage(file);
      if(request===imageRequest.current)setEditing(current=>{
        if(!current)return current;
        const {input}=current;
        if(input.kind==="exercise")return {...current,input:{...input,exercise:{...input.exercise,image}}};
        return input.course.videoEntry?{...current,input:{...input,course:{...input.course,coverImage:image}}}:current;
      });
    }
    catch{if(request===imageRequest.current)setImageError(t("Could not prepare this image. Try a different JPG, PNG or WebP.","无法处理这张图，换一张 JPG、PNG 或 WebP 试试。"));}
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
  const draftVideo = editing?.input.kind==="course" && editing.input.course.videoEntry ? editing.input.course : undefined;
  const draftVideoUrl = draftVideo?.videos[0]?.url ?? "";
  const allowVideoLookup = draftVideoUrl !== originalVideo.url;
  const coverPending = Boolean(draftVideo && allowVideoLookup && !draftVideo.coverImage && !draftVideo.sourceCoverImage && isBilibiliVideoUrl(draftVideoUrl) && coverSettled !== draftVideoUrl);
  function submit(event:FormEvent) {
    event.preventDefault();
    if(!editing||imageBusy||coverPending) return;
    const input=editing.input;
    try { void write(editing.id===null?"POST":"PATCH",editing.id,parseTrainingLibraryItem(input.kind==="course" ? {...input,course:{...input.course,videos:input.course.videos.filter(video=>video.url.trim()).map(({url,title,teacher})=>({url,...(!input.course.videoEntry&&title?.trim()?{title}:{}),...(teacher?.trim()?{teacher}:{})}))}} : input)); }
    catch(e) {setError(e instanceof Error?e.message:t("Check the template fields.","检查模板中填写的内容。"));}
  }
  function changeTeacher(key:string,patch:Partial<Pick<TeacherGroup,"name"|"regular">>) {
    if(error===teacherNamesError)setError("");
    setTeacherDraft(rows=>rows?.map(row=>row.key===key?{...row,...patch}:row)??null);
  }
  async function saveTeachers(event:FormEvent) {
    event.preventDefault();
    if (!teacherDraft || preview || lock.current) return;
    const names=teacherDraft.map(row=>trainingLibraryNameKey(row.name));
    if (names.some(name=>!name) || new Set(names).size!==names.length ||
      teacherDraft.some((row,index)=>teachers.some(original=>original.key!==row.key&&original.key===names[index]))) {
      setError(teacherNamesError);
      return;
    }
    lock.current=true;setBusy(true);setError("");
    async function persist(input:TrainingLibraryInput,id?:number) {
      const response=await read(id===undefined?endpoint:endpoint+"?id="+id,{method:id===undefined?"POST":"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify(parseTrainingLibraryItem(input))});
      if(!response.ok)throw new Error();
      return await response.json() as TrainingLibraryItem;
    }
    try {
      for (const row of teacherDraft) {
        const original=teachers.find(teacher=>teacher.key===row.key);
        const name=row.name.trim();
        if (original?.name===name && original.regular===row.regular) continue;
        if(original && original.name!==name) for(const item of original.items) {
          const course={...item.course,teacher:name,regularTeacher:row.regular,videos:item.course.videos.map(video=>({...video,teacher:name}))};
          await persist({...item,course},item.id);
        }
        const item=emptyCourse();
        const saved=await persist({...item,name,course:{...item.course,teacherEntry:true,regularTeacher:row.regular}},row.profileId??savedTeacherIds.current.get(row.key));
        savedTeacherIds.current.set(row.key,saved.id);
      }
      setTeacherDraft(null);library.retry();
    } catch {
      setError(t("Some changes may already be saved. Retry to finish, or close and reopen to check.","部分改动可能已保存。可以重试，或关闭后重新打开确认。"));
    } finally {lock.current=false;setBusy(false);}
  }
  const management = <section className={`health-section vintage-recessed-fields ${styles.management}`} aria-label={t("Training library templates","训练库模板")}>
    <LibraryList data={library} kind={kind} setKind={setKind} section={section} onSelect={item=>open(item,item.id)} onExerciseImage={setViewingExercise} onVideoEdit={openVideo} onManageTeachers={!preview&&!library.loading&&!library.error?()=>{setError("");savedTeacherIds.current.clear();setTeacherGroup(true);setTeacherDraft(teachers);}:undefined} addDisabled={preview} onAdd={kind==="course"?undefined:phase=>open(kind==="exercise"?emptyExercise(phase):videoEntry())} />
    {section==="video" && library.items.some(isLegacyCourse) && <HealthLink href="/health?view=training-library" className="text-button">{t("Classic training library","旧版训练库")}</HealthLink>}
    {!local && !preview && kind==="video" && <>
      <button type="button" className="text-button" onClick={()=>void copyVideoBookmark()}>{t("Copy Bilibili import bookmark","复制 B 站导入书签")}</button>
      {bookmarkStatus&&<span role="status" className="training-plan-hint">{bookmarkStatus==="copied"
        ?t("Copied. Create a browser bookmark named Save to EvaOrbit and paste into its URL field.","已复制。新建书签「存到 EvaOrbit」，粘贴到网址栏。")
        :t("Could not copy. Check browser clipboard permission.","无法复制，请检查浏览器剪贴板权限。")}</span>}
    </>}
    {!preview && !library.loading && !library.error && kind==="course"&&historicalCourses.length>0 && <Disclosure className="training-flat-picker" title={t("Save from training history","从训练历史存入")}>
      <div className="training-workout-options">
        {historicalCourses.map(item=><button key={item.id} type="button" className="training-picker-row" onClick={()=>open(trainingCourseFromLog(item))}><span className={styles.itemCopy}><strong>{item.course}</strong><small>{[dateInEvaOrbit(new Date(item.occurredAt)),item.teacher,item.durationMinutes ? t(`${item.durationMinutes} min`,`${item.durationMinutes} 分钟`) : ""].filter(Boolean).join(" · ")}</small></span></button>)}
      </div>
    </Disclosure>}
  </section>;
  if (teacherDraft) {
    const groupName=(regular:boolean)=>regular?t("Regular teachers","常用老师"):t("Other teachers","其他老师");
    const visibleTeachers=teacherDraft.filter(row=>row.regular===teacherGroup);
    return <>{management}<FormSheet title={t("Manage teachers","管理老师")} onClose={()=>{if(error)library.retry();setTeacherDraft(null);setError("");}} formId={formId} submitLabel={t("Save changes","保存修改")} busy={busy} dirty={!busy&&teacherDirty} submitDisabled={preview||!teacherDirty}>
      <form id={formId} className={`training-form vintage-recessed-fields ${styles.teacherManager}`} onSubmit={saveTeachers}>
        <div className={`segmented segmented-control ${styles.categoryTabs}`} role="group" aria-label={t("Teacher group","老师分组")}>
          {[true,false].map(regular=><button key={String(regular)} ref={regular===teacherGroup?teacherTab:undefined} type="button" className={regular===teacherGroup?"active":""} aria-pressed={regular===teacherGroup} onClick={()=>setTeacherGroup(regular)}>{groupName(regular)}</button>)}
        </div>
        {visibleTeachers.length===0&&<p className="training-plan-hint">{t("No teachers in this group yet.","这个分组还没有老师。")}</p>}
        {visibleTeachers.map(row=><div className={styles.teacherRow} key={row.key}>
          <label className="field"><span>{row.items.length?t(`${row.items.length} videos`,`${row.items.length} 支视频`):t("Teacher","老师")}</span>
            <input aria-label={t("Teacher name","老师名称")} required maxLength={120} value={row.name} autoFocus={!row.name} disabled={busy||preview} onChange={event=>changeTeacher(row.key,{name:event.target.value})}/></label>
          {row.name.trim()&&<button type="button" className="text-button" disabled={busy||preview} aria-label={t("Move ","移动 ")+row.name+" · "+groupName(!row.regular)} onClick={()=>{changeTeacher(row.key,{regular:!row.regular});teacherTab.current?.focus({preventScroll:true});}}>{row.regular?t("Move to Other","移到其他"):t("Move to Regular","移到常用")}</button>}
          {!teachers.some(teacher=>teacher.key===row.key)&&<button type="button" className="text-button" disabled={busy||preview} onClick={()=>setTeacherDraft(teacherDraft.filter(teacher=>teacher.key!==row.key))}>{t("Cancel new","取消新增")}</button>}
        </div>)}
        <button type="button" className={`button secondary ${styles.addTeacher}`} disabled={busy||preview||visibleTeachers.some(row=>!row.name.trim())}
          onClick={()=>setTeacherDraft([...teacherDraft,{key:"new-"+crypto.randomUUID(),name:"",regular:teacherGroup,items:[]}])}>{t("Add teacher","新增老师")}</button>
        {error&&<ErrorNotice>{error}</ErrorNotice>}
      </form>
    </FormSheet></>;
  }
  if (!editing || !draft) return <>{management}{viewingExercise?.exercise.image && <ExercisePhotoViewer name={viewingExercise.name} image={viewingExercise.exercise.image} onClose={() => setViewingExercise(null)} />}</>;

  const exercise=draft.kind==="exercise"?draft.exercise:null;
  const course=draft.kind==="course"?draft.course:null;
  const isVideo=Boolean(course?.videoEntry);
  const courseExercises=course?.exercises.map(item=>({...item,completed:false,completedSets:0})) ?? [];
  const savedExercises=library.items.flatMap(item=>item.kind==="exercise"?[actionChoice(item)]:[]);
  const bodyPartFields=course&&<fieldset className="training-body-field">
    <legend>{t("Training areas","训练部位")}</legend>
    <div className="training-body-parts">{TRAINING_BODY_PARTS.map(part=>{
      const selected=course.bodyParts.includes(part);
      return <button key={part} type="button" data-form-change aria-pressed={selected} className={selected?"active":""}
        onClick={()=>changeCourse(value=>({...value,bodyParts:selected?value.bodyParts.filter(item=>item!==part):[...value.bodyParts,part]}))}>
        {trainingVideoAreaLabel(part,english)}
      </button>;
    })}</div>
  </fieldset>;
  return <>{management}<FormSheet key={editing.id??"new"} title={isVideo?(editing.id?t("Edit video","编辑视频"):t("New video","新增视频")):editing.id?t("Edit template","编辑模板"):draft.kind==="exercise"?t("New exercise","新增动作"):t("New course","新增课程")} onClose={()=>{imageRequest.current++;setImageBusy(false);setEditing(null);setError("");}} formId={formId} submitLabel={t("Save template","保存模板")} busy={busy} submitDisabled={preview||imageBusy||coverPending}>
    <form id={formId} className="training-form vintage-recessed-fields" onSubmit={submit}>
      <label className="field"><span>{t("Name","名称")}</span><input required maxLength={120} value={draft.name} onChange={event=>change({...draft,name:event.target.value})}/></label>
      {draft.kind==="exercise" && exercise && <>
        <div className="field"><span>{t("Exercise group","动作分组")}</span>
          <ChoiceSelect aria-label={t("Exercise group","动作分组")} value={exercise.phase??"training"} onChange={event=>change({...draft,exercise:{...exercise,phase:event.target.value==="warmup"?"warmup":"training"}})}>
            <option value="warmup">{t("Warm-up","热身")}</option><option value="training">{t("Main training","正式训练")}</option>
          </ChoiceSelect>
        </div>
        <div className={styles.imageReference}>
        <ImageUploadField title={t("Reference photo · Optional","参考图 · 可选")} source={exercise.image}
          maxBytes={libraryImageMaxBytes} disabled={busy||preview} busy={imageBusy} error={imageError}
          onSelect={file=>void pickImage(file)} removeLabel={t("Remove photo","移除参考图")}
          onRemove={exercise.image?()=>{setImageExpanded(false);setImageError("");change({...draft,exercise:{...exercise,image:undefined}});}:undefined}/>
        {exercise.image&&<button type="button" className="text-button" aria-expanded={imageExpanded} onClick={()=>setImageExpanded(value=>!value)}>{imageExpanded?t("Shrink reference photo","缩小参考图"):t("Enlarge reference photo","放大参考图")}</button>}
        {exercise.image&&imageExpanded&&<img src={exercise.image} alt={draft.name||t("Exercise reference","动作参考图")}/>}

      </div></>}
      {draft.kind==="course" && course && isVideo && <>
        <TrainingVideoField url={course.videos[0]?.url ?? ""} nameOnly label={t("Video link","视频链接")}
          sourceCover={course.sourceCoverImage} allowLookup={allowVideoLookup} skipAutoTitle={Boolean(draft.name.trim())}
          onCoverResolved={(source,image)=>{
            setCoverSettled(source);
            if(image)setEditing(current=>current?.input.kind==="course"&&current.input.course.videos[0]?.url===source?{...current,input:{...current.input,course:{...current.input.course,sourceCoverImage:image}}}:current);
          }}
          onChange={(url,title)=>{if(url!==draftVideoUrl)setCoverSettled("");setEditing(current=>current?.input.kind==="course"?{...current,input:{...current.input,name:current.input.name.trim()?current.input.name:title?.slice(0,120)||"",course:{...current.input.course,sourceCoverImage:current.input.course.videos[0]?.url===url?current.input.course.sourceCoverImage:url===originalVideo.url?originalVideo.cover:undefined,videos:[{url,teacher:current.input.course.videos[0]?.teacher}]}}}:current);}}
          onResolved={(source,title)=>setEditing(current=>current?.input.kind==="course"&&current.input.course.videos[0]?.url===source&&!current.input.name.trim()?{...current,input:{...current.input,name:title.slice(0,120)}}:current)} />
        <ImageUploadField title={t("Video cover","视频封面")} source={course.coverImage??course.sourceCoverImage} shape="landscape"
          maxBytes={libraryImageMaxBytes} disabled={busy||preview} busy={imageBusy} error={imageError}
          onSelect={file=>void pickImage(file)} removeLabel={t("Remove custom cover","移除自定义封面")}
          onRemove={course.coverImage?()=>{setImageError("");changeCourse(value=>({...value,coverImage:undefined}));}:undefined}/>
        <div className="field"><span>{t("Teacher · Optional","老师 · 可选")}</span><SuggestedInput suggestionLabel={t("Teacher · Optional","老师 · 可选")} recommendationStyle="list" suggestions={teachers.map(teacher=>teacher.name)} maxLength={120} value={course.teacher} onValueChange={teacher=>changeCourse(value=>({...value,teacher,regularTeacher:teachers.some(group=>group.key===trainingLibraryNameKey(teacher)&&group.regular),videos:value.videos.map(video=>({...video,teacher:undefined}))}))} /></div>
        {bodyPartFields}
      </>}
      {draft.kind==="course" && course && !isVideo && <>
        <label className="field"><span>{t("Minutes","时长（分钟）")}</span><input type="number" min={1} max={1440} value={course.durationMinutes??""} onChange={event=>change({...draft,course:{...course,durationMinutes:event.target.value?Number(event.target.value):null}})} /></label>
        <label className="field"><span>{t("Teacher","教练")}</span><input maxLength={120} value={course.teacher} onChange={event=>change({...draft,course:{...course,teacher:event.target.value}})} /></label>
        <label className="field"><span>{t("Training type · Optional","训练类型 · 可选")}</span><ChoiceSelect value={course.trainingType ?? ""} onChange={event=>change({...draft,course:{...course,trainingType:(event.target.value || null) as TrainingType | null}})}><option value="">{t("Unspecified","不指定")}</option>{Object.entries(typeLabels).map(([value,labels])=><option key={value} value={value}>{labels[english?0:1]}</option>)}</ChoiceSelect></label>
        {bodyPartFields}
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
      {editing.id!==null&&!preview&&<button type="button" className={`danger-icon ${styles.deleteTemplate}`} aria-label={t("Delete template","删除模板")} title={t("Delete template","删除模板")} disabled={busy} onClick={async ()=>{if((await confirmDestructive(t("Delete this template? Existing plans and logs will stay unchanged.","删除这个模板？已有计划和记录不会受影响。"))))void write("DELETE",editing.id);}} data-delete="icon"><Icon name="trash" /></button>}
    </form>
  </FormSheet></>;
}
