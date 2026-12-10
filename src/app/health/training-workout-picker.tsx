"use client";

import { useEffect, useId, useState } from "react";
import { Disclosure } from "@/components/disclosure";
import { compactDateTimeValue } from "@/components/date-time-field";
import { Icon } from "@/components/icons";
import { ErrorNotice } from "@/components/error-notice";
import { useHealthData } from "@/components/health-data-context";
import { useLocale } from "@/components/locale-controller";
import { dateInEvaOrbit } from "@/lib/time";
import { linkedTrainingWorkoutFacts, workoutActivityLabel } from "@/lib/training-workout";
import { MAX_TRAINING_WORKOUTS, type TrainingLog } from "@/lib/types";
import styles from "./training-log-editor.module.css";

export function TrainingWorkoutPicker({ initialDate, initialLogs, selected, onChange, completingPlan, compact = false, disabled }: {
  initialDate: string;
  initialLogs: TrainingLog[];
  selected: TrainingLog[];
  onChange: (selection: TrainingLog[]) => void;
  completingPlan: boolean;
  compact?: boolean;
  disabled: boolean;
}) {
  const { read } = useHealthData();
  const { english } = useLocale();
  const [open, setOpen] = useState(false);
  const fieldsId = useId();
  const [dateOverride, setDateOverride] = useState<string>();
  const [result, setResult] = useState<{ date: string; logs?: TrainingLog[] }>();
  const [retry, setRetry] = useState(0);
  const date = dateOverride ?? initialDate;
  const current = result?.date === date ? result : undefined;
  const logs = current?.logs ?? initialLogs.filter(log => dateInEvaOrbit(new Date(log.occurredAt)) === date);
  const usedInPlan = new Set(logs.filter(log => log.planCompleted).flatMap(log => log.sessionDetails?.workoutLogIds ?? []));
  const eligible = logs.filter(log => log.workout && !log.workoutDeleted && (!completingPlan || (!log.planCompleted && !usedInPlan.has(log.id))));
  const visible = [...selected.filter(log => !eligible.some(candidate => candidate.id === log.id)), ...eligible];
  const facts = linkedTrainingWorkoutFacts(selected);
  const t = (en: string, zh: string) => english ? en : zh;
  const count = t(`${selected.length} selected`, `已选 ${selected.length} 项`);
  const summary = facts?.durationMinutes ? `${count} · ${t(`${facts.durationMinutes} min total`, `合计 ${facts.durationMinutes} 分钟`)}` : count;

  useEffect(() => {
    if (!open || !date) return;
    const controller = new AbortController();
    void read(`/api/health/training?date=${encodeURIComponent(date)}`, { signal: controller.signal }).then(async response => {
      if (!response.ok) throw new Error();
      const logs: TrainingLog[] = await response.json();
      if (!controller.signal.aborted) setResult({ date, logs });
    }).catch(() => { if (!controller.signal.aborted) setResult({ date }); });
    return () => controller.abort();
  }, [open, date, read, retry]);

  const title = t("Link Apple Watch workouts", "关联 Apple Watch 运动");
  const fields = open && <div id={fieldsId} className={styles.workoutFields}>
      <label className="field"><span>{t("Workout date", "运动日期")}</span><input type="date" value={date} disabled={disabled} onChange={event => setDateOverride(event.target.value)} /></label>
      <div className={styles.workoutSelection}>
        <span role="status">{summary}</span>
        {selected.length > 0 && <button className="text-button" type="button" disabled={disabled} onClick={() => onChange([])}>{t("Clear selection", "清除选择")}</button>}
      </div>
      {date && !current && !visible.length && <p role="status">{t("Loading workouts…", "正在加载运动…")}</p>}
      {current && !current.logs && <div><ErrorNotice inline>{t("Could not load workouts.", "未能加载运动。")} </ErrorNotice><button type="button" className="text-button" onClick={() => { setResult(undefined); setRetry(value => value + 1); }}>{t("Retry", "重试")}</button></div>}
      {current?.logs && !eligible.length && <p>{t("No available Apple Watch workouts on this date.", "这一天没有可关联的 Apple Watch 运动。")}</p>}
      {visible.length > 0 && <div className={styles.workoutOptions} role="group" aria-label={t("Apple Watch workouts", "Apple Watch 运动")}>
        {visible.map(log => {
          const checked = selected.some(item => item.id === log.id);
          const minutes = (log.workout?.workout?.durationSeconds ?? (log.durationMinutes ?? 0) * 60) / 60;
          const time = compactDateTimeValue(log.occurredAt, log.occurredHasExplicitTime).replace("T", " · ");
          return <label key={log.id} className={styles.workoutOption}>
            <input type="checkbox" checked={checked} disabled={disabled || (!checked && selected.length >= MAX_TRAINING_WORKOUTS)} onChange={() => onChange(checked ? selected.filter(item => item.id !== log.id) : [...selected, log])} />
            <span><strong>{workoutActivityLabel(log, english)}</strong><small>{time}{log.course ? ` · ${log.course}` : ""}</small></span>
            <small>{new Intl.NumberFormat(english ? "en" : "zh-CN", { maximumFractionDigits: 1 }).format(minutes)} {t("min", "分钟")}</small>
          </label>;
        })}
      </div>}
    </div>;
  if (!compact) return <Disclosure title={title} description={!open && selected.length ? summary : undefined} open={open} onOpenChange={setOpen}>{fields}</Disclosure>;
  return <section className={styles.quickWorkoutPicker}>
    <button type="button" className={styles.workoutEntry} aria-expanded={open} aria-controls={open ? fieldsId : undefined} disabled={disabled} onClick={() => setOpen(value => !value)}>
      <Icon name="health" /><span>{title}</span><small>{selected.length ? summary : t("Optional", "可选")}</small><Icon name="chevronDown" />
    </button>
    {!open && selected.length > 0 && <ul className={styles.quickWorkoutSummary}>{selected.map(log => <li key={log.id}><span>{workoutActivityLabel(log, english)}</span><small>{compactDateTimeValue(log.occurredAt, log.occurredHasExplicitTime).replace("T", " · ")}</small></li>)}</ul>}
    {fields}
  </section>;
}

export function TrainingWorkoutLinks({ ids, initialLogs }: { ids: number[]; initialLogs: TrainingLog[] }) {
  const { read } = useHealthData();
  const { english } = useLocale();
  const [open, setOpen] = useState(false);
  const [loaded, setLoaded] = useState<TrainingLog[]>();
  const rows = new Map([...initialLogs, ...(loaded ?? [])].map(item => [item.id, item]));
  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    const cached = new Set(initialLogs.map(item => item.id));
    void Promise.allSettled(ids.filter(id => !cached.has(id)).map(async id => {
      const response = await read(`/api/health/training/${id}`, { signal: controller.signal });
      if (!response.ok) throw new Error();
      return await response.json() as TrainingLog;
    })).then(results => {
      if (!controller.signal.aborted) setLoaded(results.flatMap(result => result.status === "fulfilled" ? [result.value] : []));
    });
    return () => controller.abort();
  }, [ids, initialLogs, open, read]);

  return <Disclosure title={english ? "Linked Apple Watch workouts" : "已关联的 Apple Watch 运动"} trailing={ids.length} open={open} onOpenChange={setOpen}>
    <ul className={styles.linkedWorkouts}>{ids.map(id => {
      const log = rows.get(id);
      return <li key={id}>{log?.workout && !log.workoutDeleted ? <>
        <strong>{workoutActivityLabel(log, english)}</strong>
        <small>{compactDateTimeValue(log.occurredAt, log.occurredHasExplicitTime).replace("T", " · ")}</small>
      </> : <small>{!loaded ? english ? "Loading workout…" : "正在加载运动…" : english ? "Workout unavailable" : "运动暂不可用"}</small>}</li>;
    })}</ul>
  </Disclosure>;
}
