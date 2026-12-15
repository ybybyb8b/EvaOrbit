"use client";
import { useRef, useState } from "react";
import { FormSheet } from "@/components/form-sheet";
import { Icon } from "@/components/icons";
import { useLocale } from "@/components/locale-controller";
import { type ImportantDate } from "@/lib/important-dates";
import { useDateBackgroundImage } from "./date-background";
import { DateExpandedCard } from "./date-expanded-card";
import { LatestMemory } from "./memories";
import { MemoryEditor } from "./memory-editor";
import { QuickLogTrigger } from "@/components/quick-log-picker";
import styles from "./days.module.css";

export function DatePreview({item,rect,today,onClose,onEdit,onMemories}:{onMemories:()=>void;item:ImportantDate;rect?:DOMRect;today:string;onClose:()=>void;onEdit:()=>void}){
  const {english}=useLocale(),animated=useRef(false);
  const photo=useDateBackgroundImage(item);
  const [addingMemory,setAddingMemory]=useState(false);
  return <><FormSheet bare closeIcon={<Icon name="close"/>} headerAccessory={<><QuickLogTrigger className="text-button" label={english?"Add memory":"添加回忆"} onClick={()=>setAddingMemory(true)}/><button type="button" className="text-button" aria-label={english?"Edit date":"编辑日子"} onClick={onEdit}><Icon name="edit"/></button></>} className={styles.photoPreview} title={english?"Date preview":"日子预览"} onClose={onClose} dirty={false}>
    <DateExpandedCard item={item} today={today} english={english} photo={photo} cardRef={node=>{
      if(!node||!rect||animated.current)return;animated.current=true;
      const target=node.getBoundingClientRect(),reduce=window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      const transform=`translate(${rect.left+rect.width/2-target.left-target.width/2}px,${rect.top+rect.height/2-target.top-target.height/2}px) scale(${rect.width/target.width},${rect.height/target.height})`;
      node.style.setProperty("--preview-origin",transform);
      if(!reduce)node.animate([{transform,opacity:.5},{transform:"none",opacity:1}],{duration:280,easing:"cubic-bezier(0.23, 1, 0.32, 1)"});
    }}/>
    <LatestMemory item={item} onOpen={onMemories}/>
    {item.note&&<p className={`${styles.previewNote} user-content`}>{item.note}</p>}
  </FormSheet>
  {addingMemory&&<MemoryEditor key={item.id} eventId={item.id} initialDate={today} onClose={()=>setAddingMemory(false)}/>}
  </>;
}
