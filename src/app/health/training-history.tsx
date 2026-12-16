"use client";

import {useEffect, useMemo, useRef, useState, type ReactNode} from "react";
import {Calendar} from "reicon-react";
import {FormSheet} from "@/components/form-sheet";
import {useHealthData} from "@/components/health-data-context";
import type {TrainingLog} from "@/lib/types";
import {addCalendarInterval, dateInEvaOrbit} from "@/lib/time";
import styles from "./training-history.module.css";

type DateRows = {key:string; rows:TrainingLog[]; unavailable?:boolean};
const dayOf = (log:TrainingLog)=>dateInEvaOrbit(new Date(log.occurredAt));
const asDate = (day:string)=>new Date(day+"T12:00:00Z");
const byDate = (a:TrainingLog,b:TrainingLog)=>Date.parse(b.occurredAt)-Date.parse(a.occurredAt)||b.id-a.id;

export function TrainingHistory({today,seed,english,revision,renderRow}:{
  today:string;seed:TrainingLog[];english:boolean;revision:number;
  renderRow:(log:TrainingLog)=>ReactNode;
}) {
  const {read}=useHealthData();
  const [selected,setSelected]=useState<string|null>(null);
  const [open,setOpen]=useState(false);
  const [state,setState]=useState<DateRows|null>(null);
  const [attempt,setAttempt]=useState(0);
  const trigger=useRef<HTMLButtonElement>(null);
  const t=(en:string,zh:string)=>english?en:zh;
  const key=String(revision)+":"+attempt+":"+(selected??today);
  const result=state?.key===key?state:null;
  const fallback=useMemo(()=>[...seed].filter(row=>selected?dayOf(row)===selected:dayOf(row)<today).sort(byDate).slice(0,selected?100:3),[seed,selected,today]);
  const groups=useMemo(()=>{
    const dates=new Map<string,TrainingLog[]>();
    const rows=result?.unavailable||!result?fallback:result.rows;
    for(const log of rows){const day=dayOf(log); const group=dates.get(day)??[]; group.push(log);dates.set(day,group);}
    return [...dates];
  },[result,fallback]);
  useEffect(()=>{
    const controller=new AbortController();
    const url=selected?"/api/health/training?history=day&date="+encodeURIComponent(selected):"/api/health/training?history=recent";
    void read(url,{signal:controller.signal}).then(async response=>{
      if (!response.ok) throw new Error();
      const rows:TrainingLog[]=await response.json();
      if (!Array.isArray(rows)) throw new Error();
      if(!controller.signal.aborted)setState({key,rows:rows.filter(row=>selected?dayOf(row)===selected:dayOf(row)<today).sort(byDate).slice(0,selected?100:3)});
    }).catch(()=>{if(!controller.signal.aborted)setState({key,rows:[],unavailable:true});});
    return ()=>controller.abort();
  },[read,selected,today,key]);

  const locale=t("en","zh-CN");
  const displayDate=(day:string)=>new Intl.DateTimeFormat(locale,{year:"numeric",month:"short",day:"numeric",timeZone:"UTC"}).format(asDate(day));
  return <section className={styles.history} aria-label={t("Training history","训练历史")}>
    <header className={styles.header}>
      <h2>{t("Training history","训练历史")}</h2>
      <div className={styles.filter} data-selected={Boolean(selected)}>
        <button ref={trigger} className={styles.dateTrigger} type="button" aria-haspopup="dialog" aria-expanded={open} aria-label={selected?t("Change training date: ","更改训练日期：")+displayDate(selected):t("Choose training date","选择训练日期")} onClick={()=>setOpen(true)}>
          <Calendar size={16} weight="Outline" aria-hidden="true"/>
          <span>{selected?displayDate(selected):t("Choose date","选日期")}</span>
        </button>
        {selected&&<button type="button" className={styles.clear} aria-label={t("Clear training date","清除训练日期")} onClick={()=>{setSelected(null);trigger.current?.focus({preventScroll:true});}}>×</button>}
      </div>
    </header>
    <div className={styles.records} aria-live="polite" aria-busy={!result}>
      {groups.map(([day,rows])=><section key={day} className={styles.group} aria-label={displayDate(day)}>
        {!selected&&<h3>{displayDate(day)}</h3>}
        <div className="training-log-list">{rows.map(renderRow)}</div>
      </section>)}
      {!groups.length&&!result&&<p className={styles.message}>{t("Loading training records…","正在加载训练记录…")}</p>}
      {result?.unavailable?<p className={styles.message}>
        {groups.length?t("Showing downloaded records only.","暂时只能显示已下载的记录。"):t("Records for this date are not available offline.","暂时读不到这段训练记录。")}
        {" "}<button type="button" className="text-button" onClick={()=>setAttempt(index=>index+1)}>{t("Retry","重试")}</button>
      </p>:result&&!groups.length?<p className={styles.message}>{selected?t("No training on this date.","这天没有训练记录。"):t("No earlier training records yet.","还没有历史训练记录。")}</p>:null}
    </div>
    {open&&<HistoryCalendar today={today} selected={selected} english={english} seed={seed}
      onClose={()=>setOpen(false)} onSelect={day=>{setSelected(day);setOpen(false);}}/>}
  </section>;
}

function HistoryCalendar({today,selected,english,seed,onClose,onSelect}:{
  today:string;selected:string|null;english:boolean;seed:TrainingLog[];onClose:()=>void;onSelect:(day:string)=>void;
}) {
  const {read}=useHealthData();
  const [month,setMonth]=useState((selected??today).slice(0,7));
  const [cache,setCache]=useState<Record<string,string[]>>({});
  const [failed,setFailed]=useState<string>();
  const [attempt,setAttempt]=useState(0);
  const t=(en:string,zh:string)=>english?en:zh;
  const ready=cache[month]!==undefined;
  useEffect(()=>{
    if(ready)return;
    const controller=new AbortController();
    void read("/api/health/training?history=days&month="+encodeURIComponent(month),{signal:controller.signal}).then(async response=>{
      if(!response.ok)throw new Error();
      const days:string[]=await response.json();
      if(!Array.isArray(days))throw new Error();
      if(!controller.signal.aborted)setCache(current=>({...current,[month]:days}));
    }).catch(()=>{if(!controller.signal.aborted)setFailed(month);});
    return ()=>controller.abort();
  },[month,ready,attempt,read]);
  function move(by:number){setFailed(undefined);setMonth(addCalendarInterval(month+"-01",by,"month").slice(0,7));}
  const locale=t("en","zh-CN");
  const label=new Intl.DateTimeFormat(locale,{year:"numeric",month:"long",timeZone:"UTC"}).format(asDate(month+"-01"));
  const leading=(asDate(month+"-01").getUTCDay()+6)%7;
  const count=new Date(asDate(addCalendarInterval(month+"-01",1,"month")).getTime()-86400000).getUTCDate();
  const marks=new Set(cache[month]??seed.map(dayOf));
  const weekday=t("Mo Tu We Th Fr Sa Su","一 二 三 四 五 六 日").split(" ");
  const fullDate=new Intl.DateTimeFormat(locale,{dateStyle:"long",timeZone:"UTC"});
  return <FormSheet className={styles.sheet} title={t("Choose training date","选择训练日期")} dirty={false} onClose={onClose}>
    <div className={styles.calendar}>
      <header className={styles.month}>
        <button type="button" aria-label={t("Previous month","上个月")} onClick={()=>move(-1)}>‹</button>
        <strong aria-live="polite">{label}</strong>
        <button type="button" aria-label={t("Next month","下个月")} disabled={month>=today.slice(0,7)} onClick={()=>move(1)}>›</button>
      </header>
      <div className={styles.grid}>
        {weekday.map(text=><span className={styles.weekday} aria-hidden="true" key={text}>{text}</span>)}
        {Array.from({length:leading},(_,i)=><span key={"blank"+i} aria-hidden="true"/>)}
        {Array.from({length:count},(_,i)=>{
          const day=month+"-"+String(i+1).padStart(2,"0"), marked=marks.has(day);
          return <button type="button" key={day} aria-current={day===today?"date":undefined} aria-pressed={day===selected} data-training={marked} disabled={day>=today}
            aria-label={fullDate.format(asDate(day))+(marked?t(", training recorded","，有训练记录"):"")+(day===today?t(", shown above","，今日训练已在上方显示"):"")}
            onClick={()=>onSelect(day)}>{i+1}</button>;
        })}
      </div>
      <div className={styles.legend}><span><i aria-hidden="true"/>{t("Training recorded","有训练记录")}</span>
        {!ready&&failed===month?<button type="button" className="text-button" onClick={()=>{setFailed(undefined);setAttempt(n=>n+1);}}>{t("Retry offline dates","完整标记暂不可用，重试")}</button>
        :!ready?<small role="status">{t("Loading…","加载中…")}</small>:null}
      </div>
    </div>
  </FormSheet>;
}
