"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { ChoiceSelect } from "@/components/choice-select";
import { Icon } from "@/components/icons";
import { ReiconGlyph } from "@/components/reicon-icons";
import { useLocale } from "@/components/locale-controller";
import { appendTrainingVideos, libraryVideoKey, trainingLibraryNameKey, type LibraryVideo } from "@/lib/training-library";
import { TRAINING_BODY_PARTS, type TrainingBodyPart, type TrainingVideoRef } from "@/lib/types";
import { TrainingVideoField } from "./training-video-field";
import { TrainingPickerResults } from "./training-picker-results";
import styles from "./training-library.module.css";

const englishAreas: Record<TrainingBodyPart,string> = {"胸":"Chest","背":"Back","腿":"Legs","肩":"Shoulders","手臂":"Arms","核心":"Core","全身":"Full body","其他":"Other"};
export function trainingVideoAreaLabel(part:TrainingBodyPart,english:boolean) {
  return english?(englishAreas[part]??part):part;
}

function filterSelect(label:string,value:string,change:(value:string)=>void,options:string[][],className="") {
  return <label className={styles.filterControl+" "+className} data-active={value!=="*"}>
    <span className="sr-only">{label}</span>
    <ChoiceSelect aria-label={label} presentation="dropdown" value={value} onChange={event=>change(event.target.value)}>{options.map(([key,name])=><option value={key} key={key}>{name}</option>)}</ChoiceSelect>
  </label>;
}

function VideoCover({ cover }: { cover?: string }) {
  return <span className={styles.videoCover} aria-hidden="true">
    <Icon name="media" variant="stroke" />
    {cover && <img src={cover} alt="" width={320} height={180} loading="lazy" decoding="async" />}
  </span>;
}

function BrowsableVideo({video,english,cover,caption,onEdit}:{video:LibraryVideo;english:boolean;cover:ReactNode;caption:ReactNode;onEdit?:(video:LibraryVideo)=>void}) {
  const hold = useRef<{id:number;x:number;y:number;timer:ReturnType<typeof setTimeout>} | null>(null);
  const handled = useRef(false);
  const cancelHold=useCallback(()=>{
    if(hold.current) clearTimeout(hold.current.timer);
    hold.current=null;
  },[]);
  useEffect(()=>cancelHold,[cancelHold]);
  return <article className={styles.videoShelfItem} data-editable={Boolean(onEdit)}>
    <a className={`training-log-main ${styles.videoCard}`} href={video.url} target="_blank" rel="noopener noreferrer"
      onPointerDown={event=>{
        cancelHold();
        handled.current=false;
        if(!onEdit || event.pointerType==="mouse" || !event.isPrimary || event.button!==0)return;
        hold.current={id:event.pointerId,x:event.clientX,y:event.clientY,timer:setTimeout(()=>{
          handled.current=true;
          cancelHold();
          onEdit(video);
        },500)};
      }}
      onPointerMove={event=>{
        const start=hold.current;
        if(start?.id===event.pointerId && Math.hypot(event.clientX-start.x,event.clientY-start.y)>10)cancelHold();
      }}
      onPointerUp={cancelHold} onPointerCancel={cancelHold} onPointerLeave={cancelHold} onLostPointerCapture={cancelHold}
      onContextMenu={event=>{if(hold.current||handled.current||(onEdit&&"pointerType" in event.nativeEvent&&event.nativeEvent.pointerType==="touch"))event.preventDefault();}}
      onClick={event=>{if(event.detail!==0&&handled.current){event.preventDefault();handled.current=false;}}}
    >{cover}{caption}</a>
    {onEdit && <button type="button" className={`icon-button subtle ${styles.videoEdit}`} aria-label={english?`Edit ${video.title}`:`编辑 ${video.title}`} title={english?"Edit video":"编辑视频"} onClick={()=>onEdit(video)}><Icon name="edit" /></button>}
  </article>;
}

export function TrainingVideoList({videos,query,existing=[],onAdd,onEdit,onManageTeachers,collection=false,bounded=false}:{videos:LibraryVideo[];query:string;existing?:TrainingVideoRef[];onAdd?:(items:TrainingVideoRef[])=>void;onEdit?:(video:LibraryVideo)=>void;onManageTeachers?:()=>void;collection?:boolean;bounded?:boolean}) {
  const {english}=useLocale();
  const [group,setGroup]=useState("*");
  const [area,setArea]=useState<string>("*");
  const areaLabel=english?"Training area":"训练部位";
  const areaOptions=[
    ["*",english?"All areas":"全部部位"],
    ...TRAINING_BODY_PARTS.map(part=>[part,trainingVideoAreaLabel(part,english)]),
    ["",english?"Uncategorized":"未分类"],
  ];
  const matchesArea=(video:LibraryVideo)=>area==="*"||(area===""?!video.bodyParts?.length:video.bodyParts?.some(part=>part===area));
  const [selected,setSelected]=useState<LibraryVideo[]>([]);
  const names=new Map(videos.filter(video=>video.group).map(video=>[video.group,video.teacher!]));
  const groups=[...names].sort((a,b)=>a[1].localeCompare(b[1]));
  if(videos.some(video=>!video.group))groups.push(["",english?"Saved finds":"随手收藏"]);
  const search=trainingLibraryNameKey(query);
  const list=videos.filter(video=>matchesArea(video)&&(group==="*"||group===video.group)&&(!search||trainingLibraryNameKey([video.title,video.teacher,video.url,...(video.bodyParts??[]).map(part=>trainingVideoAreaLabel(part,english))].filter(Boolean).join(" ")).includes(search)));
  const occupied=new Set(existing.map(video=>libraryVideoKey(video.url)));
  const capacity=Math.max(0,8-existing.length);
  const picked=selected.filter(video=>!occupied.has(video.url)).slice(0,capacity);
  const teacherTags=groups.length>0&&<div className={styles.videoGroups} role="group" aria-label={english?"Filter by teacher":"按老师筛选"}>
      {[["*",english?"All":"全部"],...groups].map(([key,name])=><button type="button" className="text-button" key={key} aria-pressed={group===key} onClick={()=>setGroup(key)}>{name}</button>)}
  </div>;
  const manageTeachers=english?"Manage teachers":"管理老师";
  const filters=collection||videos.some(video=>video.bodyParts?.length);
  const areaSelect=filterSelect(areaLabel,area,setArea,areaOptions,styles.areaFilter);
  const teacherSelect=filterSelect(english?"Teacher":"老师",group,setGroup,[["*",english?"All teachers":"全部老师"],...groups]);
  const content=<>
    {collection ? <div className={styles.shelfToolbar}>
      <div className={styles.shelfFilters}>{areaSelect}{teacherSelect}</div>
      {onManageTeachers&&<button type="button" className={"icon-button "+styles.teacherManagerTrigger} aria-label={manageTeachers} title={manageTeachers} onClick={onManageTeachers}><ReiconGlyph name="people" /></button>}
    </div> : <div className={styles.collectionFilters}>
    {filters&&areaSelect}
    {onManageTeachers?<div className={styles.videoToolbar}>
      {teacherTags}
      <button type="button" className={"icon-button "+styles.teacherManagerTrigger} aria-label={manageTeachers} title={manageTeachers} onClick={onManageTeachers}><ReiconGlyph name="people" /></button>
    </div>:teacherTags}
    </div>}
    {list.length>0?<div className={`training-workout-options ${collection?styles.collectionGrid:""}`} role="group" aria-label={english?"Training videos":"跟练视频"}>
      {list.map(video=>{
        const added=occupied.has(video.url);
        const checked=picked.some(item=>item.url===video.url);
        const areas=collection?video.bodyParts?.map(part=>trainingVideoAreaLabel(part,english)).join(" / "):"";
        const caption=<span className={styles.videoCaption}><strong>{video.title}</strong><small>{[video.teacher||(!video.group?(english?"Saved finds":"随手收藏"):""),areas,added?(english?"Already added":"已加入"):""].filter(Boolean).join(" · ")}</small></span>;
        const cover = <VideoCover cover={video.coverImage} />;
        return onAdd?<label className={`training-picker-row ${styles.videoChoice}`} key={video.url}><input type="checkbox" checked={added||checked} disabled={added||(!checked&&picked.length>=capacity)} onChange={()=>setSelected(checked?picked.filter(item=>item.url!==video.url):[...picked,video])}/>{cover}{caption}<Icon name="check"/></label>
          :<BrowsableVideo key={video.url} video={video} english={english} cover={cover} caption={caption} onEdit={onEdit} />;
      })}
    </div>:<p className="training-plan-hint">{english?"No matching videos.":"没有匹配的视频。"}</p>}
  </>;
  const footer=onAdd&&videos.length>0&&<div className="training-exercise-batch-footer">
      <span role="status">{!capacity?(english?"8 videos maximum":"已达 8 个视频上限"):english?`${picked.length} selected`:`已选 ${picked.length} 支`}</span>
      <button type="button" className="button secondary eva-paper-action" data-form-change disabled={!picked.length} onClick={()=>onAdd(appendTrainingVideos(existing,picked).map(video=>({...video,libraryId:picked.find(item=>item.url===video.url)?.entryId})))}>{english?`Add selected (${picked.length})`:`加入所选（${picked.length}）`}</button>
    </div>;
  return <TrainingPickerResults bounded={bounded} label={english?"Library results":"训练库结果"} footer={footer}>
    {collection?<div className={styles.collection}>
      <div className={styles.collectionLayout}>
        <div className={styles.collectionNav} role="group" aria-label={areaLabel}>
          {areaOptions.map(([key,label])=><button key={key} type="button" aria-pressed={area===key} onClick={()=>setArea(key)}>{label}</button>)}
        </div>
        <div className={styles.collectionContents}>{content}</div>
      </div>
    </div>:content}
  </TrainingPickerResults>;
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
