"use client";

import { useEffect, useRef, useState } from "react";
import { useHealthData } from "@/components/health-data-context";
import { useFormPreview } from "@/components/form-preview";
import { isBilibiliVideoUrl } from "@/lib/training-video";
import { Icon } from "@/components/icons";
import { ReiconGlyph } from "@/components/reicon-icons";
import { useLocale } from "@/components/locale-controller";
import { appendTrainingVideos, libraryVideoKey, trainingLibraryNameKey, type LibraryVideo } from "@/lib/training-library";
import type { TrainingVideoRef } from "@/lib/types";
import { TrainingVideoField } from "./training-video-field";
import styles from "./training-library.module.css";

type CoverCache = Map<string, Promise<string | undefined>>;

function VideoCover({ url, custom, cache }: { url: string; custom?: string; cache: CoverCache }) {
  const { read } = useHealthData();
  const preview = useFormPreview();
  const target = useRef<HTMLSpanElement>(null);
  const [cover, setCover] = useState<string>();
  useEffect(() => {
    if (!target.current || custom || preview || !isBilibiliVideoUrl(url)) return;
    let active = true;
    const load = async () => {
      let pending = cache.get(url);
      if (!pending) {
        pending = read(`/api/health/training/video?url=${encodeURIComponent(url)}`)
          .then(async response => {
            if (!response.ok) throw new Error();
            const data = await response.json();
            return typeof data.cover === "string" ? data.cover : undefined;
          })
          .catch(() => { cache.delete(url); return undefined; });
        cache.set(url, pending);
      }
      const image = await pending;
      if (active) setCover(image);
    };
    const observer = typeof IntersectionObserver === "undefined" ? null : new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) {
        observer?.disconnect();
        void load();
      }
    });
    if (observer) observer.observe(target.current);
    else void load();
    return () => { active = false; observer?.disconnect(); };
  }, [url, custom, cache, preview, read]);

  return <span className={styles.videoCover} ref={target} aria-hidden="true">
    <Icon name="media" variant="stroke" />
    {(custom || cover) && <img src={custom || cover} alt="" width={320} height={180} loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={() => setCover(undefined)} />}
  </span>;
}

export function TrainingVideoList({videos,query,existing=[],onAdd,onEdit,onManageTeachers}:{videos:LibraryVideo[];query:string;existing?:TrainingVideoRef[];onAdd?:(items:TrainingVideoRef[])=>void;onEdit?:(video:LibraryVideo)=>void;onManageTeachers?:()=>void}) {
  const {english}=useLocale();
  const covers = useRef<CoverCache>(new Map());
  const [group,setGroup]=useState("*");
  const [selected,setSelected]=useState<LibraryVideo[]>([]);
  const names=new Map(videos.filter(video=>video.group).map(video=>[video.group,video.teacher!]));
  const groups=[...names].sort((a,b)=>a[1].localeCompare(b[1]));
  if(videos.some(video=>!video.group))groups.push(["",english?"Saved finds":"随手收藏"]);
  const search=trainingLibraryNameKey(query);
  const list=videos.filter(video=>(group==="*"||group===video.group)&&(!search||trainingLibraryNameKey([video.title,video.teacher,video.url].filter(Boolean).join(" ")).includes(search)));
  const occupied=new Set(existing.map(video=>libraryVideoKey(video.url)));
  const capacity=Math.max(0,8-existing.length);
  const picked=selected.filter(video=>!occupied.has(video.url)).slice(0,capacity);
  const teacherTags=groups.length>0&&<div className={styles.videoGroups} role="group" aria-label={english?"Filter by teacher":"按老师筛选"}>
      {[["*",english?"All":"全部"],...groups].map(([key,name])=><button type="button" className="text-button" key={key} aria-pressed={group===key} onClick={()=>setGroup(key)}>{name}</button>)}
  </div>;
  const manageTeachers=english?"Manage teachers":"管理老师";
  return <>
    {onManageTeachers?<div className={styles.videoToolbar}>
      {teacherTags}
      <button type="button" className={"icon-button "+styles.teacherManagerTrigger} aria-label={manageTeachers} title={manageTeachers} onClick={onManageTeachers}><ReiconGlyph name="people" /></button>
    </div>:teacherTags}
    {list.length>0?<div className="training-workout-options" role="group" aria-label={english?"Training videos":"跟练视频"}>
      {list.map(video=>{
        const added=occupied.has(video.url);
        const checked=picked.some(item=>item.url===video.url);
        const caption=<span className={styles.videoCaption}><strong>{video.title}</strong><small>{[video.teacher||(!video.group?(english?"Saved finds":"随手收藏"):""),added?(english?"Already added":"已加入"):""].filter(Boolean).join(" · ")}</small></span>;
        const cover = <VideoCover url={video.url} custom={video.coverImage} cache={covers.current} />;
        return onAdd?<label className={`training-picker-row ${styles.videoChoice}`} key={video.url}><input type="checkbox" checked={added||checked} disabled={added||(!checked&&picked.length>=capacity)} onChange={()=>setSelected(checked?picked.filter(item=>item.url!==video.url):[...picked,video])}/>{cover}{caption}<Icon name="check"/></label>
          :<button type="button" className={`training-log-main ${styles.videoCard}`} key={video.url} onClick={()=>onEdit?.(video)}>{cover}{caption}</button>;
      })}
    </div>:<p className="training-plan-hint">{english?"No matching videos.":"没有匹配的视频。"}</p>}
    {onAdd&&videos.length>0&&<div className="training-exercise-batch-footer">
      <span role="status">{!capacity?(english?"8 videos maximum":"已达 8 个视频上限"):english?`${picked.length} selected`:`已选 ${picked.length} 支`}</span>
      <button type="button" className="button secondary eva-paper-action" data-form-change disabled={!picked.length} onClick={()=>onAdd(appendTrainingVideos(existing,picked).map(video=>({...video,libraryId:picked.find(item=>item.url===video.url)?.entryId})))}>{english?`Add selected (${picked.length})`:`加入所选（${picked.length}）`}</button>
    </div>}
  </>;
}

export function TrainingVideoQuickAdd({existing,onAdd}:{existing:TrainingVideoRef[];onAdd:(items:TrainingVideoRef[])=>void}) {
  const {english}=useLocale();
  const [open,setOpen]=useState(false);
  const [video,setVideo]=useState<TrainingVideoRef>({url:""});
  const [error,setError]=useState("");
  function add() {
    try {if(video.url.trim().length>250||!["http:","https:"].includes(new URL(video.url).protocol))throw Error();}
    catch {setError(english?"Enter a complete video link.":"请填完整视频链接。");return;}
    const added=appendTrainingVideos(existing,[{...video,url:video.url.trim(),teacher:video.teacher?.trim()}]);
    if(!added.length){setError(english?"This video is already added or the list is full.":"该视频已加入，或已达视频上限。");return;}
    onAdd(added);setVideo({url:""});setOpen(false);setError("");
  }
  return <div className={styles.quickVideo}>
    {!open?<button type="button" className="text-button" disabled={existing.length>=8} onClick={()=>setOpen(true)}>{english?"Paste a video link":"粘贴临时视频链接"}</button>:<>
      <TrainingVideoField url={video.url} title={video.title} label={english?"Video link":"视频链接"} optionalDraft onChange={(url,title)=>{setError("");setVideo(current=>({...current,url,title:title??(current.url===url?current.title:undefined)}));}} onResolved={(source,title)=>setVideo(current=>current.url===source&&!current.title?{...current,title}:current)}/>
      <label className="field"><span>{english?"Teacher · Optional":"老师 · 可选"}</span><input maxLength={120} value={video.teacher??""} onChange={event=>setVideo(current=>({...current,teacher:event.target.value}))}/></label>
      {error&&<small role="alert">{error}</small>}
      <div className="training-exercise-batch-footer"><button type="button" className="text-button" onClick={()=>{setOpen(false);setError("");setVideo({url:""});}}>{english?"Cancel link":"取消添加"}</button><button type="button" className="button secondary eva-paper-action" data-form-change onClick={add}>{english?"Add video":"加入本次训练"}</button></div>
    </>}
  </div>;
}
