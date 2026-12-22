"use client";
import { useCallback, useEffect, useState } from "react";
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
import Link from "next/link";
import { LocalRouteLink } from "@/local-trackers/routes";
import { useBusinessRequest } from "@/components/business-request-context";
import { relationPersonDisplayName } from "@/lib/relation-people-view";
import type { RelationPerson } from "@/lib/types";

function BirthdayPeople({dayId,local,english}:{dayId:number;local:boolean;english:boolean}){
  const request=useBusinessRequest();
  const [people,setPeople]=useState<Pick<RelationPerson,"id"|"name"|"nickname">[]>([]);
  useEffect(()=>{
    const controller=new AbortController();
    void request(`/api/relations/people?birthdayDayId=${dayId}`,{signal:controller.signal}).then(async response=>{
      if(!response.ok)return;
      const list=await response.json();
      if(!controller.signal.aborted&&Array.isArray(list))setPeople(list);
    }).catch(()=>{});
    return ()=>controller.abort();
  },[dayId,request]);
  if(!people.length)return null;
  const Navigate=local?LocalRouteLink:Link;
  return <div className={styles.birthdayPeople} aria-label={english?"Linked people":"关联人物"}>{people.map(person=><Navigate className="user-content" key={person.id} href={`/relations/${person.id}`}><Icon name="people"/>{relationPersonDisplayName(person)}</Navigate>)}</div>;
}

export function DatePreview({item,rect,today,onClose,onEdit,onMemories,local=false}:{onMemories:()=>void;item:ImportantDate;rect?:DOMRect;today:string;onClose:()=>void;onEdit:()=>void;local?:boolean}){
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
      <BirthdayPeople key={item.id} dayId={item.id} local={local} english={english}/>
      {item.note&&<p className={`${styles.previewNote} user-content`}>{item.note}</p>}
    </div>
  </FormSheet>
  {addingMemory&&<MemoryEditor key={item.id} eventId={item.id} eventTitle={item.title} initialDate={today} onClose={()=>setAddingMemory(false)}/>}
  </>;
}
