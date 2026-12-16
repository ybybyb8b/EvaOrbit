
"use client";

import { useEffect, useState } from "react";
import { useLocale } from "@/components/locale-controller";
import { captureNativeSessionGuard, getNativeHostInfo, hostSupports, nativeCall } from "@/lib/native-bridge";
import styles from "./training-workout-heart-rate.module.css";

const method = "healthkit.workoutHeartRate";
type Point = { seconds: number; endSeconds: number; bpm: number };
type Zone = { index: number; seconds: number; minimumBpm?: number; maximumBpm?: number };
export type WorkoutHeartRateDetails =
  | {status: "unavailable"}
  | {status: "available"; durationSeconds: number; averageBpm?: number; maximumBpm?: number; points: Point[]; zones?: Zone[]};

function clock(seconds: number) {
  const whole = Math.max(0, Math.round(seconds));
  return Math.floor(whole / 60) + ":" + String(whole % 60).padStart(2, "0");
}
function zoneRange(zone: Zone) {
  const {minimumBpm: low, maximumBpm: high} = zone;
  if (low != null && high != null) return low + "–" + high + " bpm";
  if (low != null) return "≥" + low + " bpm";
  if (high != null) return "<" + high + " bpm";
  return "";
}
function HeartRateChart({points, duration, label}: {points: Point[]; duration: number; label: string}) {
  const min = Math.min(...points.map(p=>p.bpm)), max = Math.max(...points.map(p=>p.bpm));
  const lower = Math.floor(min / 10) * 10 - 5, upper = Math.ceil(max / 10) * 10 + 5;
  const x = (seconds: number) => 4 + 292 * Math.max(0, Math.min(1, seconds / Math.max(1, duration)));
  const y = (value: number) => 64 - 59 * (value - lower) / (upper - lower);
  const path = points.map((p,i) => {
    const prev = points[i-1];
    const op = !prev || p.seconds - prev.endSeconds > 45 ? "M" : "L";
    return op+x(p.seconds)+","+y(p.bpm)+(p.endSeconds>p.seconds?" L"+x(p.endSeconds)+","+y(p.bpm):"");
  }).join(" ");
  return <figure className={styles.chart} aria-label={label}>
    <svg viewBox="0 0 300 68" role="img" aria-label={label} preserveAspectRatio="none">
      <path d={path} fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
      {points.map((p,i)=><circle key={i} cx={x(p.seconds)} cy={y(p.bpm)} r="1.25" fill="currentColor"/>)}
    </svg>
    <figcaption><span>0:00</span><span>{clock(duration)}</span></figcaption>
  </figure>;
}

export function TrainingWorkoutHeartRate({trainingId}: {trainingId: number}) {
  return <HeartRateEntry key={trainingId} trainingId={trainingId}/>;
}

function HeartRateEntry({trainingId}: {trainingId: number}) {
  const {english} = useLocale();
  const [supported,setSupported] = useState<boolean | null>(null);
  const [state,setState] = useState<"idle"|"loading"|"error"|WorkoutHeartRateDetails>("idle");
  useEffect(()=>{
    let active=true;
    // Check local Host capability, but never fetch HealthKit or prompt from this effect.
    void getNativeHostInfo().then(info=>{if(active)setSupported(hostSupports(info,method));});
    return ()=>{active=false;};
  },[]);
  if (supported === null) return null;
  if (!supported) return <p className={styles.unavailable}>{english ? "View heart rate in the iPhone app." : "心率可在 iPhone App 中查看。"}</p>;
  const t = (en: string, zh: string) => english ? en : zh;
  const details = typeof state === "object" && state.status === "available" ? state : null;
  const unavailable = typeof state === "object" && state.status === "unavailable";
  const pending = state === "loading";
  async function load() {
    const ensureSameAccount = captureNativeSessionGuard();
    setState("loading");
    try {
      const result = await nativeCall<WorkoutHeartRateDetails>(method,{trainingId});
      ensureSameAccount();
      setState(result);
    } catch { setState("error"); }
  }
  const zones = details?.zones;
  return <div className={styles.panel} aria-label={t("Heart rate details","心率详情")}>
    {!details && <button type="button" className="text-button" disabled={pending} onClick={()=>void load()}>
      {pending?t("Reading heart rate…","正在读心率…"):state==="idle"?t("Read heart rate","读取心率"):t("Try again","再试一次")}
    </button>}
    <div aria-live="polite">
      {unavailable && <p>{t("No readable heart rate for this workout. Check Heart Rate access in Health, or whether the workout recorded heart rate.","这场没有可读取的心率。可到「健康」检查心率权限，或确认这一场是否记录了心率。")}</p>}
      {state==="error" && <p>{t("Could not read this workout's heart rate.","这场心率暂时读不到，请稍后再试。")}</p>}
      {details && <>
        <dl className={styles.metrics}>
          {details.averageBpm != null && <div><dt>{t("Average","平均心率")}</dt><dd>{Math.round(details.averageBpm)} bpm</dd></div>}
          {details.maximumBpm != null && <div><dt>{t("Peak","最高心率")}</dt><dd>{Math.round(details.maximumBpm)} bpm</dd></div>}
        </dl>
        {details.points.length>0 && <HeartRateChart points={details.points} duration={details.durationSeconds} label={t("Workout heart rate chart","本场心率曲线")}/>}
        {zones?.length ? <section aria-label={t("Apple Health zones","Apple 健康心率区间")}>
          <h4>{t("Apple Health zones","Apple 健康心率区间")}</h4>
          <ul className={styles.zones}>{zones.map(zone=><li key={zone.index}>
            <span>{t("Zone ","区间 ")}{zone.index+1}</span><small>{zoneRange(zone)}</small><strong>{clock(zone.seconds)}</strong>
          </li>)}</ul>
        </section> : <p>{t("No Apple Health zone times for this workout.","这场没有可读取的 Apple 健康区间用时。")}</p>}
      </>}
    </div>
  </div>;
}
