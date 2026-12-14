"use client";
import { SpectrumMetric } from "@/components/dot-metric";
import { Disclosure } from "@/components/disclosure";
import {useHealthData} from "@/components/health-data-context";
import { ErrorNotice } from "@/components/error-notice";
import { useServerDataState } from "@/components/use-data-refresh";
import { useCallback, useEffect, useState } from "react";
import {HealthLink as Link} from "@/components/health-data-context";
import { BottomLogScope } from "@/components/bottom-log-core";
import { FormSheet } from "@/components/form-sheet";
import { useLocale } from "@/components/locale-controller";
import { SleepSummary } from "@/components/sleep-summary";
import { homeDurationLabel } from "@/lib/home-day";
import { sleepDisplay, sleepTrendDays } from "@/lib/sleep";
import { EVAORBIT_TIME_ZONE } from "@/lib/time";
import styles from "./sleep-section.module.css";
import { subscribeDataChanged } from "@/lib/data-changed";
import type { ActualSleep, DailySleepSummary, MeasuredSleepNight } from "@/lib/sleep";

export function SleepSection({ initial, history, onRefresh }: { initial: DailySleepSummary; history?: MeasuredSleepNight[]; onRefresh: () => void }) {
  const {read}=useHealthData();

  const { english } = useLocale();
  const [summary, setSummary] = useServerDataState(initial);
  const [error, setError] = useState(false);
  const [sourcesOpen, setSourcesOpen] = useState(false);
  const [selectedNight, setSelectedNight] = useState<string | null>(null);
  const refresh = useCallback(async () => {
    try {
      const response = await read(`/api/health/sleep?date=${encodeURIComponent(summary.date)}`, { cache: "no-store" });
      if (!response.ok) throw new Error();
      setSummary(await response.json() as DailySleepSummary);
      setError(false);
    } catch { setError(true); }
  }, [setSummary, summary.date,read]);
  useEffect(() => subscribeDataChanged(["health", "calendar"], () => { void refresh(); }), [refresh]);
  const display = sleepDisplay(summary);
  const zone = display && "timeZone" in display ? display.timeZone : EVAORBIT_TIME_ZONE;
  const clock = (value: string) => new Intl.DateTimeFormat(english ? "en-US" : "zh-CN", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: zone }).format(new Date(value));
  const duration = (minutes: number) => homeDurationLabel(Math.round(minutes), english);
  const today = summary.actual ? [{ date: summary.date, durationMinutes: summary.actual.durationMinutes,
    episodes: [summary.actual, ...summary.secondary.map(row => row.actual)] }] : [];
  const nights = [...today, ...(history ?? []).filter(row => row.durationMinutes !== null && (!today.length || row.date !== summary.date))]
    .sort((a, b) => b.date.localeCompare(a.date));
  const trend = sleepTrendDays(summary.date, nights);
  const ceiling = Math.max(480, Math.ceil(Math.max(0, ...trend.map(row => row.minutes ?? 0)) / 120) * 120);
  const detail = selectedNight ? nights.find(row => row.date === selectedNight) : undefined;
  const nightDate = (date: string) => new Intl.DateTimeFormat(english ? "en" : "zh-CN", { month: "short", day: "numeric", weekday: "short", timeZone: "UTC" }).format(new Date(date));
  const episodeTime = (episode: ActualSleep, includeDate = false) => {
    const format = new Intl.DateTimeFormat(english ? "en" : "zh-CN", { hour: "2-digit", minute: "2-digit", hourCycle: "h23",
      timeZone: episode.timeZone, ...(includeDate ? { month: "short", day: "numeric" } : {}) });
    return format.format(new Date(episode.startAt)) + " – " + format.format(new Date(episode.endAt));
  };
  return <section className="health-section health-sleep-section" aria-labelledby="health-sleep-title">
    <BottomLogScope label={english ? "Sleep data sources" : "睡眠数据来源"} onClick={() => setSourcesOpen(true)} />
    {sourcesOpen && <FormSheet title={english ? "Sleep data sources" : "睡眠数据来源"} onClose={() => setSourcesOpen(false)}><div className="editor-card"><p>{english ? "Measured sleep comes from Apple Health. Sleep windows come from 3×3 or Apple Calendar. Manage the original records in those apps; EO reads and displays them here." : "实际睡眠来自 Apple 健康，睡眠窗口来自 3×3 或 Apple Calendar。请在对应应用管理原始记录，EO 会读取并展示。"}</p><div className="form-grid"><Link className="button secondary" href="/settings/health-native">{english ? "Apple Health & sync" : "Apple 健康与同步设置"}</Link><Link className="button secondary" href="/settings/apple-integration">{english ? "Calendar connection" : "日历连接与权限"}</Link></div></div></FormSheet>}
    <div className={`section-heading ${styles.dateHeading}`}><div><h2 id="health-sleep-title">{english ? "Daily sleep" : "当日睡眠"}</h2><p>{summary.date} · {english ? "Wake date" : "醒来日期"}</p></div><button className="text-button" onClick={() => { void refresh(); onRefresh(); }}>{english ? "Refresh" : "刷新"}</button></div>
    <div className={styles.main}>
      {display ? <>
        <div className={styles.duration}><span>{summary.actual ? english ? "Main sleep · measured" : "主睡眠 · 实测" : english ? "Sleep window · estimated" : "睡眠窗口 · 估算"}</span><strong><SpectrumMetric value={duration(display.durationMinutes)}/></strong></div>
        <dl className={styles.times}><div><dt>{summary.actual ? english ? "Fell asleep" : "入睡" : english ? "Window start" : "窗口开始"}</dt><dd>{clock(display.startAt)}</dd></div><div><dt>{summary.actual ? english ? "Woke up" : "醒来" : english ? "Window end" : "窗口结束"}</dt><dd>{clock(display.endAt)}</dd></div></dl>
        {summary.actual && summary.secondary.length > 0 && <p className={styles.other}><span>{english ? "Other sleep" : "其他睡眠"} {duration(summary.napMinutes)}</span><span>{english ? "Total measured" : "实测合计"} {duration(summary.actual.durationMinutes + summary.napMinutes)}</span></p>}
        {!summary.actual && <p className={styles.note}>{english ? "Measured sleep has not synced for this wake date. This window comes from Timeline." : "这个醒来日期的实际睡眠尚未同步，当前显示时间线估算窗口。"}</p>}
      </> : <div className={styles.empty}><strong>{english ? "No sleep data for this day" : "这一天暂无睡眠数据"}</strong><p>{english ? "Measured sleep has not synced for this wake date. Check the date or refresh after syncing." : "尚未收到这个醒来日期的实际睡眠，请核对日期或同步后刷新。"}</p></div>}
    </div>
    <section className={styles.history} aria-labelledby="sleep-history-title">
      <div className="section-heading"><h2 id="sleep-history-title">{english ? "Sleep trend · 7 nights" : "近 7 晚睡眠趋势"}</h2></div>
      <div className={styles.trendPanel}>
        <p className={styles.chartCaption}>{english ? "Measured main sleep" : "实测主睡眠"}</p>
        <div className={styles.chart}>
          <div className={styles.chartScale} aria-hidden="true">
            {[ceiling, ceiling / 2, 0].map(minutes => <span key={minutes}>{minutes / 60}{english ? "h" : "时"}</span>)}
          </div>
          <div className={styles.chartDays}>{trend.map(({ date, minutes }) => <button className={styles.chartDay} type="button" key={date}
            aria-haspopup="dialog" data-sleep-date={date}
            aria-label={nightDate(date) + " · " + (minutes === null ? english ? "No sleep record" : "无睡眠记录" : duration(minutes))}
            onClick={() => setSelectedNight(date)}>
            <span className={styles.chartTrack} aria-hidden="true">
              {minutes !== null ? <span className={styles.chartBar} data-sleep-bar style={{ height: (minutes / ceiling * 100) + "%" }} /> : <span className={styles.chartMissing}>–</span>}
            </span>
            <time aria-hidden="true" dateTime={date}>{date.slice(5).replace("-", "/")}</time>
          </button>)}</div>
        </div>
      </div>
    </section>
    {selectedNight && <FormSheet className={`centered-modal ${styles.nightSheet}`} title={nightDate(selectedNight)} dirty={false} onClose={() => setSelectedNight(null)}>
      {detail?.episodes?.length ? <ul className={styles.episodes}>{detail.episodes.map((episode, index) => <li key={episode.startAt + episode.endAt}>
        <strong>{index === 0 ? english ? "Main sleep" : "主睡眠" : english ? "Other sleep" : "其他睡眠"} · {duration(episode.durationMinutes)}</strong>
        <span>{episodeTime(episode, true)}</span>
        <span>{["Apple Health", episode.sourceName].filter(Boolean).join(" · ")}</span>
      </li>)}</ul> : detail?.durationMinutes != null ? <div className={styles.cachedDetail}>
        <strong>{duration(detail.durationMinutes)}</strong>
        <p>{english ? "Only sleep duration is available in the downloaded record." : "这笔下载的记录只有睡眠时长。"}</p>
      </div> : <p className={styles.noNight}>{english ? "No Apple Health sleep record for this wake date." : "这一天没有 Apple 健康睡眠记录。"}</p>}
    </FormSheet>}
    <Disclosure className={styles.details} title={english ? "Sleep details & data sources" : "睡眠明细与数据来源"}><div className={styles.detailsBody}><SleepSummary summary={summary} english={english} /></div></Disclosure>
    {error && <ErrorNotice role="status">{english ? "Could not refresh sleep. Try Refresh again." : "睡眠数据刷新失败，请再次点击刷新。"}</ErrorNotice>}
  </section>;
}
