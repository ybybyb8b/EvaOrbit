"use client";
import {useEffect,useLayoutEffect,useRef,useState} from "react";
import {FormSheet} from "@/components/form-sheet";
import {Icon} from "@/components/icons";
import {memoryDay,type MemoryPhotoEntry} from "@/lib/day-memory";
import styles from "./memory.module.css";
import {useBusinessRequest} from "@/components/business-request-context";
import {viewMemoryOriginal} from "./memory-r2-upload";

const monthName=(month:string,english:boolean,includeYear:boolean)=>new Intl.DateTimeFormat(english?"en-US":"zh-CN",{
  timeZone:"UTC",month:"long",...(includeYear?{year:"numeric"}:{})
}).format(new Date(month+"-01T00:00:00Z"));
export const wallPhotoKey=(entry:MemoryPhotoEntry)=>entry.memoryId+"-"+entry.index;
export type WallPosition={key?:string;offset:number;top:number};

function scrollOwner(element:HTMLElement){
  for(let parent=element.parentElement;parent&&parent!==document.body;parent=parent.parentElement){
    if(/^(auto|scroll|overlay)$/.test(getComputedStyle(parent).overflowY))return parent;
  }
  return window;
}
const scrollTop=(owner:HTMLElement|Window)=>owner instanceof HTMLElement?owner.scrollTop:owner.scrollY;

type GalleryProps={photos:MemoryPhotoEntry[];start:string;english:boolean;readPosition:()=>WallPosition|null;savePosition:(position:WallPosition)=>void;onOpen:(entry:MemoryPhotoEntry)=>void};
export function MemoryPhotoGallery({photos,start,english,readPosition,savePosition,onOpen}:GalleryProps){
  const root=useRef<HTMLDivElement>(null);
  const snapshot=useRef<()=>void>(()=>{});
  const [visibleMonth,setVisibleMonth]=useState("");
  const [canReturn,setCanReturn]=useState(false);
  const groups=new Map<string,MemoryPhotoEntry[]>();
  for(const entry of photos){
    const month=entry.date.slice(0,7);
    const group=groups.get(month);
    if(group)group.push(entry);else groups.set(month,[entry]);
  }
  useLayoutEffect(()=>{
    const element=root.current;
    const saved=readPosition();
    if(!element||!saved)return;
    const owner=scrollOwner(element);
    const anchor=saved.key?element.querySelector<HTMLElement>('[data-wall-photo="'+saved.key+'"]'):null;
    const top=anchor?scrollTop(owner)+anchor.getBoundingClientRect().top-saved.offset:saved.top;
    owner.scrollTo({top,behavior:"instant"});
  },[readPosition]);
  useEffect(()=>{
    const element=root.current;
    if(!element)return;
    const owner=scrollOwner(element);
    let frame=0,fade=0;
    function measure(showMonth:boolean){
      if(!element)return;
      const bound=owner instanceof HTMLElement?owner.getBoundingClientRect().top:0;
      const header=document.querySelector<HTMLElement>(".mobile-global-header");
      const line=Math.max(bound,header?.getBoundingClientRect().bottom??0)+12;
      const tiles=element.querySelectorAll<HTMLElement>("[data-wall-photo]");
      const current=[...tiles].find(tile=>tile.getBoundingClientRect().bottom>line);
      savePosition({key:current?.dataset.wallPhoto,offset:current?.getBoundingClientRect().top??0,top:scrollTop(owner)});
      setCanReturn(element.getBoundingClientRect().top<line-160);
      if(!showMonth)return;
      const section=[...element.querySelectorAll<HTMLElement>("[data-wall-month]")].find(group=>group.getBoundingClientRect().bottom>line);
      setVisibleMonth(section?.dataset.wallMonth??"");
      window.clearTimeout(fade);
      fade=window.setTimeout(()=>setVisibleMonth(""),800);
    }
    snapshot.current=()=>measure(false);
    function scroll(){
      if(frame)return;
      frame=window.requestAnimationFrame(()=>{frame=0;measure(true);});
    }
    measure(false);
    owner.addEventListener("scroll",scroll,{passive:true});
    return ()=>{
      owner.removeEventListener("scroll",scroll);
      window.cancelAnimationFrame(frame);window.clearTimeout(fade);
    };
  },[savePosition,photos.length]);

  function backToTop(){
    const element=root.current;
    if(!element)return;
    element.focus({preventScroll:true});
    scrollOwner(element).scrollTo({top:0,behavior:window.matchMedia("(prefers-reduced-motion: reduce)").matches?"instant":"smooth"});
  }
  let year="";
  return <div className={styles.wallGallery} ref={root} tabIndex={-1} aria-label={english?"Photo wall":"照片墙"}>
    {[...groups].map(([month,entries])=>{
      const sameYear=year===month.slice(0,4);
      year=month.slice(0,4);
      return <section key={month} className={styles.wallMonth} data-wall-month={month}>
        <h3>{monthName(month,english,!sameYear)}</h3>
        <ul className={styles.photoWall} aria-label={english?"Photos from this date":"这个日子的照片"}>
          {entries.map(entry=>{
            const day=memoryDay(start,entry.date,english);
            return <li key={wallPhotoKey(entry)}>
              <button type="button" className={styles.wallTile} data-wall-photo={wallPhotoKey(entry)} onClick={()=>{snapshot.current();onOpen(entry);}}
                aria-label={english?"View photo · "+entry.date+" · "+day:"查看照片 · "+entry.date+" · "+day}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img loading="lazy" decoding="async" src={entry.photo.image} alt=""/>
                <span className={styles.wallDay}>{day}</span>
              </button>
            </li>;
          })}
        </ul>
      </section>;
    })}
    {visibleMonth&&<span aria-hidden="true" className={styles.wallMonthHint}>{monthName(visibleMonth,english,true)}</span>}
    {canReturn&&<button type="button" className={styles.wallBackTop} aria-label={english?"Back to top":"回到顶部"} onClick={backToTop}><Icon name="chevronDown"/></button>}
  </div>;
}

type ViewerProps={
  eventId:number;entry:MemoryPhotoEntry;entries:MemoryPhotoEntry[];title:string;start:string;english:boolean;
  onChange:(entry:MemoryPhotoEntry)=>void;onClose:()=>void;onViewMemory?:()=>void;onEditMemory?:()=>void;
};
export function MemoryPhotoViewer({eventId,entry,entries,title,start,english,onChange,onClose,onViewMemory,onEditMemory}:ViewerProps){
  const finger=useRef<{x:number;y:number}|null>(null);
  const request=useBusinessRequest(),[original,setOriginal]=useState<{asset:string;url:string}|null>(null);
  useEffect(()=>{const asset=entry.photo.asset;if(!asset)return;let alive=true;void viewMemoryOriginal(request,eventId,entry.memoryId,entry.index).then(url=>{if(alive)setOriginal({asset,url});}).catch(()=>{});return()=>{alive=false;};},[request,eventId,entry.memoryId,entry.index,entry.photo.asset]);
  const index=entries.findIndex(photo=>wallPhotoKey(photo)===wallPhotoKey(entry));
  const prev=index>0?entries[index-1]:undefined;
  const next=index>=0?entries[index+1]:undefined;
  useEffect(()=>{
    const keys=(event:KeyboardEvent)=>{
      if(event.altKey||event.ctrlKey||event.metaKey||event.defaultPrevented)return;
      const target=event.key==="ArrowLeft"?prev:event.key==="ArrowRight"?next:undefined;
      if(target){event.preventDefault();onChange(target);}
    };
    window.addEventListener("keydown",keys);
    return ()=>window.removeEventListener("keydown",keys);
  },[prev,next,onChange]);
  return <FormSheet className={`centered-modal ${styles.memoryReader}`} closeIcon={<Icon name="close"/>} title={english?"Memory photo":"回忆照片"} onClose={onClose} dirty={false}
    headerAccessory={onEditMemory&&<button type="button" className={styles.editMemory} aria-label={english?"Edit memory":"编辑回忆"}
      onClick={onEditMemory}><Icon name="edit"/></button>}>
    <div className={styles.wallViewer} onTouchStart={event=>{
      const touch=event.touches[0];finger.current=event.touches.length===1?{x:touch.clientX,y:touch.clientY}:null;
    }} onTouchCancel={()=>{finger.current=null;}} onTouchEnd={event=>{
      const origin=finger.current;finger.current=null;
      const touch=event.changedTouches[0];if(!origin||!touch||event.touches.length)return;
      const dx=touch.clientX-origin.x,dy=touch.clientY-origin.y;
      if(Math.abs(dx)<45||Math.abs(dx)<Math.abs(dy)*1.3)return;
      const target=dx<0?next:prev;
      if(target)onChange(target);
    }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img key={wallPhotoKey(entry)} className={styles.full} src={original&&original.asset===entry.photo.asset?original.url:entry.photo.image} onError={()=>setOriginal(null)} alt={title} draggable={false}/>
    </div>
    <div className={styles.photoCaption}>
      <span>{entry.photo.taken?(english?"Taken":"拍摄日期"):(english?"Memory date":"回忆日期")} · <time dateTime={entry.date}>{entry.date.replaceAll("-",".")}</time></span>
      <span>{memoryDay(start,entry.date,english)}</span>
      {onViewMemory&&<button type="button" className="text-button" onClick={onViewMemory}>{english?"View memory":"查看原回忆"}</button>}
    </div>
    {entries.length>1&&<div className={styles.wallViewerNavigation}>
      <button className={styles.wallPrev} type="button" disabled={!prev} aria-label={english?"Previous photo":"上一张"} onClick={()=>prev&&onChange(prev)}><Icon name="chevronDown"/></button>
      <span aria-live="polite">{index+1} / {entries.length}</span>
      <button className={styles.wallNext} type="button" disabled={!next} aria-label={english?"Next photo":"下一张"} onClick={()=>next&&onChange(next)}><Icon name="chevronDown"/></button>
    </div>}
  </FormSheet>;
}
