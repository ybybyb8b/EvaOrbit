"use client";
import {useCallback,useEffect,useRef,useState,useSyncExternalStore} from "react";
import {BottomLogScope} from "@/components/bottom-log-core";
import {PageNavigationBackAction} from "@/components/page-navigation-heading";
import {PageHeader} from "@/components/page-header";
import {Icon} from "@/components/icons";
import {useLocale} from "@/components/locale-controller";
import {useBusinessRequest} from "@/components/business-request-context";
import {FormSheet} from "@/components/form-sheet";
import {memorySourcePassages,memorySourceSummary,memoryDay,memoryPhotoWall,photosForMemory,type DayMemory,type DayMemorySource,type MemoryPhotoEntry} from "@/lib/day-memory";
import type {ImportantDate} from "@/lib/important-dates";
import {dateInEvaOrbit} from "@/lib/time";
import {MemoryEditor} from "./memory-editor";
import {MemoryPhotoGallery,MemoryPhotoViewer,wallPhotoKey,type WallPosition} from "./memory-photo-gallery";
import styles from "./memory.module.css";

const oneLeafShortcut="存到一叶日记";
const subscribeToDevice=()=>()=>{};
const isAppleMobile=()=>/iPhone|iPad|iPod/.test(navigator.userAgent)||(navigator.platform==="MacIntel"&&navigator.maxTouchPoints>1);
const serverDevice=()=>false;

function useMemories(id:number,latest:boolean){
  const request=useBusinessRequest(),generation=useRef(0),failedOffset=useRef(0),loading=useRef(false);
  const [rows,setRows]=useState<DayMemory[]>([]),[more,setMore]=useState(false);
  const [state,setState]=useState<"ready"|"busy"|"failed">("busy");
  const load=useCallback(async(offset=failedOffset.current)=>{
    if(offset>0&&loading.current)return;
    const current=++generation.current;
    loading.current=true;
    setState("busy");
    try{
      const response=await request(`/api/important-dates/${id}/memories?${latest?"latest=1":"offset="+offset}`);
      if(!response.ok)throw Error();
      const result:DayMemory[]=await response.json();
      if(generation.current!==current)return;
      setRows(previous=>offset?[...previous,...result]:result);
      setMore(result.length===3);
      setState("ready");
    }catch{if(generation.current===current){failedOffset.current=offset;setState("failed");}}
    finally{if(generation.current===current)loading.current=false;}
  },[id,latest,request]);
  useEffect(()=>{
    const refresh=(e:Event)=>{if((e as CustomEvent).detail===id)void load(0);};
    window.addEventListener("eo:days-memories",refresh);
    const controller=new AbortController();
    queueMicrotask(()=>{if(!controller.signal.aborted)void load(0);});
    return ()=>{controller.abort();window.removeEventListener("eo:days-memories",refresh);};
  },[id,load]);
  return {rows,state,more,load};
}

export function LatestMemory({item,onOpen}:{item:ImportantDate;onOpen:()=>void}){
  const {english}=useLocale(),{rows:[latest],state,load}=useMemories(item.id,true);

  if(state==="failed")return <button type="button" className={styles.latest} onClick={()=>void load(0)}>{english?"Retry loading memories":"重新加载回忆"}</button>;
  if(!latest)return state==="busy"?<div className={styles.latest} aria-hidden="true"/>:null;
  return <button type="button" className={styles.latest} onClick={onOpen}>
    {/* eslint-disable-next-line @next/next/no-img-element */}
    {latest.photos.length>0&&<img src={latest.photos[0].image} width={34} height={34} alt=""/>}
    <span><small>{english?"Latest memory":"最近回忆"} · <time dateTime={latest.date}>{latest.date.replaceAll("-",".")}</time></small>
      <span className="user-content">{latest.note||(latest.source?memorySourceSummary(latest.source):null)}</span></span>
  </button>;
}

function MemoryTitle({title}:{title:string}){
  return <span className={styles.title} ref={node=>{
    const header=node?.closest<HTMLElement>(".mobile-global-header");
    const main=header?.closest(".app-shell")?.querySelector<HTMLElement>(".main-content");
    if(!header||!main)return;
    const update=()=>main.style.setProperty("--days-navigation-height",header.offsetHeight+"px");
    const observer=new ResizeObserver(update);
    observer.observe(header);
    update();
    return ()=>{observer.disconnect();main.style.removeProperty("--days-navigation-height");};
  }}>{title}</span>;
}

export function Timeline({item,local,onBack}:{item:ImportantDate;local:boolean;onBack:()=>void}){
  const {english}=useLocale(),{rows,more,state,load}=useMemories(item.id,false);
  const [view,setView]=useState<"timeline"|"photos">("timeline");
  const [editing,setEditing]=useState<DayMemory|"new">(),[photo,setPhoto]=useState<MemoryPhotoEntry>();
  const [excerpt,setExcerpt]=useState<DayMemorySource>();
  const memoryToReveal=useRef<number>(null);
  const appleMobile=useSyncExternalStore(subscribeToDevice,isAppleMobile,serverDevice);
  const canSendToOneLeaf=local||appleMobile;
  const photos=view==="photos"?memoryPhotoWall(rows):[];
  const wallTail=useRef<HTMLDivElement>(null);
  const wallPosition=useRef<WallPosition>(null);
  const readWallPosition=useCallback(()=>wallPosition.current,[]);
  const saveWallPosition=useCallback((position:WallPosition)=>{wallPosition.current=position;},[]);
  const sourceMemory=photo&&rows.find(row=>row.id===photo.memoryId);
  const viewerPhotos=view==="photos"?photos:sourceMemory?photosForMemory(sourceMemory):[];
  const viewerIndex=photo?viewerPhotos.findIndex(entry=>wallPhotoKey(entry)===wallPhotoKey(photo)):-1;
  const wallAutoLoad=view==="photos"&&typeof IntersectionObserver!=="undefined";
  const watchWallTail=wallAutoLoad&&state==="ready"&&more&&!photo&&!editing&&!excerpt;
  useEffect(()=>{
    const tail=wallTail.current;
    if(!watchWallTail||!tail)return;
    const observer=new IntersectionObserver(entries=>{
      if(!entries.some(entry=>entry.isIntersecting))return;
      observer.disconnect();
      void load(rows.length);
    },{rootMargin:"0px 0px 180px 0px"});
    observer.observe(tail);
    return ()=>observer.disconnect();
  },[watchWallTail,load,rows.length]);
  useEffect(()=>{
    if(view!=="photos"||!photo||!more||state!=="ready"||viewerIndex<0||viewerIndex<viewerPhotos.length-2)return;
    const request=window.setTimeout(()=>void load(rows.length),0);
    return ()=>window.clearTimeout(request);
  },[view,photo,more,state,viewerIndex,viewerPhotos.length,load,rows.length]);
  useEffect(()=>{
    if(view!=="timeline"||memoryToReveal.current===null)return;
    const target=document.getElementById(`day-memory-${item.id}-${memoryToReveal.current}`);
    memoryToReveal.current=null;
    if(target){target.focus({preventScroll:true});target.scrollIntoView({block:"nearest"});}
  },[view,item.id]);
  useEffect(()=>{
    function dismiss(e:Event){
      if(!(e.target instanceof Element)||e.target.closest("details"))return;
      document.querySelector<HTMLDetailsElement>("details[name=memory-actions][open]")?.removeAttribute("open");
    }
    document.addEventListener("pointerdown",dismiss);
    document.addEventListener("focusin",dismiss);
    return ()=>{document.removeEventListener("pointerdown",dismiss);document.removeEventListener("focusin",dismiss);};
  },[]);
  const excerptTitle=english?"Chronicle excerpt":"纪事摘录";
  return <div className={`page ${styles.timeline}`}>
    <PageNavigationBackAction onBack={onBack}/>
    <PageHeader eyebrow="" title={<MemoryTitle title={`${english?"Memories":"纪念回忆"} · ${item.title}`}/>}/>
    <BottomLogScope label={english?"Add memory":"新增回忆"} onClick={()=>setEditing("new")}/>
    <div className={`segmented ${styles.memoryViews}`} role="group" aria-label={english?"Memory view":"回忆视图"}>
      <button type="button" className={view==="timeline"?"active":undefined} aria-pressed={view==="timeline"} onClick={()=>setView("timeline")}>{english?"Timeline":"时间轴"}</button>
      <button type="button" className={view==="photos"?"active":undefined} aria-pressed={view==="photos"} onClick={()=>setView("photos")}>{english?"Photo wall":"照片墙"}</button>
    </div>
    {view==="timeline"?<div className={styles.list}>

      {rows.map((row,index)=><div key={row.id}>
        {row.date.slice(0,4)!==rows[index-1]?.date.slice(0,4)&&<h3>{row.date.slice(0,4)}</h3>}
        <article id={`day-memory-${item.id}-${row.id}`} tabIndex={-1}>
          <header><time dateTime={row.date}>{row.date.replaceAll("-",".")} · {memoryDay(item.date,row.date,english)}</time>
            <div className={styles.memoryActions}>
              <button type="button" className={styles.editMemory} aria-label={english?"Edit memory":"编辑回忆"}
                onClick={()=>setEditing(row)}><Icon name="edit"/></button>
              {canSendToOneLeaf&&row.note?.trim()&&<details className={styles.more} name="memory-actions"
              onKeyDown={e=>{if(e.key==="Escape"){e.currentTarget.open=false;e.currentTarget.querySelector("summary")?.focus();}}}>
              <summary aria-label={english?"More actions":"更多操作"}><Icon name="more"/></summary>
              <div className={styles.actionPanel}>
                <a
                  href={`shortcuts://run-shortcut?name=${encodeURIComponent(oneLeafShortcut)}&input=text&text=${encodeURIComponent(row.note)}`}
                  onClick={e=>{e.currentTarget.closest("details")!.open=false;}}
                >{english?"Save to OneLeaf Diary":"存到一叶日记"}</a>
              </div>
            </details>}
            </div></header>
          {row.note&&<p className="user-content">{row.note}</p>}
          {!!row.photos.length&&<div className={styles.photos}>{photosForMemory(row).map(entry=><button type="button" key={entry.index} onClick={()=>setPhoto(entry)}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img loading="lazy" src={entry.photo.image} alt={english?`Photo ${entry.index+1}`:`照片 ${entry.index+1}`}/>
          </button>)}</div>}
          {row.source&&<button type="button" className={styles.excerptPreview} aria-haspopup="dialog" aria-label={excerptTitle}
            onClick={()=>setExcerpt(row.source??undefined)}><span className={`${styles.sourceSummary} user-content`}>{memorySourceSummary(row.source)}</span></button>}
          {row.album&&/^https?:\/\//i.test(row.album)&&<a href={row.album} target="_blank" rel="noreferrer">{english?"Open album":"打开相册"} ↗</a>}
        </article>
      </div>)}
    </div>:<MemoryPhotoGallery photos={photos} start={item.date} english={english} readPosition={readWallPosition} savePosition={saveWallPosition} onOpen={setPhoto}/>}
    <div className={styles.moreResults}>
      {state==="busy"?<p role="status">{english?"Loading…":"加载中…"}</p>:state==="failed"||(more&&!wallAutoLoad)?
        <button className="button secondary" type="button" onClick={()=>void (state==="failed"?load():load(rows.length))}>
          {state==="failed"?(english?"Retry":"重试"):view==="photos"?(english?"Earlier photos":"更多照片"):(english?"Earlier memories":"更早的回忆")}
        </button>:
        view==="photos"?!more&&!photos.length&&<p>{english?"No photos yet":"还没有照片"}</p>:
        !rows.length&&<p>{english?"No memories":"暂无回忆"}</p>}
    </div>
    {wallAutoLoad&&more&&<div ref={wallTail} className={styles.wallTail} aria-hidden="true"/>}
    {editing&&<MemoryEditor eventId={item.id} eventTitle={item.title} entry={editing==="new"?undefined:editing} initialDate={editing==="new"?dateInEvaOrbit():editing.date} onClose={()=>setEditing(undefined)}/>}
    {excerpt&&<FormSheet className={`centered-modal ${styles.memoryReader}`} closeIcon={<Icon name="close"/>}
      title={excerptTitle} dirty={false} onClose={()=>setExcerpt(undefined)}>
      <div className={styles.excerptRead}>{memorySourcePassages(excerpt).map((passage,index)=><p className="user-content" key={index}>{passage}</p>)}</div>
    </FormSheet>}
    {photo&&<MemoryPhotoViewer eventId={item.id} entry={photo} entries={viewerPhotos} title={item.title} start={item.date} english={english}
      onChange={setPhoto} onClose={()=>setPhoto(undefined)} onEditMemory={sourceMemory?()=>{
        setPhoto(undefined);setEditing(sourceMemory);
      }:undefined} onViewMemory={view==="photos"?()=>{
        memoryToReveal.current=photo.memoryId;setPhoto(undefined);setView("timeline");
      }:undefined}/>}
  </div>;
}
