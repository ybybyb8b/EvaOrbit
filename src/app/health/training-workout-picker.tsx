"use client";

import { useEffect, useId, useState } from "react";
import { Disclosure } from "@/components/disclosure";
import { compactDateTimeValue } from "@/components/date-time-field";
import { Icon } from "@/components/icons";
import { ErrorNotice } from "@/components/error-notice";
import { useHealthData } from "@/components/health-data-context";
import { useLocale } from "@/components/locale-controller";
import { dateInEvaOrbit } from "@/lib/time";
import { linkedTrainingWorkoutFacts, trainingRecordsWithoutSources, workoutActivityLabel } from "@/lib/training-workout";
import { MAX_TRAINING_WORKOUTS, type TrainingLog } from "@/lib/types";
import { hasTrainingDetails, TrainingRecordDetails } from "./training-record-details";
import { TrainingWorkoutHeartRate } from "./training-workout-heart-rate";
import styles from "./training-log-editor.module.css";
import rowStyles from "./training-section.module.css";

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
  const workouts = logs.filter(log => log.workout && !log.workoutDeleted && !log.planCompleted);
  const eligible = completingPlan ? workouts.filter(log => !usedInPlan.has(log.id)) : trainingRecordsWithoutSources(workouts, [...initialLogs, ...logs]);
  const visible = [...selected.filter(log => !eligible.some(candidate => candidate.id === log.id)), ...eligible];
  const facts = linkedTrainingWorkoutFacts(selected);
  const t = (en: string, zh: string) => english ? en : zh;
  const count = t(`${selected.length} selected`, `已选 ${selected.length} 项`);
  const summary = facts?.durationMinutes ? `${count} · ${t(`${facts.durationMinutes} min total`, `合计 ${facts.durationMinutes} 分钟`)}` : count;

  useEffect(() => {
    if (!open || !date) return;
    const controller = new AbortController();
    void read(`/api/health/training?date=${encodeURIComponent(date)}${completingPlan ? "" : "&unlinkedWorkouts=true"}`, { signal: controller.signal }).then(async response => {
      if (!response.ok) throw new Error();
      const logs: TrainingLog[] = await response.json();
      if (!controller.signal.aborted) setResult({ date, logs });
    }).catch(() => { if (!controller.signal.aborted) setResult({ date }); });
    return () => controller.abort();
  }, [open, date, read, retry, completingPlan]);

  const title = t("Link Apple Health workouts", "关联 Apple 健康运动");
  const fields = open && <div id={fieldsId} className={styles.workoutFields}>
      <label className="field"><span>{t("Workout date", "运动日期")}</span><input type="date" value={date} disabled={disabled} onChange={event => setDateOverride(event.target.value)} /></label>
      <div className={styles.workoutSelection}>
        <span role="status">{summary}</span>
        {selected.length > 0 && <button className="text-button" type="button" disabled={disabled} onClick={() => onChange([])}>{t("Clear selection", "清除选择")}</button>}
      </div>
      {date && !current && !visible.length && <p role="status">{t("Loading workouts…", "正在加载运动…")}</p>}
      {current && !current.logs && <div><ErrorNotice inline>{t("Could not load workouts.", "未能加载运动。")} </ErrorNotice><button type="button" className="text-button" onClick={() => { setResult(undefined); setRetry(value => value + 1); }}>{t("Retry", "重试")}</button></div>}
      {current?.logs && !eligible.length && <p>{t("No available Apple Health workouts on this date.", "这一天没有可关联的 Apple 健康运动。")}</p>}
      {visible.length > 0 && <div className={styles.workoutOptions} role="group" aria-label={t("Apple Health workouts", "Apple 健康运动")}>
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

function useWorkoutSources(ids: number[], initialLogs: TrainingLog[], enabled: boolean) {
  const { read } = useHealthData();
  const [loaded, setLoaded] = useState<TrainingLog[]>();
  const rows = new Map([...initialLogs, ...(loaded ?? [])].map(item => [item.id, item]));
  useEffect(() => {
    if (!enabled) return;
    const cached = new Set(initialLogs.map(item => item.id));
    const missing = ids.filter(id => !cached.has(id));
    if (!missing.length) return;
    const controller = new AbortController();
    void Promise.allSettled(missing.map(async id => {
      const response = await read(`/api/health/training/${id}`, { signal: controller.signal });
      if (!response.ok) throw new Error();
      return await response.json() as TrainingLog;
    })).then(results => {
      if (!controller.signal.aborted) setLoaded(results.flatMap(result => result.status === "fulfilled" ? [result.value] : []));
    });
    return () => controller.abort();
  }, [ids, initialLogs, enabled, read]);
  return { rows, loaded };
}

export function TrainingWorkoutSegments({ ids, initialLogs, occurredAt, onOpen }: { ids: number[]; initialLogs: TrainingLog[]; occurredAt: string; onOpen: () => void }) {
  const { english } = useLocale();
  const { rows } = useWorkoutSources(ids, initialLogs, true);
  const segments = ids.flatMap(id => { const row = rows.get(id); return row?.workout ? [row] : []; })
    .sort((a, b) => a.occurredAt.localeCompare(b.occurredAt));
  if (!segments.length) return null;
  const sessionDate = dateInEvaOrbit(new Date(occurredAt));
  return <ol className={rowStyles.workoutSegments} aria-label={english ? "Workout segments" : "运动分段"}>
    {segments.map(segment => {
      const sameDate = dateInEvaOrbit(new Date(segment.occurredAt)) === sessionDate;
      const dateTime = compactDateTimeValue(segment.occurredAt, segment.occurredHasExplicitTime);
      const seconds = segment.workout?.workout?.durationSeconds;
      const minutes = seconds === undefined ? segment.durationMinutes : seconds / 60;
      return <li key={segment.id}><button type="button" tabIndex={-1} onClick={onOpen}>
        <time dateTime={segment.occurredAt}>{sameDate && segment.occurredHasExplicitTime ? dateTime.slice(11) : dateTime.replace("T", " · ")}</time>
        <strong>{workoutActivityLabel(segment, english)}</strong>
        {minutes !== null && <span>{new Intl.NumberFormat(english ? "en" : "zh-CN", { maximumFractionDigits:1 }).format(minutes)} {english ? "min" : "分钟"}</span>}
      </button></li>;
    })}
  </ol>;
}

export function TrainingWorkoutLinks({ ids, initialLogs }: { ids: number[]; initialLogs: TrainingLog[] }) {
  const { english } = useLocale();
  const [open, setOpen] = useState(false);
  const { rows, loaded } = useWorkoutSources(ids, initialLogs, open);

  return <Disclosure title={english ? "Linked Apple Health workouts" : "已关联的 Apple 健康运动"} trailing={ids.length} open={open} onOpenChange={setOpen}>
    <ul className={styles.linkedWorkouts}>{ids.map(id => {
      const log = rows.get(id);
      return <li key={id}>{log?.workout ? <>
        <strong>{workoutActivityLabel(log, english)}</strong>
        <small>{compactDateTimeValue(log.occurredAt, log.occurredHasExplicitTime).replace("T", " · ")}</small>
        {open && !log.workoutDeleted && <TrainingWorkoutHeartRate trainingId={id}/>}
        {(hasTrainingDetails(log) || log.course || log.teacher) && <Disclosure title={english ? "Original workout details" : "原运动详情"}>
          {(log.course || log.teacher) && <p>{[log.course, log.teacher].filter(Boolean).join(" · ")}</p>}
          <TrainingRecordDetails log={log} english={english} />
        </Disclosure>}
      </> : <small>{!loaded ? english ? "Loading workout…" : "正在加载运动…" : english ? "Workout unavailable" : "运动暂不可用"}</small>}</li>;
    })}</ul>
  </Disclosure>;
}
