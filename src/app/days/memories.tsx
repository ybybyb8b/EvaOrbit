"use client";
import {useCallback,useEffect,useRef,useState} from "react";
import {BottomLogScope} from "@/components/bottom-log-core";
import {PageNavigationBackAction} from "@/components/page-navigation-heading";
import {PageHeader} from "@/components/page-header";
import {FormSheet} from "@/components/form-sheet";
import {Icon} from "@/components/icons";
import {QuickLogTrigger} from "@/components/quick-log-picker";
import {useLocale} from "@/components/locale-controller";
import {useBusinessRequest} from "@/components/business-request-context";
import {LocalRouteLink} from "@/local-trackers/routes";
import {memoryDay,type DayMemory,type DayPhoto} from "@/lib/day-memory";
import type {ImportantDate} from "@/lib/important-dates";
import {MemoryEditor} from "./memory-editor";
import styles from "./memory.module.css";

function openLog(id:number){window.dispatchEvent(new CustomEvent("eo:days-log",{detail:id}));}

export function EventLog({id}:{id:number}){
  return <QuickLogTrigger className={`text-button ${styles.log}`} onClick={()=>openLog(id)}/>;
}

function useMemories(id:number,latest:boolean){
  const request=useBusinessRequest(),generation=useRef(0);
  const [rows,setRows]=useState<DayMemory[]>([]),[more,setMore]=useState(false);
  const [state,setState]=useState<"ready"|"busy"|"failed">("busy");
  const load=useCallback(async(offset:number)=>{
    const current=++generation.current;

    try{
      const response=await request(`/api/important-dates/${id}/memories?${latest?"latest=1":"offset="+offset}`);
      if(!response.ok)throw Error();
      const result:DayMemory[]=await response.json();
      if(generation.current!==current)return;
      setRows(previous=>offset?[...previous,...result]:result);
      setMore(result.length===3);
      setState("ready");
    }catch{if(generation.current===current)setState("failed");}
  },[id,latest,request]);
  useEffect(()=>{
    const refresh=(e:Event)=>{if((e as CustomEvent).detail===id)void load(0);};
    window.addEventListener("eo:days-memories",refresh);
    const controller=new AbortController();
    queueMicrotask(()=>{if(!controller.signal.aborted)void load(0);});
    return ()=>{controller.abort();window.removeEventListener("eo:days-memories",refresh);};
  },[id,load]);
  return {rows,state,more,load:(offset:number)=>{setState("busy");return load(offset);}};
}

export function LatestMemory({item,onOpen}:{item:ImportantDate;onOpen:()=>void}){
  const {english}=useLocale(),{rows:[latest],state,load}=useMemories(item.id,true);

  return <>
    {state==="failed"?<button type="button" className="text-button" onClick={()=>void load(0)}>{english?"Retry loading memories":"重新加载回忆"}</button>:
      latest&&<button type="button" className={styles.latest} onClick={onOpen}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {latest.photos.length>0&&<img src={latest.photos[0].image} alt=""/>}
        <span><small>{english?"Latest memory":"最近回忆"} · {latest.date.replaceAll("-",".")}</small>
          <span className="user-content">{latest.note||latest.source?.excerpt}</span></span>
      </button>}

  </>;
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
  const [editing,setEditing]=useState<DayMemory>(),[photo,setPhoto]=useState<DayPhoto>();
  useEffect(()=>{
    function dismiss(e:Event){
      if(!(e.target instanceof Element)||e.target.closest("details"))return;
      document.querySelector<HTMLDetailsElement>("details[name=memory-actions][open]")?.removeAttribute("open");
    }
    document.addEventListener("pointerdown",dismiss);
    document.addEventListener("focusin",dismiss);
    return ()=>{document.removeEventListener("pointerdown",dismiss);document.removeEventListener("focusin",dismiss);};
  },[]);
  const Link=local?LocalRouteLink:"a";
  return <div className={`page ${styles.timeline}`}>
    <PageNavigationBackAction onBack={onBack}/>
    <PageHeader eyebrow="" title={<MemoryTitle title={`${english?"Memories":"纪念回忆"} · ${item.title}`}/>}/>
    <BottomLogScope onClick={()=>openLog(item.id)}/>
    <div className={styles.list}>

      {rows.map((row,index)=><div key={row.id}>
        {row.date.slice(0,4)!==rows[index-1]?.date.slice(0,4)&&<h3>{row.date.slice(0,4)}</h3>}
        <article>
          <header><time dateTime={row.date}>{row.date.replaceAll("-",".")} · {memoryDay(item.date,row.date,english)}</time>
            <details className={styles.more} name="memory-actions"
              onKeyDown={e=>{if(e.key==="Escape"){e.currentTarget.open=false;e.currentTarget.querySelector("summary")?.focus();}}}>
              <summary aria-label={english?"More actions":"更多操作"}><Icon name="more"/></summary>
              <button type="button" onClick={e=>{e.currentTarget.closest("details")!.open=false;setEditing(row);}}>{english?"Edit memory":"编辑回忆"}</button>
            </details></header>
          {row.note&&<p className="user-content">{row.note}</p>}
          {!!row.photos.length&&<div className={styles.photos}>{row.photos.map((p,i)=><button type="button" key={i} onClick={()=>setPhoto(p)}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img loading="lazy" src={p.image} alt={english?`Photo ${i+1}`:`照片 ${i+1}`}/>
          </button>)}</div>}
          {row.source&&<blockquote className="user-content">{row.source.excerpt}
            <Link href={`/chronicle/${row.source.id}`}>{english?"Open Chronicle":"查看纪事原文"} ↗</Link></blockquote>}
          {row.album&&/^https?:\/\//i.test(row.album)&&<a href={row.album} target="_blank" rel="noreferrer">{english?"Open album":"打开相册"} ↗</a>}
        </article>
      </div>)}
      {state==="busy"?<p role="status">{english?"Loading…":"加载中…"}</p>:state==="failed"||more?
        <button className="button secondary" type="button" onClick={()=>void load(state==="failed"?0:rows.length)}>{state==="failed"?(english?"Retry":"重试"):(english?"Earlier memories":"更早的回忆")}</button>:
        !rows.length&&<p>{english?"No memories":"暂无回忆"}</p>}
    </div>
    {editing&&<MemoryEditor eventId={item.id} entry={editing} initialDate={editing.date} onClose={()=>setEditing(undefined)}/>}
    {photo&&<FormSheet title={(english?"Taken · ":"拍摄日期 · ")+(photo.taken??(english?"Unknown":"未知"))} onClose={()=>setPhoto(undefined)} dirty={false}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img className={styles.full} src={photo.image} alt={item.title}/>
    </FormSheet>}
  </div>;
}
