"use client";

import {useEffect, useId, useRef, useState} from "react";
import {Icon} from "./icons";
import {SelectDropdown} from "./select-dropdown";
import {useLocale} from "./locale-controller";
import {lunarDateLabel,lunarMaxYear,lunarMinYear,lunarMonthLabel,lunarMonths,lunarToSolar,type LunarDate} from "@/lib/lunar-calendar";
import {dateInEvaOrbit,shiftDate} from "@/lib/time";
import {dateParts,dayKey,monthDays,monthOffset} from "@/lib/date-picker-calendar";
import styles from "./date-picker.module.css";

type Parts={year:number;month:number;day:number;leap?:boolean};
type Mode="calendar"|"entry"|"jump";
type DatePickerProps={value:string;onValueChange:(value:string)=>void;label:string;min?:string;max?:string;required?:boolean;disabled?:boolean;defaultMode?:"calendar"|"entry";shortcuts?:boolean;externalValidation?:boolean;describedBy?:string;invalid?:boolean};
function localDay(offset=0){return shiftDate(dateInEvaOrbit(),offset);}
function DateControl({value,current,onPick,label,min="0100-01-01",max="9999-12-31",required=false,disabled=false,defaultMode="calendar",shortcuts=false,externalValidation=false,describedBy,invalid:triggerInvalid,lunar=false,onClear}:Omit<DatePickerProps,"onValueChange">&{current:Parts;onPick:(parts:Parts,key:string)=>void;lunar?:boolean;onClear?:()=>void}){
  const {english}=useLocale();const id=useId(),trigger=useRef<HTMLButtonElement>(null);
  const [mode,setMode]=useState<Mode|null>(null),[view,setView]=useState<Parts>(current),[digits,setDigits]=useState(["","",""]),[invalid,setInvalid]=useState(false),[editing,setEditing]=useState(false);
  const yearInput=useRef<HTMLInputElement>(null);
  const [closing,setClosing]=useState(false);
  const closeTimer=useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const restoreFocus=useRef(false);
  useEffect(()=>()=>clearTimeout(closeTimer.current),[]);
  useEffect(()=>{
    if(!mode&&restoreFocus.current){restoreFocus.current=false;trigger.current?.focus({preventScroll:true});}
  },[mode]);
  function dismiss(reason?: "outside" | "escape"){
    // An outer Save must not discard an unconfirmed text entry.
    if (closing || (reason==="outside"&&mode==="entry"&&editing)) return;
    restoreFocus.current=reason!=="outside";
    setEditing(false);
    if(window.matchMedia("(prefers-reduced-motion: reduce)").matches){setMode(null);return;}
    setClosing(true);
    closeTimer.current=setTimeout(()=>{setMode(null);setClosing(false);},105);
  }
  const t=(en:string,zh:string)=>english?en:zh;
  const [minYr,maxYr]=lunar?[lunarMinYear,lunarMaxYear]:[Number(min.slice(0,4)),Number(max.slice(0,4))];
  const monthsFor=(year:number)=>lunar?lunarMonths(year):Array.from({length:12},(_,i)=>({month:i+1,leap:false,days:monthDays(year,i+1),date:dayKey(year,i+1,1)}));
  const months=monthsFor(view.year),m=months.find(item=>item.month===view.month&&item.leap===Boolean(view.leap))??months[0];
  const keyFor=(p:Parts)=>lunar?lunarToSolar({...p,leap:!!p.leap}):dateParts(dayKey(p.year,p.month,p.day))?dayKey(p.year,p.month,p.day):null;
  const valid=(key:string|null):key is string=>Boolean(key&&key>=min&&key<=max);
  function pick(p:Parts){const key=keyFor(p);if(!valid(key)){setInvalid(true);return;}onPick(p,key);setInvalid(false);dismiss();}
  function open(){clearTimeout(closeTimer.current);setClosing(false);restoreFocus.current=false;setView(current);setDigits([current.year,current.month,current.day].map(String));setInvalid(false);setEditing(false);setMode(defaultMode);}
  const offset=m?monthOffset(m.date):0;
  const monthText=(month:number,leap:boolean)=>lunar?lunarMonthLabel(month,leap,english):english?new Intl.DateTimeFormat("en",{month:"short",timeZone:"UTC"}).format(new Date(Date.UTC(2000,month-1,1))):`${month}月`;
  const entry=digits.map(v=>/^\d+$/.test(v)?Number(v):NaN);
  const entryMonth=monthsFor(entry[0]).find(x=>x.month===entry[1]&&x.leap===!!view.leap);
  const year=entry[0]>=minYr&&entry[0]<=maxYr?entry[0]:null;
  function move(dir:number){const i=months.indexOf(m)+dir,yr=i<0?view.year-1:i>=months.length?view.year+1:view.year;if(yr<minYr||yr>maxYr)return;const list=monthsFor(yr),next=list[i<0?list.length-1:i>=months.length?0:i];if(next)setView({...view,year:yr,month:next.month,leap:next.leap});}
  const selectedTitle=value?(lunar?lunarDateLabel({...current,leap:!!current.leap},english):value.replaceAll("-","/")):t("Choose date","选择日期");
  return <div className={styles.root} data-date-control onKeyDown={event=>{if(event.key==="Escape"&&!event.nativeEvent.isComposing&&mode){event.preventDefault();event.stopPropagation();dismiss("escape");}}}>
    <button type="button" ref={trigger} data-date-trigger className={styles.trigger} aria-label={`${label}: ${selectedTitle}`} aria-expanded={Boolean(mode&&!closing)} aria-controls={mode?id:undefined} aria-describedby={describedBy} data-date-invalid={triggerInvalid||undefined} disabled={disabled} onClick={()=>mode&&!closing?dismiss():open()}><span>{selectedTitle}</span><Icon name="chevronDown"/></button>
    {(required&&!externalValidation||mode==="entry"&&editing)&&<input tabIndex={-1} aria-hidden="true" className={styles.validation} value={mode==="entry"&&editing?"":value} required disabled={disabled} onChange={()=>undefined} onInvalid={event=>{event.preventDefault();if(mode==="entry"&&editing){setInvalid(true);yearInput.current?.focus();}else{open();trigger.current?.focus();}}}/>}
    {mode&&<SelectDropdown anchor={trigger} id={id} label={label} largePanel closing={closing} onClose={dismiss}><div className={styles.panel} data-date-panel role="group" aria-label={label}>
      {mode==="calendar"&&m&&<>
        <div className={styles.nav}>
          <button type="button" aria-label={t("Previous month","上个月")} disabled={view.year===minYr&&m===months[0]} onClick={()=>move(-1)}>‹</button>
          <button type="button" onClick={()=>{setDigits([view.year,view.month,view.day].map(String));setMode("jump");}} aria-label={t("Jump to year and month","跳到年月")}>{view.year}{english?" ":"年"}{monthText(m.month,m.leap)}</button>
          <button type="button" aria-label={t("Next month","下个月")} disabled={view.year===maxYr&&m===months.at(-1)} onClick={()=>move(1)}>›</button>
        </div>
        <div className={styles.grid}>
          {(english?["S","M","T","W","T","F","S"]:["日","一","二","三","四","五","六"]).map((d,i)=><span key={i} className={styles.week}>{d}</span>)}
          {Array.from({length:offset},(_,i)=><span key={`gap${i}`} aria-hidden="true"/>)}
          {Array.from({length:m.days},(_,i)=>{const p={year:view.year,month:m.month,day:i+1,leap:m.leap},key=keyFor(p);return <button type="button" data-form-change key={i} aria-label={lunar?lunarDateLabel({...p,leap:m.leap},english):key??undefined} aria-pressed={key===value} data-today={key===localDay()||undefined} disabled={!valid(key)} onClick={()=>pick(p)}>{i+1}</button>;})}
        </div>
        <div className={styles.actions}>
          {shortcuts&&!lunar&&<>
            <button type="button" data-form-change disabled={!valid(localDay())} onClick={()=>pick(dateParts(localDay())!)}>{t("Today","今天")}</button>
            <button type="button" data-form-change disabled={!valid(localDay(-1))} onClick={()=>pick(dateParts(localDay(-1))!)}>{t("Yesterday","昨天")}</button>
          </>}
          <button type="button" onClick={()=>{setDigits([view.year,view.month,current.day].map(String));setInvalid(false);setEditing(false);setMode("entry");}}>{t("Enter date","输入日期")}</button>
          {!required&&value&&onClear&&<button type="button" data-form-change onClick={()=>{onClear();dismiss();}}>{t("Clear","清除")}</button>}
        </div>
      </>}
      {mode!=="calendar"&&<>
        <div className={styles.fields}>
          {(mode==="jump"?[t("Year","年")]:[t("Year","年"),t("Month","月"),t("Day","日")]).map((name,i)=><label key={name}>{name}<input ref={i===0?yearInput:undefined} type="text" inputMode="numeric" pattern="[0-9]*" maxLength={i===0?4:2} value={digits[i]} onChange={event=>{const next=[...digits];next[i]=event.target.value.replace(/[^0-9]/g,"");setDigits(next);setInvalid(false);if(mode==="entry")setEditing(true);}} onKeyDown={event=>{if(event.key==="Enter"){event.preventDefault();if(mode==="entry")pick({year:entry[0],month:entry[1],day:entry[2],leap:lunar&&!!entryMonth?.leap});}}}/></label>)}
        </div>
        {mode==="jump"&&year!==null&&<div className={styles.months}>{monthsFor(year).map(item=><button type="button" key={`${item.month}-${item.leap}`} aria-pressed={year===view.year&&view.month===item.month&&!!view.leap===item.leap} onClick={()=>{setView({year,month:item.month,day:1,leap:item.leap});setMode("calendar");}}>{monthText(item.month,item.leap)}</button>)}</div>}
        {mode==="entry"&&lunar&&monthsFor(entry[0]).some(item=>item.month===entry[1]&&item.leap)&&<div className={styles.leap} role="group" aria-label={t("Lunar month type","农历月份类型")}>{[false,true].map(leap=><button type="button" key={String(leap)} aria-pressed={!!view.leap===leap} onClick={()=>{setView({...view,leap});setEditing(true);setInvalid(false);}}>{monthText(entry[1],leap)}</button>)}</div>}
        {invalid&&<p role="alert">{valid(keyFor({year:entry[0],month:entry[1],day:entry[2],leap:!!entryMonth?.leap}))?t("Confirm the date first.","请先确认日期。"):t("Enter a valid date in range.","请输入有效且在范围内的日期。")}</p>}
        {mode==="entry"&&lunar&&entryMonth&&entry[2]>entryMonth.days&&<p role="status">{t(`This month has ${entryMonth.days} days.`,`这个月有 ${entryMonth.days} 天。`)}</p>}
        <div className={styles.actions}>
          <button type="button" onClick={()=>{setInvalid(false);setMode("calendar");}}>{t("Calendar","日历")}</button>
          {mode==="entry"&&!required&&value&&onClear&&<button type="button" data-form-change onClick={()=>{onClear();dismiss();}}>{t("Clear","清除")}</button>}
          {mode==="entry"&&<button type="button" data-form-change onClick={()=>pick({year:entry[0],month:entry[1],day:entry[2],leap:lunar&&!!entryMonth?.leap})}>{t("Use date","确定")}</button>}
        </div>
      </>}
    </div></SelectDropdown>}
  </div>;
}
export function DatePicker(props:DatePickerProps){return <DateControl {...props} current={dateParts(props.value)??dateParts(localDay())!} onPick={(_,key)=>props.onValueChange(key)} onClear={()=>props.onValueChange("")}/>;}
export function LunarDatePicker({value,onValueChange,...props}:Omit<DatePickerProps,"value"|"onValueChange"|"shortcuts">&{value:LunarDate;onValueChange:(value:LunarDate,solar:string)=>void}){return <DateControl {...props} value={lunarToSolar(value)??""} current={value} lunar onPick={(parts,key)=>onValueChange({...parts,leap:!!parts.leap},key)}/>;}
