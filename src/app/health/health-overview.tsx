"use client";

import {HealthLink as Link} from "@/components/health-data-context";
import { useSyncExternalStore, type ReactNode } from "react";
import { ClipboardHeart, Droplet, Dumbbell, Flame, MoonSleep, Weight } from "reicon-react";
import { useLocale } from "@/components/locale-controller";
import { homeDurationLabel } from "@/lib/home-day";
import { sleepDisplay, type MeasuredSleepNight, type DailySleepSummary } from "@/lib/sleep";
import { dateInEvaOrbit, shiftDate, EVAORBIT_TIME_ZONE } from "@/lib/time";
import { formatWeightKg, normalizeWeightKg } from "@/lib/weight";
import { periodDayForDate } from "@/lib/timeline";
import type { DailyNutritionSummary, MenstrualPeriod, ScheduledNotification, TrainingLog, WeightRecord } from "@/lib/types";
import { trainingTypeLabels } from "./training-log-editor";
import styles from "./health-overview.module.css";

import { readDesignTheme, subscribeDesignTheme } from "@/lib/theme-runtime";

type Props = {
  initialSleepHistory?: MeasuredSleepNight[];
  initialSleep: DailySleepSummary;
  initialEnergy: DailyNutritionSummary;
  initialTraining: TrainingLog[];
  initialWeights: WeightRecord[];
  initialPeriods: MenstrualPeriod[];
  initialMedicationReminders: ScheduledNotification[];
  today: string;
  children?: ReactNode;
};

export function HealthOverview({ initialSleepHistory, initialSleep: sleep, initialEnergy: energy, initialTraining, initialWeights, initialPeriods, initialMedicationReminders, today, children }: Props) {
  const { english } = useLocale();
  const spectrum = useSyncExternalStore(subscribeDesignTheme, readDesignTheme, () => "vintage") === "spectrum";
  const t = (en: string, zh: string) => english ? en : zh;
  const duration = (minutes: number) => homeDurationLabel(Math.round(minutes), english);
  const compactDuration = (minutes: number) => duration(minutes).replaceAll(" ", "").replace("小时", "时").replace("分钟", "分");
  const displaySleep = sleepDisplay(sleep);
  const weights = [...initialWeights].sort((a, b) => b.occurredAt.localeCompare(a.occurredAt));
  const latest = weights[0];
  const weightChange = latest && weights[1] ? normalizeWeightKg(latest.weightKg - weights[1].weightKg) : null;
  const training = initialTraining.filter(item => dateInEvaOrbit(new Date(item.occurredAt)) === today);
  const knownMinutes = training.reduce((sum, item) => sum + (item.durationMinutes ?? 0), 0);
  const hasDuration = training.some(item => item.durationMinutes !== null);
  const periodContext = periodDayForDate([...initialPeriods].sort((a,b) => b.startedOn.localeCompare(a.startedOn)), today, today);
  const period = periodContext?.period;
  const lastEnded = [...initialPeriods].filter(item => item.endedOn && item.endedOn <= today).sort((a, b) => b.endedOn!.localeCompare(a.endedOn!))[0];
  const periodDay = periodContext?.day ?? null;
  const reminder = [...initialMedicationReminders].sort((a, b) => a.scheduledAt.localeCompare(b.scheduledAt))[0];
  const number = (value: number | null) => value === null ? "—" : value.toLocaleString(english ? "en-US" : "zh-CN", { maximumFractionDigits: 0 });
  const date = (value: string, hasTime = false, zone = EVAORBIT_TIME_ZONE) => new Intl.DateTimeFormat(english ? "en-US" : "zh-CN", {
    month: "short", day: "numeric", ...(hasTime ? { hour: "2-digit", minute: "2-digit", hourCycle: "h23" as const } : {}), timeZone: zone,
  }).format(new Date(value));
  const clock = (value: string, zone: string) => new Intl.DateTimeFormat(english ? "en-US" : "zh-CN", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: zone }).format(new Date(value));
  return <div className={styles.overview}>
    <div className={styles.primary}>
      <Link href="/health?view=sleep" className={`${styles.tile} ${styles.sleep}`}>
        <div className={styles.tileTop}><MoonSleep weight="Filled" aria-hidden="true" /><strong className={styles.sleepValue}>{displaySleep ? spectrum ? <>{Math.floor(Math.round(displaySleep.durationMinutes) / 60)}<small>{english ? "h" : "时"}</small>{Math.round(displaySleep.durationMinutes) % 60}<small>{english ? "m" : "分"}</small></> : compactDuration(displaySleep.durationMinutes) : "—"}</strong></div>
        <div className={styles.tileCopy}><h2>{t("Sleep", "睡眠")}</h2><p>{date(`${sleep.date}T12:00:00+08:00`)} · {t("wake date", "醒来")}</p><p>{sleep.actual ? t("Main sleep · measured", "主睡眠 · 实测") : sleep.window ? t("Window · estimated", "睡眠窗口 · 估算") : t("No sleep data", "暂无睡眠数据")}</p></div>
        {displaySleep && <p className={styles.sleepTimes}>{clock(displaySleep.startAt, "timeZone" in displaySleep ? displaySleep.timeZone : EVAORBIT_TIME_ZONE)} — {clock(displaySleep.endAt, "timeZone" in displaySleep ? displaySleep.timeZone : EVAORBIT_TIME_ZONE)}</p>}
        {sleep.actual && sleep.secondary.length > 0 && <p className={styles.sleepOther}>{t("Other sleep", "其他睡眠")} {compactDuration(sleep.napMinutes)} · {t("Total", "合计")} {compactDuration(sleep.actual.durationMinutes + sleep.napMinutes)}</p>}
        {spectrum && <SleepTrend today={today} history={initialSleepHistory ?? [{date: sleep.date, durationMinutes: sleep.actual?.durationMinutes ?? null}]} english={english} />}
      </Link>
      <Link href="/health?view=weight" className={`${styles.tile} ${styles.weight}`}>
        <div className={styles.tileTop}><Weight weight="Filled" aria-hidden="true" /><strong>{latest ? formatWeightKg(latest.weightKg) : "—"}{latest && <small>kg</small>}</strong></div>
        <div className={styles.tileCopy}><h2>{t("Weight", "体重")}</h2><p>{latest ? date(latest.occurredAt, latest.occurredHasExplicitTime) : t("No weight recorded", "尚未记录体重")}</p>{weightChange !== null && <p>{t("Since previous", "相比上次")} {weightChange > 0 ? "+" : ""}{formatWeightKg(weightChange)} kg</p>}</div>
        {spectrum && <WeightTrend records={weights.slice(0, 7)} english={english} />}
      </Link>
    </div>
    <div className={styles.primary}>
      <Link href="/health?view=training" className={`${styles.tile} ${styles.training}`}>
        <div className={styles.tileTop}><Dumbbell weight="Filled" aria-hidden="true" /><strong>{training.length}<small>{t("logs", "次")}</small></strong></div>
        <div className={styles.tileCopy}><h2>{t("Training today", "今日训练")}</h2><p>{training.length ? [...new Set(training.map(item => trainingTypeLabels[item.trainingType][english ? "en" : "zh"]))].join(" · ") : t("No training logged", "尚未记录训练")}</p>{hasDuration && <p>{compactDuration(knownMinutes)} · {t("logged duration", "已记录时长")}</p>}</div>
      </Link>
      <Link href="/health?view=cycle" className={`${styles.tile} ${styles.cycle}`}>
        <div className={styles.tileTop}><Droplet weight="Filled" aria-hidden="true" /><strong className={periodDay ? undefined : styles.cycleStatus}>{periodDay ? <><small>{t("Day", "第")}</small>{periodDay}{!english && <small>天</small>}</> : lastEnded ? t("Ended", "已结束") : t("Not recorded", "待记录")}</strong></div>
        <div className={styles.tileCopy}><h2>{t("Period & medication", "经期与用药")}</h2><p>{period ? `${t("Started", "开始于")} ${date(`${period.startedOn}T12:00:00+08:00`)}` : lastEnded ? `${t("Last period", "上次")} ${date(`${lastEnded.startedOn}T12:00:00+08:00`)} — ${date(`${lastEnded.endedOn}T12:00:00+08:00`)}` : t("Record your first period", "记录第一次经期")}</p>{reminder && <p>{t("Next dose reminder", "下次服药提醒")}<br />{date(reminder.scheduledAt, true)}</p>}</div>
      </Link>
    </div>
    <Link href="/health?view=energy" className={`${styles.tile} ${styles.energy}`}>
      <div className={styles.energyHeading}><span><Flame weight="Filled" aria-hidden="true" /><h2>{t("Energy today", "今日能量")}</h2></span><small>{t("So far today", "截至目前")}</small></div>
      <dl className={styles.energyValues}>{[
        { label: t("Estimated intake", "估算摄入"), value: energy.estimatedIntakeKcal },
        { label: t("Expenditure", "消耗"), value: energy.totalExpenditureKcal },
        { label: t("Balance", "差额"), value: energy.energyBalance },
      ].map(item => <div key={item.label}><dt>{item.label}</dt><dd>{number(item.value)}{item.value !== null && <small>kcal</small>}</dd>{item.value === null && <span>{t("Not recorded", "未记录")}</span>}</div>)}</dl>
    </Link>
    {children}
    <Link href="/health/records" className={`${styles.tile} ${styles.records}`}><ClipboardHeart weight="Filled" aria-hidden="true" /><div className={styles.tileCopy}><h2>{t("Health records", "健康记录")}</h2><p>{t("View and add health records", "查看与新增健康记录")}</p></div></Link>
  </div>;
}


function SleepTrend({today, history, english}: {today:string; history:MeasuredSleepNight[]; english:boolean}) {
  const nights = Array.from({length:7}, (_, index) => {
    const date = shiftDate(today, index - 6);
    return {date, minutes:history.find(row => row.date === date)?.durationMinutes ?? null};
  });
  const maximum = Math.max(1, ...nights.map(row => row.minutes ?? 0));
  const description = nights.map(row => row.date + " " + (row.minutes === null ? english ? "not recorded" : "未记录" : Math.round(row.minutes) + (english ? " minutes" : "分钟"))).join("；");
  return <div className={styles.trend}>
    <span>{english ? "Last 7 nights · measured main sleep" : "近 7 晚 · 实测主睡眠"}</span>
    <svg viewBox="0 0 160 40" role="img" aria-label={description}>
      {nights.map((row,index) => row.minutes === null
        ? <text key={row.date} x={11 + index * 23} y="37" textAnchor="middle" fontSize="9" fill="currentColor">—</text>
        : <rect key={row.date} x={5 + index * 23} y={38 - row.minutes / maximum * 34} width="12" height={row.minutes / maximum * 34} rx="3" fill="currentColor" />)}
    </svg>
    <div className={styles.trendDates}><small>{nights[0].date.slice(5)}</small><small>{today.slice(5)}</small></div>
  </div>;
}

function WeightTrend({records, english}: {records:WeightRecord[]; english:boolean}) {
  const rows = [...records].sort((a,b) => a.occurredAt.localeCompare(b.occurredAt));
  const first = rows[0], last = rows.at(-1);
  const start = first ? Date.parse(first.occurredAt) : 0;
  const end = last ? Date.parse(last.occurredAt) : start;
  const minimum = Math.min(...rows.map(row => row.weightKg));
  const maximum = Math.max(...rows.map(row => row.weightKg));
  const points = rows.map(row => ({
    x:end === start ? 80 : 4 + (Date.parse(row.occurredAt) - start) / (end - start) * 152,
    y:maximum === minimum ? 20 : 36 - (row.weightKg - minimum) / (maximum - minimum) * 32,
  }));
  const description = rows.length ? rows.map(row => dateInEvaOrbit(new Date(row.occurredAt)) + " " + formatWeightKg(row.weightKg) + " kg").join("；") : english ? "No weight recorded" : "尚无体重记录";
  return <div className={styles.trend}>
    <span>{english ? "Latest 7 measurements" : "近 7 笔测量"}</span>
    <svg viewBox="0 0 160 40" role="img" aria-label={description}>
      {points.length >= 2 && <polyline points={points.map(point => point.x + "," + point.y).join(" ")} fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />}
      {points.map((point,index) => <circle key={rows[index].id} cx={point.x} cy={point.y} r="2.4" fill="currentColor" />)}
      {!points.length && <text x="80" y="25" textAnchor="middle" fontSize="10" fill="currentColor">—</text>}
    </svg>
    <div className={styles.trendDates}><small>{first ? dateInEvaOrbit(new Date(first.occurredAt)).slice(5) : "—"}</small><small>{last ? dateInEvaOrbit(new Date(last.occurredAt)).slice(5) : "—"}</small></div>
  </div>;
}
