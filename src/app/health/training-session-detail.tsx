"use client";

import { useEffect, useState, type RefObject } from "react";
import { Icon } from "@/components/icons";
import { useHealthData } from "@/components/health-data-context";
import { PageHeading } from "@/components/page-heading";
import { usePageTitleInNavigation } from "@/components/page-navigation-heading";
import { trainingSessionTitle } from "@/lib/training-session";
import { workoutActivityLabel } from "@/lib/training-workout";
import { EVAORBIT_TIME_ZONE } from "@/lib/time";
import type { TrainingLog } from "@/lib/types";
import { trainingBodyPartLabels, trainingTypeLabels } from "./training-log-editor";
import { hasTrainingDetails, TrainingRecordDetails } from "./training-record-details";
import { TrainingWorkoutHeartRate } from "./training-workout-heart-rate";
import styles from "./training-section.module.css";

export function trainingRecordTitle(log:TrainingLog, english:boolean) {
  const planName = log.sessionDetails?.plan ? trainingSessionTitle(log.sessionDetails) : "";
  return planName || log.course || workoutActivityLabel(log,english) || trainingTypeLabels[log.trainingType][english ? "en" : "zh"];
}

export function TrainingSessionDetail({record, sourceRows, english, focusRef, onBack, onEdit}: {
  record: TrainingLog; sourceRows:TrainingLog[]; english:boolean; focusRef:RefObject<HTMLDivElement|null>; onBack:()=>void; onEdit?:()=>void;
}) {
  const t=(en:string,zh:string)=>english?en:zh;
  const {read}=useHealthData();
  const inNavigation=usePageTitleInNavigation();
  const [fetched,setFetched]=useState<Record<number,TrainingLog>>({});
  const ids=record.workout?[record.id]:[...new Set(record.sessionDetails?.workoutLogIds ?? [])];
  const fromList=new Map(sourceRows.filter(row=>row.workout).map(row=>[row.id,row]));
  if(record.workout)fromList.set(record.id,record);
  const missing=ids.filter(id=>!fromList.has(id)).join(",");
  useEffect(()=>{
    if(!missing)return;
    const controller=new AbortController();
    for(const id of missing.split(",").map(Number))void read('/api/health/training/'+id,{signal:controller.signal}).then(async response=>{
      if(!response.ok)return;
      const next:TrainingLog=await response.json();
      if(!controller.signal.aborted && next.id===id && next.workout) setFetched(current=>({...current,[id]:next}));
    }).catch(()=>{});
    return ()=>controller.abort();
  },[missing,read]);
  const locale=t("en","zh-CN");
  const language=english?"en":"zh";
  const date=new Intl.DateTimeFormat(locale,{month:"short",day:"numeric",year:"numeric",timeZone:EVAORBIT_TIME_ZONE});
  const time=new Intl.DateTimeFormat(locale,{hour:"2-digit",minute:"2-digit",hourCycle:"h23",timeZone:EVAORBIT_TIME_ZONE});
  const occurred=new Date(record.occurredAt);
  const type=trainingTypeLabels[record.trainingType][language];
  const meta=[type,...record.bodyParts.map(part=>trainingBodyPartLabels[part]?.[language] ?? part),record.teacher].filter(Boolean).join(" · ");
  const name=trainingRecordTitle(record,english);
  const showContents=hasTrainingDetails(record);
  return <>
    <PageHeading eyebrow="" title={t("Training record","训练记录")} action={onEdit && <button className={styles.detailEdit} type="button" onClick={onEdit}><Icon name="edit"/>{record.workout?t("Add details","补充训练"):t("Edit","编辑")}</button>}/>
    <div ref={focusRef} tabIndex={-1} role="region" aria-label={t("Training details","训练详情")} className={styles.recordDetail}>
      {!inNavigation && <button type="button" className={styles.detailBack} onClick={onBack}><span aria-hidden="true">‹</span>{t("Back to training","返回训练")}</button>}
      <header className={styles.recordHero}>
        <p><time dateTime={record.occurredAt}>{date.format(occurred)}{record.occurredHasExplicitTime && " · "+time.format(occurred)}</time></p>
        <h2>{name}</h2>
        <div><span>{meta}</span>{record.durationMinutes != null && <strong>{record.durationMinutes}<small>{t("min","分钟")}</small></strong>}</div>
      </header>
      {showContents && <section className={styles.recordSection} aria-label={t("Workout contents","训练内容")}><h2>{t("Workout contents","训练内容")}</h2><TrainingRecordDetails log={record} english={english}/></section>}
      {ids.length>0 && <section className={styles.recordSection} aria-label={t("Heart rate","心率")}>
        <div className={styles.heartHeading}><h2>{t("Heart rate","心率")}</h2><span>Apple {t("Health","健康")}</span></div>
        <div className={styles.heartSegments}>{ids.map((id,index)=>{
          const row=fromList.get(id)??fetched[id];
          const source=row?.workout;
          const facts=source?.workout;
          const label=(row && workoutActivityLabel(row,english)) || (row && trainingTypeLabels[row.trainingType][language]) || t("Workout "+(index+1),"运动 "+(index+1));
          const range=source?.startAt && source.endAt ? time.format(new Date(source.startAt))+"–"+time.format(new Date(source.endAt)) : "";
          const duration=facts?.durationSeconds ? Math.round(facts.durationSeconds/60) : row?.durationMinutes;
          return <div key={id} className={styles.heartSegment}>
            <div className={styles.segmentHeading}><h3>{label}</h3><span>{[range,duration != null && duration+" "+t("min","分钟")].filter(Boolean).join(" · ")}</span></div>
            {facts?.activeEnergyKcal != null && <p className={styles.segmentEnergy}>{t("Active energy","动态千卡")} · {Math.round(facts.activeEnergyKcal)} kcal</p>}
            {row && row.id!==record.id && hasTrainingDetails(row) && <div className={styles.sourceNotes}><TrainingRecordDetails log={row} english={english}/></div>}
            {row?.workoutDeleted ? <p className={styles.segmentEnergy}>{t("No longer in Apple Health.","这段运动已从 Apple 健康删除。")}</p> : <TrainingWorkoutHeartRate trainingId={id}/>}
          </div>;
        })}</div>
      </section>}
      {!showContents && !ids.length && <p className={styles.segmentEnergy}>{t("No exercises, videos or notes were added.","这条记录没有填写动作、跟练视频或备注。")}</p>}
    </div>
  </>;
}
