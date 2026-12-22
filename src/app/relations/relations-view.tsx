"use client";
import {useRelationsData} from "@/components/relations-data-context";
import {useFormPreview} from "@/components/form-preview";
import { useRememberedState } from "@/components/use-remembered-state";
import { useServerDataState, useDataRefresh } from "@/components/use-data-refresh";
import { PageLogAction } from "@/components/bottom-log-core";

import {RelationsLink as Link} from "@/components/relations-data-context";
import { useEffect, useMemo, useState } from "react";
import Image from "next/image";
import {relationPhotoStyle} from "@/lib/relation-photo-crop";
import { FormSheet } from "@/components/form-sheet";
import { Icon } from "@/components/icons";
import { PageHeading as PageHeader } from "@/components/page-heading";
import { useLocale } from "@/components/locale-controller";
import { dateInEvaOrbit } from "@/lib/time";
import { daysSinceRelationMeeting, filterRelationPeople, relationLabelSuggestions, relationPersonDisplayName, sortRelationPeople, type RelationPeopleSort, type RelationshipStatusFilter } from "@/lib/relation-people-view";
import type { RelationPersonSummary } from "@/lib/types";
import { RelationEventEditor } from "./relation-event-editor";
import { RelationPersonEditor } from "./relation-person-editor";
import styles from "./relations-layout.module.css";

const preferenceKey="evaorbit.relations.view.v1";
const amount=(n:number)=>`¥${(Math.abs(n)/100).toFixed(2)}`;
const eventLabel:Record<string,string>={expense:"支出",gift:"礼物",repayment:"还款",favor:"人情",interaction:"互动"};
const sortLabel:Record<RelationPeopleSort,string>={last_met:"最近见面",latest_event:"最近往来",closeness:"亲近程度",name:"姓名"};
const dateLabel=(value:string,hasTime:boolean|null)=>hasTime?new Date(value).toLocaleString():new Date(value).toLocaleDateString();
const printBirthday=(person:RelationPersonSummary)=>{const date=person.birthdayDayId?null:person.birthday;const match=date?.match(/^\d{4}-(\d{2})-(\d{2})/);return match?`${Number(match[1])}.${Number(match[2])}`:null;};

function meetingCaption(days:number,english:boolean){
  if(days===0)return english?"Met today":"今天见过";
  return english?`Met ${days}d ago`:`${days} 天没见`;
}

function sortedContext(person:RelationPersonSummary,sort:RelationPeopleSort,english:boolean){
  if(sort!=="latest_event")return null;
  const last=person.latestEvent;
  if(!last)return null;
  const typeEn=({expense:"Expense",gift:"Gift",repayment:"Repayment",favor:"Favor",interaction:"Interaction"} as Record<string,string>)[last.eventType];
  const typeZh=eventLabel[last.eventType];
  const type=english?typeEn:typeZh;
  const title=last.title.trim();
  const context=!title||title===typeZh||title===typeEn?type:title;
  return `${context} · ${dateLabel(last.occurredAt,last.occurredHasExplicitTime)}`;
}

function ViewOptions({sort,status,onSort,onStatus,english}:{sort:RelationPeopleSort;status:RelationshipStatusFilter;onSort:(value:RelationPeopleSort)=>void;onStatus:(value:RelationshipStatusFilter)=>void;english:boolean}){
  const sorts:[RelationPeopleSort,string][]=[["last_met",english?"Last met":"最近见面"],["latest_event",english?"Latest exchange":"最近往来"],["closeness",english?"Closeness":"亲近程度"],["name",english?"Name":"姓名"]];
  const statuses:[RelationshipStatusFilter,string][]=[["all",english?"All":"全部"],["active",english?"Current":"当前关系"],["ended",english?"Ended":"已结束"]];
  return <div className="relations-view-options"><fieldset><legend>排序</legend>{sorts.map(([value,label])=><label key={value}><input type="radio" name="relations-sort" checked={sort===value} onChange={()=>onSort(value)}/><span>{label}</span></label>)}</fieldset><fieldset><legend>关系状态</legend>{statuses.map(([value,label])=><label key={value}><input type="radio" name="relations-status" checked={status===value} onChange={()=>onStatus(value)}/><span>{label}</span></label>)}</fieldset><p>搜索范围包含所有未归档人物，也包括已结束的关系。</p></div>;
}

export function RelationsView({initialPeople}:{initialPeople:RelationPersonSummary[]}){
  const {read}=useRelationsData();const previewOnly=useFormPreview();
  useDataRefresh("/relations", () => load());
  const{english}=useLocale();
  const[today,setToday]=useState(()=>dateInEvaOrbit());
  useEffect(()=>{
    const refresh=()=>setToday(dateInEvaOrbit());
    const timer=window.setInterval(refresh,60_000);
    window.addEventListener("focus",refresh);
    return()=>{window.clearInterval(timer);window.removeEventListener("focus",refresh);};
  },[]);
  const[people,setPeople]=useServerDataState(initialPeople),[query,setQuery]=useRememberedState("RelationsView:query", "");
  const[sort,setSort]=useState<RelationPeopleSort>("latest_event"),[status,setStatus]=useRememberedState<RelationshipStatusFilter>("RelationsView:status", "active"),[preferenceReady,setPreferenceReady]=useState(false);
  const[panel,setPanel]=useState<"person"|"event"|"view"|null>(null),[busy,setBusy]=useState(false);
  useEffect(()=>{const frame=window.requestAnimationFrame(()=>{try{const saved=JSON.parse(localStorage.getItem(preferenceKey)??"null") as {sort?:RelationPeopleSort;status?:RelationshipStatusFilter}|null;if(saved?.sort&&["last_met","latest_event","closeness","name"].includes(saved.sort))setSort(saved.sort);if(saved?.status&&["all","active","ended"].includes(saved.status))setStatus(saved.status);}catch{}setPreferenceReady(true);});return()=>window.cancelAnimationFrame(frame);},[setStatus]);
  useEffect(()=>{if(preferenceReady)localStorage.setItem(preferenceKey,JSON.stringify({sort,status}));},[preferenceReady,sort,status]);
  const visible=useMemo(()=>sortRelationPeople(filterRelationPeople(people,query,status),sort),[people,query,sort,status]);
  const relationshipSuggestions=useMemo(()=>relationLabelSuggestions(people),[people]);
  async function load(){const response=await read("/api/relations/people");if(response.ok)setPeople(await response.json());}
  const close=()=>setPanel(null);
  return <div className={`page relations-page ${styles.directory}`}><PageHeader eyebrow={english?"LIFE":"生活"} title="Relations" action={<div className="page-actions"><button className="button secondary" onClick={()=>setPanel("person")}><Icon name="plus"/>{english?"Add person":"新增人物"}</button><PageLogAction label="记录往来" className="button primary" onClick={()=>setPanel("event")}><Icon name="plus"/>{english?"Record exchange":"记录往来"}</PageLogAction></div>}/><div className="relations-toolbar"><label className="relations-search"><Icon name="search"/><input aria-label={english?"Search people":"搜索人物"} placeholder={english?"Search people…":"搜索人物…"} value={query} onChange={event=>setQuery(event.target.value)}/></label><button className="relations-view-button" type="button" onClick={()=>setPanel("view")} aria-label={english?"Sort and filter people":"排序和筛选人物"}><Icon name="more" variant="stroke"/><span>{english?({last_met:"Last met",latest_event:"Latest exchange",closeness:"Closeness",name:"Name"} as Record<RelationPeopleSort,string>)[sort]:sortLabel[sort]}{status!=="all"?` · ${english?(status==="active"?"Current":"Ended"):(status==="active"?"当前":"已结束")}`:""}</span></button></div>{visible.length?<div className="relation-person-list">{visible.map(person=>{const displayName=relationPersonDisplayName(person), context=sortedContext(person,sort,english), birthday=printBirthday(person), daysSinceMeeting=daysSinceRelationMeeting(person.lastMetAt,today);return <Link href={`/relations/${person.id}`} className="relation-person-row" key={person.id}><span className="relation-avatar" data-no-photo={!person.photoPath}>{person.photoPath?<Image src={person.photoPath} alt="" fill unoptimized sizes="(max-width: 720px) 50vw, 210px" style={relationPhotoStyle(person.photoCrop)}/>:<strong aria-hidden="true">{Array.from(displayName)[0]}</strong>}{daysSinceMeeting!==null&&<time className={styles.meetingTag} data-relation-meeting dateTime={person.lastMetAt??undefined} title={person.lastMetAt?`${english?"Last met":"上次见面"} · ${dateInEvaOrbit(new Date(person.lastMetAt))}`:undefined}>{meetingCaption(daysSinceMeeting,english)}</time>}{person.relationLabel&&<em className={`${styles.printLabel} user-content`}>{person.relationLabel}</em>}</span><span className="relation-person-copy"><span className={styles.printCaption}><strong className="user-content" title={person.nickname?person.name:undefined}>{displayName}</strong>{birthday&&<small aria-label={english?`Birthday ${birthday}`:`生日 ${birthday}`}>{birthday}</small>}</span>{person.relationshipStatus==="ended"&&<span className="relation-person-tags"><em className="relation-person-ended">{english?"Ended":"已结束"}</em></span>}{context&&<span className="relation-person-meta"><small>{context}</small></span>}</span>{person.balance.settlementMinor!==0&&<span className="relation-attention"><em>{english?(person.balance.settlementMinor>0?"To collect":"To repay"):(person.balance.settlementMinor>0?"待收":"待还")} {amount(person.balance.settlementMinor)}</em></span>}</Link>})}</div>:<div className="empty-state"><span className="empty-icon"><Icon name="people"/></span><h2>{english?(query?"No matching people":"No people yet"):(query?"没有匹配的人物":"当前没有人物")}</h2><p>{english?(query?"Try another name or relationship label.":"Adjust the relationship filter or add a person."):(query?"换个姓名或关系标签试试。":"调整关系状态筛选，或新增人物。")}</p>{!query&&<button className="button primary" onClick={()=>setPanel("person")}>{english?"Add person":"新增人物"}</button>}</div>}{panel==="person"&&<FormSheet title={english?"Add person":"新增人物"} onClose={close} submitLabel={english?"Save person":"保存人物"} busy={busy} submitDisabled={previewOnly}><RelationPersonEditor relationshipSuggestions={relationshipSuggestions} onBusy={setBusy} onSaved={()=>{close();void load();}}/></FormSheet>}{panel==="event"&&<FormSheet title={english?"Record exchange":"记录往来"} onClose={close} submitLabel={english?"Save exchange":"保存往来"} busy={busy} submitDisabled={previewOnly}><RelationEventEditor people={people} onBusy={setBusy} onSaved={()=>{close();void load();}}/></FormSheet>}{panel==="view"&&<FormSheet title={english?"Sort & filter":"排序与筛选"} onClose={close} dirty={false}><ViewOptions sort={sort} status={status} onSort={setSort} onStatus={setStatus} english={english}/></FormSheet>}</div>;
}
