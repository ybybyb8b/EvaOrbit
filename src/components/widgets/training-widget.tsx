"use client";
import { ChoiceSelect } from "@/components/choice-select";
import { useCallback, useState, useSyncExternalStore } from "react";
import type { TrainingLog, TrainingPlan } from "@/lib/types";
import { trainingWidgetSummary, trainingWidgetToday } from "@/lib/personal-widget-data";
import { dateInEvaOrbit } from "@/lib/time";
import { useLocale } from "../locale-controller";
import { useWidgetEnvironment, useWidgetResource, WidgetLink, WidgetStatus, widgetDate } from "./widget-context";
import type { WidgetCardProps, WidgetConfigProps } from "./widget-types";
import styles from "../personal-widget-stack.module.css";
const trainingHref = "/health?view=training";
const planPath = "/api/health/training/plan";
const restChanged = "evaorbit:training-rest-changed";
function listenRest(update: () => void) {
  window.addEventListener("storage", update);
  window.addEventListener(restChanged, update);
  return () => { window.removeEventListener("storage", update); window.removeEventListener(restChanged, update); };
}
const serverRest = () => false;

export function TrainingWidget(props: WidgetCardProps) {
  return props.widget.type === "training" && props.widget.view === "today" ? <TodayTrainingWidget /> : <TrainingSummaryWidget {...props} />;
}

function TodayTrainingWidget() {
  const { english } = useLocale(), { cacheScope, json, cachedJson } = useWidgetEnvironment();
  const today = dateInEvaOrbit(), logPath = `/api/health/training?date=${today}`;
  const [error, setError] = useState("");
  const key = `eo:training-rest:${cacheScope}`;
  const resting = useSyncExternalStore(listenRest, useCallback(() => {
    try { return localStorage.getItem(key) === today; } catch { return false; }
  }, [key, today]), serverRest);
  const updateRest = () => {
    try {
      if (resting) localStorage.removeItem(key); else localStorage.setItem(key, today);
      setError("");
      window.dispatchEvent(new Event(restChanged));
    } catch { setError(english ? "Could not save on this device" : "未能保存在这台设备"); }
  };
  const plan = useWidgetResource(useCallback(() => json<TrainingPlan | null>(planPath), [json]), useCallback(() => cachedJson<TrainingPlan | null>(planPath), [cachedJson]));
  const records = useWidgetResource(useCallback(() => json<TrainingLog[]>(logPath), [json, logPath]), useCallback(() => cachedJson<TrainingLog[]>(logPath), [cachedJson, logPath]));
  const status = trainingWidgetToday(plan.data, records.data ?? [], today);
  const completed = Boolean(status.completed);
  const headline = completed ? (english ? "Workout complete" : "今日已完成") : resting ? (english ? "Rest day" : "今日休息") : status.next?.name || (english ? "No workout planned" : "暂无训练计划");
  const detail = completed || resting
    ? status.next && `${english ? "Next" : "下次"} · ${status.next.name}`
    : [status.index >= 0 && `Day ${status.index + 1}`, status.next?.durationMinutes && (english ? `About ${status.next.durationMinutes} min` : `约 ${status.next.durationMinutes} 分钟`)].filter(Boolean).join(" · ");
  const unavailable = !completed && !resting && !status.next && Boolean(plan.error || records.error);
  const loading = !resting && (records.loading || (!completed && plan.loading));
  return <>
    <WidgetLink href={trainingHref} name={english ? "Open training" : "打开训练"} />
    <div className={styles.widgetCopy}>
      <h3>{english ? "Today’s Training" : "今日训练"}</h3>
      {unavailable || loading ? <WidgetStatus error={unavailable ? (english ? "Training unavailable" : "暂时读不到训练") : undefined} loading={loading} /> : <>
        <p className={styles.primaryInfo} role="status">{headline}</p>
        {(error || detail) && <p className={`${styles.detail} user-content`} title={error || detail || undefined}>{error || detail}</p>}
      </>}
    </div>
    {!completed && (!unavailable && !loading || resting) && <button type="button" className={`button secondary ${styles.action}`} onClick={updateRest}>{resting ? (english ? "Undo" : "撤销") : (english ? "Rest today" : "今日休息")}</button>}
  </>;
}

function TrainingSummaryWidget({ widget }: WidgetCardProps) {
  const { english } = useLocale(), { json, cachedJson, Link } = useWidgetEnvironment();
  const resource = useWidgetResource(useCallback(() => json<TrainingLog[]>("/api/health/training"),[json]),useCallback(() => cachedJson<TrainingLog[]>("/api/health/training"),[cachedJson]));
  if (widget.type !== "training") return null;
  const summary = resource.data && trainingWidgetSummary(resource.data,widget.period), period = widget.period === "week" ? english ? "This week" : "本周" : english ? "This month" : "本月";
  const limited = (summary?.count ?? 0) >= 100;
  return <><WidgetLink href="/health?view=training" name={english ? "Training" : "训练"}/><div className={styles.widgetCopy}><h3>{english ? "Training" : "训练"}<small className={styles.period}>{period}</small></h3><WidgetStatus loading={resource.loading} error={resource.error}/>{summary && <><p className={styles.trainingMetrics}><strong>{summary.count}{limited ? "+" : ""}</strong> {english ? "sessions" : "次"}<span>{limited ? "≥ " : ""}{Math.round(summary.minutes)} {english ? "min" : "分钟"}</span></p><p className={`${styles.detail} user-content`}>{summary.latest ? `${summary.latest.course || (english ? "Last workout" : "最近训练")} · ${widgetDate(summary.latest.occurredAt,english,summary.latest.occurredHasExplicitTime)}` : english ? "Your next session starts here." : "从这里开始下一次训练。"}</p>{limited && <small>{english ? "Based on the latest 100 records" : "基于最近 100 条记录"}</small>}</>}</div><Link href="/health?view=training" className={`button secondary ${styles.action}`}>{english ? "Open" : "查看"}</Link></>;
}
export function TrainingWidgetConfig({ id, initial, onSave }: WidgetConfigProps) {
  const { english } = useLocale();
  const label = english ? "Display" : "显示内容";
  return <form id="personal-widget-config" onSubmit={event => {event.preventDefault();const value=new FormData(event.currentTarget).get("period");onSave({id,type:"training",period:value === "month" ? "month" : "week",...(value === "today" ? {view:"today"} : {})});}}><label className="field"><span>{label}</span><ChoiceSelect presentation="dropdown" name="period" aria-label={label} defaultValue={initial?.type === "training" ? initial.view ?? initial.period : "today"}><option value="today">{english ? "Today’s Training" : "今日训练"}</option><option value="week">{english ? "This week" : "本周"}</option><option value="month">{english ? "This month" : "本月"}</option></ChoiceSelect></label></form>;
}
