"use client";
import { useCallback, useState } from "react";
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
  const {english}=useLocale();
  const photo=useDateBackgroundImage(item);
  const [addingMemory,setAddingMemory]=useState(false);
  const setPreviewOrigin=useCallback((node:HTMLDivElement|null)=>{
    const card=node?.firstElementChild;
    if(!node||!rect||!card)return;
    const target=card.getBoundingClientRect();
    if(!target.width||!target.height)return;
    node.style.setProperty("--preview-origin",`translate(${rect.left-target.left}px,${rect.top-target.top}px) scale(${rect.width/target.width},${rect.height/target.height})`);
  },[rect]);
  return <><FormSheet bare closeIcon={<Icon name="close"/>} headerAccessory={<><QuickLogTrigger className="text-button" label={english?"Add memory":"新增回忆"} onClick={()=>setAddingMemory(true)}/><button type="button" className="text-button" aria-label={english?"Edit date":"编辑日子"} onClick={onEdit}><Icon name="edit"/></button></>} className={styles.photoPreview} title={english?"Date preview":"日子预览"} onClose={onClose} dirty={false}>
    <div className={styles.previewStack} ref={setPreviewOrigin}>
      <DateExpandedCard item={item} today={today} english={english} photo={photo}/>
      <LatestMemory item={item} onOpen={onMemories}/>
      {item.note&&<p className={`${styles.previewNote} user-content`}>{item.note}</p>}
    </div>
  </FormSheet>
  {addingMemory&&<MemoryEditor key={item.id} eventId={item.id} initialDate={today} onClose={()=>setAddingMemory(false)}/>}
  </>;
}
