"use client";
import {DateTimeInput} from "@/components/date-time-input";
import {useEffect,useState,useRef,type PointerEvent,type KeyboardEvent} from "react";
import {HeartPulse,ChevronDown} from "reicon-react";
import {nativeCall,getNativeHostInfo,hostSupports} from "@/lib/native-bridge";
import {journalMoodSyncMethod} from "@/lib/healthkit-journal-mood";
import {newTrackerLocalId} from "@/lib/tracker-local-store";
import {ErrorNotice} from "@/components/error-notice";
import type {JournalBlock} from "@/lib/journal";
import type {BusinessRequest} from "@/lib/business-request";
import type {DailyJournalEntry} from "@/lib/types";
import {MOOD_VALENCE,MOOD_ENERGY,MOOD_LABELS,MOOD_ASSOCIATIONS,moodPoint,moodCodeLabel,nearestValence,type MoodPoint,type MoodValenceCode,type JournalMoodKind,type JournalMoodEnergy,type MoodLabelCode,type MoodAssociationCode} from "@/lib/journal-mood";
import styles from "./journal-mood.module.css";
type MoodBlock=Extract<JournalBlock,{kind:"mood"}>;
type AppleMood={sampleId?:string;labels:MoodLabelCode[];associations:MoodAssociationCode[];score:number;time?:string;moodKind?:JournalMoodKind;valenceCode?:MoodValenceCode};
const labelSets={
 negative:["sad","anxious","frustrated","stressed","angry","disappointed","lonely","drained"],
 neutral:["calm","indifferent","surprised","content","drained","peaceful","relieved","hopeful"],
 positive:["happy","excited","joyful","grateful","content","relieved","confident","peaceful"]
} as const;
const commonFactors=["health","family","friends","work","fitness","selfCare","hobbies","partner"] as const;
function MoodMap({point,onChange,english}:{point:MoodPoint|null;onChange:(point:MoodPoint)=>void;english:boolean}){
 const drag=useRef<number|null>(null),t=(en:string,zh:string)=>english?en:zh;
 function choose(event:PointerEvent<HTMLDivElement>){const box=event.currentTarget.getBoundingClientRect(),pad=22;onChange(moodPoint((event.clientX-box.left-pad)/(box.width-2*pad),(event.clientY-box.top-pad)/(box.height-2*pad)));}
 function start(event:PointerEvent<HTMLDivElement>){if(event.button!==0&&event.pointerType==="mouse")return;event.currentTarget.setPointerCapture(event.pointerId);drag.current=event.pointerId;choose(event);}
 function end(event:PointerEvent<HTMLDivElement>){if(drag.current!==event.pointerId)return;drag.current=null;if(event.currentTarget.hasPointerCapture(event.pointerId))event.currentTarget.releasePointerCapture(event.pointerId);}
 function keys(event:KeyboardEvent<HTMLDivElement>){const p=point??{column:3,row:2};let column=p.column,row=p.row;if(event.key==="ArrowLeft")column--;else if(event.key==="ArrowRight")column++;else if(event.key==="ArrowUp")row++;else if(event.key==="ArrowDown")row--;else if(event.key==="Enter"||event.key===" "){}else return;event.preventDefault();onChange({column:Math.max(0,Math.min(6,column)),row:Math.max(0,Math.min(4,row))});}
 const valence=point?MOOD_VALENCE[point.column]:null,energy=point?MOOD_ENERGY[point.row]:null;
 const tone=point?point.column===3||point.row===2?"neutral":point.column<3?point.row>2?"orange":"rose":point.row>2?"green":"blue":"neutral";
 return <div className={styles.chart}>
  <div className={styles.energyTop} data-no-translate>精力充沛</div>
  <div className={styles.map} tabIndex={0} role="group" aria-label={t("Mood map: left and right change pleasantness; up and down change energy","心情坐标：左右选择愉悦度，上下选择精力")} aria-describedby="journal-mood-description" onPointerDown={start} onPointerMove={event=>{if(drag.current===event.pointerId)choose(event);}} onPointerUp={end} onPointerCancel={end} onLostPointerCapture={()=>{drag.current=null;}} onKeyDown={keys}>
   <div className={styles.axes}><span/><span/></div>
   <div className={styles.mapInner}><div className={styles.dot} data-tone={tone} data-chosen={Boolean(point)} style={{left:((point?.column??3)/6*100)+"%",top:((4-(point?.row??2))/4*100)+"%"}}/></div>
  </div>
  <div className={styles.axisLabels} data-no-translate><span>不愉快</span><span>精疲力竭</span><span>愉快</span></div>
  <div className={styles.selection} aria-live="polite" id="journal-mood-description">{valence&&energy?<><strong data-no-translate>{valence.zh}</strong><small data-no-translate>{energy.zh}</small></>:<span>{t("Tap or drag to choose","点击或拖动选择")}</span>}</div>
 </div>;
}
export function JournalMoodEditor({date,entryTime,request,english,add,initial,importedIds=[]}:{date:string;entryTime:string|null;request:BusinessRequest;english:boolean;add:(block:MoodBlock)=>void;initial?:MoodBlock;importedIds?:readonly string[]}){
 const t=(en:string,zh:string)=>english?en:zh;
 const startingPoint=initial&&initial.score!==null?{column:MOOD_VALENCE.findIndex(v=>v.code===nearestValence(initial.score!).code),row:(initial.energy??0)+2}:null;
 const [point,setPoint]=useState<MoodPoint|null>(startingPoint),[moodKind,setMoodKind]=useState<JournalMoodKind>(initial?.moodKind??"momentaryEmotion"),[time,setTime]=useState(initial?.time??entryTime??""),[labels,setLabels]=useState<MoodLabelCode[]>(initial?.labelCodes??[]),[factors,setFactors]=useState<MoodAssociationCode[]>(initial?.associationCodes??[]),[moreLabels,setMoreLabels]=useState(false),[moreFactors,setMoreFactors]=useState(false);
 const [share,setShare]=useState(Boolean(initial?.healthKitMirrorId)),[writeAvailable,setWriteAvailable]=useState(false);
 const [appleAvailable,setAppleAvailable]=useState(false),[appleMoods,setAppleMoods]=useState<AppleMood[]>([]),[records,setRecords]=useState<DailyJournalEntry[]>([]),[busy,setBusy]=useState(false),[error,setError]=useState("");
 useEffect(()=>{let alive=true;void getNativeHostInfo().then(info=>{if(alive){setAppleAvailable(hostSupports(info,"healthkit.readJournalMood"));setWriteAvailable(hostSupports(info,journalMoodSyncMethod));}});if(!initial)void request("/api/daily-journal?date="+date).then(r=>r.ok?r.json():[]).then(value=>{if(alive&&Array.isArray(value))setRecords(value.filter(row=>row.moodScore!==null||row.emotion));}).catch(()=>{});return()=>{alive=false;};},[date,request,initial]);
 const chooseLabel=(value:MoodLabelCode)=>setLabels(old=>old.includes(value)?old.filter(v=>v!==value):[...old,value]);
 const chooseFactor=(value:MoodAssociationCode)=>setFactors(old=>old.includes(value)?old.filter(v=>v!==value):[...old,value]);
 const codeName=(code:string)=>moodCodeLabel(code,false);
 const labelText=(values:readonly string[],fallback:string,max:number)=>values.map(codeName).join(" · ").slice(0,max)||fallback;
 const appleTitle=(m:AppleMood)=>labelText(m.labels,(MOOD_VALENCE.find(v=>v.code===m.valenceCode)??nearestValence(m.score)).zh,120);
 async function readApple(){setBusy(true);setError("");try{const list=await nativeCall<AppleMood[]>("healthkit.readJournalMood",{date});setAppleMoods(list);if(!list.length)setError(t("No available mood records on this date","当天无可读取的心情记录"));}catch(e){setError(e instanceof Error?e.message:String(e));}finally{setBusy(false);}}
 function insertApple(m:AppleMood){if(m.sampleId&&importedIds.includes(m.sampleId))return;add({kind:"mood",label:appleTitle(m),associations:labelText(m.associations,"",200),score:m.score,moodKind:m.moodKind??(m.time?"momentaryEmotion":"dailyMood"),...(m.valenceCode?{valenceCode:m.valenceCode}:{}),labelCodes:m.labels,associationCodes:m.associations,source:"apple_health",...(m.sampleId?{healthKitSampleId:m.sampleId}:{}),...(m.time?{time:m.time}:{})});}
 const missingMirrorTime=share&&moodKind==="momentaryEmotion"&&!time;
 function insertManual(){if(!point||missingMirrorTime)return;const v=MOOD_VALENCE[point.column],e=MOOD_ENERGY[point.row];add({kind:"mood",label:labelText(labels,v.zh,120),associations:labelText(factors,"",200),score:v.score,energy:e.level,moodKind,valenceCode:v.code,labelCodes:labels,associationCodes:factors,source:"manual",...(share?{healthKitMirrorId:initial?.healthKitMirrorId??newTrackerLocalId()}:{}),...(moodKind==="momentaryEmotion"&&time?{time}:{})});}
 const visibleLabels=moreLabels?Object.keys(MOOD_LABELS) as MoodLabelCode[]:[...new Set([...labels,...labelSets[point&&point.column<3?"negative":point&&point.column>3?"positive":"neutral"]])];
 const visibleFactors=moreFactors?Object.keys(MOOD_ASSOCIATIONS) as MoodAssociationCode[]:[...new Set([...factors,...commonFactors])];
 return <div className={styles.editor}>
  <div className={styles.top}><div className={styles.mode} role="group" aria-label={t("Mood kind","心情类型")}><button type="button" aria-pressed={moodKind==="momentaryEmotion"} onClick={()=>setMoodKind("momentaryEmotion")}>{t("Moment","此刻")}</button><button type="button" aria-pressed={moodKind==="dailyMood"} onClick={()=>setMoodKind("dailyMood")}>{t("Day","全天")}</button></div>{moodKind==="momentaryEmotion"&&<DateTimeInput className={styles.clock} type="time" aria-label={t("Mood time","心情时间")} value={time} onChange={event=>setTime(event.target.value)}/>}</div>
  <MoodMap point={point} onChange={setPoint} english={english}/>
  <div className={styles.options}><div className={styles.optionHeading}><span>{t("Emotions","情绪")}</span><button type="button" onClick={()=>setMoreLabels(v=>!v)} aria-expanded={moreLabels}>{moreLabels?t("Less","收起"):t("More","更多")}<ChevronDown className={moreLabels?styles.flip:""} weight="Outline"/></button></div><div className={styles.chips} data-expanded={moreLabels} data-no-translate>{visibleLabels.map(code=><button type="button" key={code} aria-pressed={labels.includes(code)} onClick={()=>chooseLabel(code)}>{codeName(code)}</button>)}</div></div>
  <div className={styles.options}><div className={styles.optionHeading}><span>{t("Associations","影响因素")}</span><button type="button" onClick={()=>setMoreFactors(v=>!v)} aria-expanded={moreFactors}>{moreFactors?t("Less","收起"):t("More","更多")}<ChevronDown className={moreFactors?styles.flip:""} weight="Outline"/></button></div><div className={styles.chips} data-expanded={moreFactors} data-no-translate>{visibleFactors.map(code=><button type="button" key={code} aria-pressed={factors.includes(code)} onClick={()=>chooseFactor(code)}>{codeName(code)}</button>)}</div></div>
  {(writeAvailable||initial?.healthKitMirrorId)&&<label className={styles.healthShare}><input type="checkbox" checked={share} onChange={event=>setShare(event.target.checked)}/>{t("Also save to Apple Health","同时写入 Apple 健康")}</label>}
  {missingMirrorTime&&<small className={styles.shareHint}>{t("Set a time or choose Day to share this mood.","选择心情时间，或改为「全天」后再写入。")}</small>}
  {error&&<ErrorNotice>{error}</ErrorNotice>}
  <div className={styles.footer}>{!initial&&appleAvailable&&<button type="button" className="button secondary" disabled={busy} onClick={()=>void readApple()}><HeartPulse weight="Outline" size={19}/>{t("Apple Health","Apple 健康")}</button>}<button type="button" className="button primary" disabled={!point||missingMirrorTime} onClick={insertManual}>{initial?t("Apply","应用"):t("Insert","插入")}</button></div>
  {appleMoods.length>0&&<div className={styles.imports}>{appleMoods.map((m,i)=><button key={m.sampleId??i} type="button" className="button secondary" disabled={Boolean(m.sampleId&&importedIds.includes(m.sampleId))} data-no-translate onClick={()=>insertApple(m)}>{appleTitle(m)}<small>{m.sampleId&&importedIds.includes(m.sampleId)?t("Added","已加入"):m.time??t("Daily mood","全天心情")}</small></button>)}</div>}
  {!!records.length&&<div className={styles.imports}>{records.map(mood=><button key={mood.id} type="button" className="button secondary" data-no-translate onClick={()=>add({kind:"mood",label:mood.emotion?codeName(mood.emotion):t("Mood","情绪"),associations:"",score:mood.moodScore===null?null:mood.moodScore/2,referenceId:mood.id,source:"evaorbit_daily",...(typeof mood.energyLevel==="number"&&Number.isInteger(mood.energyLevel)&&mood.energyLevel>=1&&mood.energyLevel<=3?{energy:(mood.energyLevel-2) as JournalMoodEnergy}:{})})}>{mood.emotion?codeName(mood.emotion):t("Mood","情绪")}<small>{t("Daily entry","今日一句")}</small></button>)}</div>}
 </div>;
}
