"use client";
import {HomeTasksSummary} from "@/components/home-tasks-summary";
import {HomeHeadsUpBanners} from "@/components/home-heads-up";
import type {DueReminder} from "@/lib/types";
import {useBusinessRequest} from "@/components/business-request-context";
import { ErrorNotice } from "@/components/error-notice";
import { PageLoading } from "@/components/page-loading";

import type { ComponentProps, ComponentType, ReactNode } from "react";
import { useEffect, useEffectEvent, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { ArrowDown5, ArrowLeft2, ArrowRight2, DocumentText } from "reicon-react";
import { FormSheet } from "@/components/form-sheet";

import { calendarCategoryLabel, matchingCalendarRule, type CalendarRule } from "@/lib/calendar-interpretation";
import {readDesignTheme,subscribeDesignTheme} from "@/lib/theme-runtime";
import { homeDurationLabel, type HomeDayOverview } from "@/lib/home-day";
import type { UiLanguage } from "@/lib/locale";
import { playNativeHaptic } from "@/lib/native-haptics";
import { EVAORBIT_TIME_ZONE, dateInEvaOrbit, dateRange, shiftDate } from "@/lib/time";
import { periodDayForDate } from "@/lib/timeline";
import { buildCalendarTimelineEvents, calendarTimelineRangeLabel } from "@/lib/calendar-timeline";
import { HomeDayTimeline, shortDuration, type DisplayedRange, type TimelineEntryView } from "./home-day-timeline";
import type { FoodLog, CalendarEvent, TimelineEvent, TimelineMonthSummary } from "@/lib/types";

import { homeCacheChanged, readHomeSnapshot as cachedRead, saveHomeSnapshot as cachedSave } from "@/lib/home-cache";
import { HomeDatePill } from "./home-date-pill";
import capsuleStyles from "@/app/home-calendar-timeline.module.css";
import { symptomTimelineCopy } from "@/lib/symptom-episode";

const sourceMeta: Record<TimelineEvent["sourceType"], { en: string; zh: string }> = {
  journal:{en:"Journal",zh:"日记"},
  calendar: { en: "Calendar", zh: "日历" },
  food: { en: "Food", zh: "吃吃" }, drink: { en: "Drinks", zh: "喝喝" }, tracker: { en: "Trackers", zh: "观测" }, cat: { en: "Cats", zh: "咪子" }, health: { en: "Health", zh: "体征" }, training: { en: "Training", zh: "训练" }, person: { en: "Relations", zh: "她们" }, subscription: { en: "Subscription", zh: "订阅" }, media: { en: "Media", zh: "展架" }, chronicle: { en: "Chronicle", zh: "纪事" },
};
const openRecordLabel: Partial<Record<TimelineEvent["sourceType"], { en: string; zh: string }>> = {
  food: { en: "Open meal records", zh: "打开餐次记录" },
  drink: { en: "Open drink history", zh: "打开饮品历史" },
  tracker: { en: "Open tracker record", zh: "打开观测记录" },
  cat: { en: "Open cat records", zh: "打开咪子记录" },
  health: { en: "Open Health", zh: "打开体征" },
  training: { en: "Open training details", zh: "打开训练详情" },
  person: { en: "Open Relations", zh: "打开她们" },
  subscription: { en: "Open subscription details", zh: "打开订阅详情" },
};
const mealLabels: Record<string, { en: string; zh: string }> = { breakfast: { en: "Breakfast", zh: "早餐" }, lunch: { en: "Lunch", zh: "午餐" }, dinner: { en: "Dinner", zh: "晚餐" }, snack: { en: "Snack", zh: "加餐" }, late_night: { en: "Late night", zh: "夜宵" } };
const trainingLabels: Record<string, { en: string; zh: string }> = { cardio: { en: "Cardio", zh: "有氧训练" }, strength: { en: "Strength", zh: "无氧训练" }, mixed: { en: "Mixed training", zh: "混合训练" } };
const flowLabels: Record<string, { en: string; zh: string }> = { none: { en: "No flow", zh: "无经量" }, unspecified: { en: "Flow not specified", zh: "经量未指定" }, light: { en: "Light", zh: "少量" }, medium: { en: "Medium", zh: "中等" }, heavy: { en: "Heavy", zh: "大量" } };
function shiftMonth(month: string, offset: number) { const [year, value] = month.split("-").map(Number); return new Date(Date.UTC(year, value - 1 + offset, 1, 12)).toISOString().slice(0, 7); }

function startOfWeek(date: string) { const value = new Date(`${date}T12:00:00Z`); return shiftDate(date, -((value.getUTCDay() + 6) % 7)); }
function dateFor(month: string, day: number) { return `${month}-${String(day).padStart(2, "0")}`; }
function timeLabel(value: string, timeZone = EVAORBIT_TIME_ZONE) { return new Intl.DateTimeFormat("zh-CN", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone }).format(new Date(value)); }
function foodMealLabel(item: TimelineEvent, english: boolean) {
  if (item.sourceType !== "food" || typeof item.metadata.mealType !== "string") return undefined;
  const label = mealLabels[item.metadata.mealType];
  return english ? label?.en : label?.zh;
}
function titleFor(item: TimelineEvent, english: boolean) {
  if(item.sourceType==="journal"&&!item.metadata.hasTitle){
    const {journalExcerpt,journalMusicTitle,journalPhotoCount}=item.metadata;
    if(typeof journalExcerpt==="string"&&journalExcerpt)return journalExcerpt;
    if(typeof journalMusicTitle==="string"&&journalMusicTitle)return journalMusicTitle;
    if(typeof journalPhotoCount==="number"&&journalPhotoCount>0)return english?`${journalPhotoCount} photo${journalPhotoCount===1?"":"s"}`:`${journalPhotoCount} 张照片`;
    return english?"Untitled entry":"无标题日记";
  }
  if (item.eventType === "health.weight") return english ? "Weight" : "体重";
  if (item.eventType === "health.menstrual_flow") return item.metadata.isCycleStart ? (english ? "Period started" : "经期开始") : (english ? "Menstrual flow" : "经量记录");
  if (item.eventType === "health.medication_dose") return item.title;
  const meal = foodMealLabel(item, english); if (meal) return meal;
  if (item.sourceType === "training") { const course = typeof item.metadata.course === "string" ? item.metadata.course.trim() : ""; const training = typeof item.metadata.trainingType === "string" ? trainingLabels[item.metadata.trainingType] : null; return course || (training ? english ? training.en : training.zh : english ? "Training" : "训练"); }
  return item.title;
}
function relationNames(item: TimelineEvent) {
  const raw=item.metadata.personNames;
  return Array.isArray(raw) ? [...new Set(raw.flatMap(name=>typeof name==="string"&&name.trim()?[name.trim()]:[]))] : [];
}
function detailFor(item: TimelineEvent, english: boolean) {
  const symptom = symptomTimelineCopy(item, english);
  if (symptom) return symptom.detail;
  if (item.sourceType !== "person") return item.detail;
  const names = relationNames(item);
  const selfShare = typeof item.metadata.selfShareAmountMinor === "number" ? item.metadata.selfShareAmountMinor : null, total = typeof item.metadata.totalAmountMinor === "number" ? item.metadata.totalAmountMinor : null, amount = selfShare ?? total;
  const amountLabel = amount === null ? null : selfShare === null ? `¥${(amount / 100).toFixed(2)}` : `${english ? "Your share" : "你的份额"} ¥${(amount / 100).toFixed(2)}`;
  const note = typeof item.metadata.note === "string" ? item.metadata.note : null;
  const exchange=english?item.metadata.exchangeEn:item.metadata.exchangeZh;
  return [amountLabel, typeof exchange==="string"?exchange:null, note].filter(Boolean).join(" · ") || (names.length ? "" : item.detail);
}

export type HomeLinkProps = {href:string} & Pick<ComponentProps<"a">, "className" | "children" | "aria-label" | "title">;
const PlainLink = (props:HomeLinkProps) => <a {...props}/>;
const EmptySlot = () => null;
export type HomeTimelineProps = { initialDay:HomeDayOverview;dueItems?:DueReminder[];initialSummary:TimelineMonthSummary;language:UiLanguage;cacheScope:string;readOnly?:boolean;LinkComponent?:ComponentType<HomeLinkProps>;RuleEditor?:typeof import("./calendar-rule-sheet").CalendarRuleSheet;LogScope?:typeof import("./bottom-log").BottomLogScope;widgetStack?:ReactNode;dataSource?:{read:typeof cachedRead;save:typeof cachedSave} };
export function HomeCalendarTimeline({ initialDay, initialSummary, dueItems:initialDueItems, language, cacheScope, readOnly=false, LinkComponent=PlainLink, RuleEditor, LogScope, dataSource, widgetStack }:HomeTimelineProps) {
  const businessFetch=useBusinessRequest();
  const Link=LinkComponent, CalendarRuleSheet=RuleEditor ?? EmptySlot, BottomLogScope=LogScope ?? EmptySlot;
  const readHomeSnapshot=dataSource?.read ?? cachedRead,saveHomeSnapshot=dataSource?.save ?? cachedSave;
  const english = language === "en";
  const spectrum=useSyncExternalStore(subscribeDesignTheme,readDesignTheme,()=>"vintage")==="spectrum";
  const [today, setToday] = useState(readOnly ? dateInEvaOrbit() : initialDay.date);
  const [month, setMonth] = useState(initialSummary.month), [summaries, setSummaries] = useState<Record<string, TimelineMonthSummary>>({ [initialSummary.month]: initialSummary });
  const [selected, setSelected] = useState(initialDay.date), [calendarExpanded, setCalendarExpanded] = useState(false);
  const [days, setDays] = useState<Record<string, HomeDayOverview>>({ [initialDay.date]: initialDay });
  const [dueOverride,setDueOverride]=useState<{source:typeof initialDueItems;items:DueReminder[]}>();
  const dueItems=dueOverride?.source===initialDueItems ? dueOverride?.items : initialDueItems;
  const dueRefresh=useRef<AbortController|null>(null);
  const [loadingDate, setLoadingDate] = useState<string | null>(null), [loadingMonth, setLoadingMonth] = useState(false), [error, setError] = useState("");
  const [refreshFailed, setRefreshFailed] = useState(false);
  const [calendarDetail, setCalendarDetail] = useState<TimelineEvent | null>(null);
  const [mealDetail, setMealDetail] = useState<TimelineEvent | null>(null);
  const [ruleEditor, setRuleEditor] = useState<{ event: TimelineEvent; rule?: CalendarRule } | null>(null);
  const dayRequest = useRef<AbortController | null>(null), monthRequest = useRef<AbortController | null>(null), day = days[selected], events = day?.events ?? [];
  const backgroundMonthRequest = useRef<AbortController | null>(null), nativeRefreshRequest = useRef<AbortController | null>(null);
  const detailRule = !spectrum && calendarDetail && day ? matchingCalendarRule(calendarDetail.title, day.calendarInterpretation, true) : null;
  const detailCategory = day?.calendarInterpretation.categories.find(category => category.id === detailRule?.categoryId);
  const [year, monthNumber] = month.split("-").map(Number), leading = (new Date(Date.UTC(year, monthNumber - 1, 1)).getUTCDay() + 6) % 7, dayCount = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate(), selectedWeekStart = startOfWeek(selected);
  const visibleWeek = useMemo(() => Array.from({ length: 7 }, (_, index) => shiftDate(selectedWeekStart, index)), [selectedWeekStart]);
  const weekSummariesReady = visibleWeek.every((date) => summaries[date.slice(0, 7)]);
  const monthLabel = new Intl.DateTimeFormat(english ? "en" : "zh-CN", { year: "numeric", month: "long", timeZone: "UTC" }).format(new Date(`${month}-01T12:00:00Z`));
  const periods = useMemo(() => [...new Map(Object.values(summaries).flatMap((summary) => summary.periods ?? []).map((period) => [period.id, period])).values()], [summaries]);
  const periodContext = periodDayForDate(periods, selected, today), periodFlow = events.find((item) => item.eventType === "health.menstrual_flow" && item.metadata.periodId === periodContext?.period.id), periodDose = events.find((item) => item.eventType === "health.medication_dose" && item.metadata.periodId === periodContext?.period.id);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const updateToday = () => {
      clearTimeout(timer);
      const now = new Date(), date = dateInEvaOrbit(now);
      setToday(date);
      timer = setTimeout(updateToday, Date.parse(dateRange(date).to) - now.getTime());
    };
    timer = setTimeout(updateToday, 0);
    document.addEventListener("visibilitychange", updateToday);
    return () => { clearTimeout(timer); document.removeEventListener("visibilitychange", updateToday); };
  }, []);

  const refreshChangedData = useEffectEvent(async () => {
    const date = selected, requiredMonths = calendarExpanded ? [month] : [...new Set(visibleWeek.map(value => value.slice(0, 7)))];
    const needsDay = Boolean(dataSource) || readOnly || date !== initialDay.date;
    const monthsToRead = requiredMonths.filter(value => Boolean(dataSource) || readOnly || value !== initialSummary.month);
    nativeRefreshRequest.current?.abort(); dayRequest.current?.abort(); monthRequest.current?.abort(); backgroundMonthRequest.current?.abort();
    const controller = new AbortController(); nativeRefreshRequest.current = controller;
    // Invalidate other cached dates without resetting selection, expansion or unsaved drafts.
    setDays(current => Object.fromEntries(Object.entries(current).filter(([key]) => key === date || key === today)));
    setSummaries(current => Object.fromEntries(Object.entries(current).filter(([value]) => requiredMonths.includes(value))));
    try {
      const readDay = async (key: string) => {
        const day = await readHomeSnapshot<HomeDayOverview>(cacheScope, `/api/home-day?date=${key}`, controller.signal, () => {}, true);
        if (!controller.signal.aborted) setDays(current => ({...current,[key]:day}));
      };
      await Promise.all([
        needsDay ? readDay(date) : Promise.resolve(),
        Promise.all(monthsToRead.map(value => readHomeSnapshot<TimelineMonthSummary>(cacheScope, `/api/timeline?month=${value}`, controller.signal, () => {}, true))).then(summaries => {
          if (!controller.signal.aborted) setSummaries(current => ({...current,...Object.fromEntries(summaries.map(summary => [summary.month, summary]))}));
        }),
        date !== today ? readDay(today) : Promise.resolve(),
      ]);
      if (controller.signal.aborted) return;
      setRefreshFailed(false);
    } catch (reason) {
      if (!controller.signal.aborted && (reason as Error)?.name !== "AbortError") setRefreshFailed(true);
    }
  });
  useEffect(() => {
    void saveHomeSnapshot(cacheScope, `/api/home-day?date=${initialDay.date}`, initialDay);
    void saveHomeSnapshot(cacheScope, `/api/timeline?month=${initialSummary.month}`, initialSummary);
    let alive = true;
    queueMicrotask(() => { if (alive) { setDays(current => ({ ...current, [initialDay.date]: initialDay })); setSummaries(current => ({ ...current, [initialSummary.month]: initialSummary })); } });
    return () => { alive = false; };
  }, [cacheScope, initialDay, initialSummary, saveHomeSnapshot]);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const refresh = () => { clearTimeout(timer); timer = setTimeout(() => { void refreshChangedData(); }, 100); };
    const changedStorage = (event: StorageEvent) => { if (event.key === "eo:home-revision" || event.key === null) refresh(); };
    const visible = () => { if (document.visibilityState === "visible") refresh(); };
    window.addEventListener(homeCacheChanged, refresh);
    window.addEventListener("storage", changedStorage);
    window.addEventListener("online", refresh);
    document.addEventListener("visibilitychange", visible);
    return () => {
      clearTimeout(timer);
      window.removeEventListener(homeCacheChanged, refresh);
      window.removeEventListener("storage", changedStorage);
      window.removeEventListener("online", refresh);
      document.removeEventListener("visibilitychange", visible);
      dayRequest.current?.abort(); monthRequest.current?.abort(); nativeRefreshRequest.current?.abort();
      dueRefresh.current?.abort();
    };
  }, []);
  useEffect(() => () => nativeRefreshRequest.current?.abort(), [selected, month, calendarExpanded]);

  useEffect(() => {
    if (loadingMonth) return;
    const requiredMonths = calendarExpanded ? [month] : [...new Set(visibleWeek.map((date) => date.slice(0, 7)))], missingMonths = requiredMonths.filter((value) => !summaries[value]);
    if (!missingMonths.length) return;
    const controller = new AbortController();
    backgroundMonthRequest.current = controller;
    void Promise.all(missingMonths.map(value => readHomeSnapshot<TimelineMonthSummary>(cacheScope, `/api/timeline?month=${value}`, controller.signal, () => {}))).then((results) => { if (!controller.signal.aborted) setSummaries((current) => Object.fromEntries([...Object.entries(current), ...results.map((result) => [result.month, result])])); }).catch(() => undefined);
    return () => controller.abort();
  }, [calendarExpanded, month, summaries, visibleWeek, cacheScope, loadingMonth, readHomeSnapshot]);

  async function loadDay(date: string, force = date === today && date !== initialDay.date) {
    setRefreshFailed(false);
    setSelected(date); setError("");
    dayRequest.current?.abort(); const controller = new AbortController(); dayRequest.current = controller; setLoadingDate(date);
    try { const show = (result: HomeDayOverview) => setDays(current => ({ ...current, [date]: result })); const result = await readHomeSnapshot<HomeDayOverview>(cacheScope, `/api/home-day?date=${date}`, controller.signal, show, force); if (!controller.signal.aborted) show(result); }
    catch (reason) { if ((reason as Error).name !== "AbortError") setError(english ? "Could not load this day" : "无法读取这一天"); }
    finally { if (dayRequest.current === controller) setLoadingDate(null); }
  }
  async function refreshDay(date:string, invalidateRules = false) {
    try {
      const signal = new AbortController().signal;
      await Promise.all([
        readHomeSnapshot<HomeDayOverview>(cacheScope, `/api/home-day?date=${date}`, signal, () => {}, true).then(nextDay => setDays(current => ({ ...(invalidateRules ? {} : current), [date]: nextDay }))),
        readHomeSnapshot<TimelineMonthSummary>(cacheScope, `/api/timeline?month=${date.slice(0, 7)}`, signal, () => {}, true).then(summary => setSummaries(current => ({ ...current, [summary.month]: summary }))),
      ]);
      setRefreshFailed(false);
    }
    catch (reason) { if ((reason as Error)?.name !== "AbortError") setError(english ? "Saved, but this day could not refresh" : "已保存，但这一天刷新失败"); }
  }
  function refreshSelectedDate(invalidateRules=false){return refreshDay(selected,invalidateRules);}
  async function refreshTasks(completedOn?:string) {
    dueRefresh.current?.abort();
    const controller=new AbortController();
    dueRefresh.current=controller;
    await Promise.all([
      refreshSelectedDate(),
      completedOn&&completedOn!==selected ? refreshDay(completedOn) : Promise.resolve(),
      (async()=>{
        try {
          const path="/api/reminders/due";
          const items=dataSource
            ? await readHomeSnapshot<DueReminder[]>(cacheScope,path,controller.signal,()=>{},true)
            : await businessFetch(path,{cache:"no-store",signal:controller.signal}).then(async response=>{
              if(!response.ok)throw new Error("Could not refresh reminders");
              return await response.json() as DueReminder[];
            });
          if(!controller.signal.aborted)setDueOverride({source:initialDueItems,items});
        } catch { /* The most recent available snapshot is still usable. */ }
      })(),
    ]);
  }
  async function changeMonth(nextMonth: string) {
    monthRequest.current?.abort(); const controller = new AbortController(); monthRequest.current = controller; setLoadingMonth(true); setError("");
    setMonth(nextMonth); playNativeHaptic("selection");
    const nextDate = today.startsWith(nextMonth) ? today : `${nextMonth}-01`;
    try { const show = (result: TimelineMonthSummary) => setSummaries(current => ({ ...current, [nextMonth]: result })); await Promise.all([loadDay(nextDate), readHomeSnapshot<TimelineMonthSummary>(cacheScope, `/api/timeline?month=${nextMonth}`, controller.signal, show).then(result => { if (!controller.signal.aborted) show(result); })]); }
    catch (reason) { if ((reason as Error).name !== "AbortError") setError(english ? "Could not load this month" : "无法读取这个月份"); }
    finally { if (monthRequest.current === controller) setLoadingMonth(false); }
  }
  function selectCalendarDate(date: string) { setMonth(date.slice(0, 7)); playNativeHaptic("selection"); void loadDay(date); }
  function returnToToday() { const todayMonth = today.slice(0, 7); if (month !== todayMonth) void changeMonth(todayMonth); else { playNativeHaptic("selection"); void loadDay(today); } }
  function moveCalendar(offset: number) { if (calendarExpanded) void changeMonth(shiftMonth(month, offset)); else selectCalendarDate(shiftDate(selected, offset * 7)); }
  function calendarDay(date: string) {
    const daySummary = calendarExpanded || weekSummariesReady ? summaries[date.slice(0, 7)]?.days[date] : undefined, context = periodDayForDate(periods, date, today), count = daySummary?.count ?? 0, periodLabel = context ? english ? `, period day ${context.day}` : `，经期第 ${context.day} 天` : "";
    const weekday = (new Date(`${date}T12:00:00Z`).getUTCDay() + 6) % 7;
    return <button type="button" key={date} className={selected === date ? "selected" : ""} data-today={date === today} data-before-today={date < today} data-has-record={count > 0} data-highlighted={daySummary?.highlighted === true} data-outside-month={date.slice(0, 7) !== month} data-period={Boolean(context)} aria-current={date === today ? "date" : undefined} aria-pressed={selected === date} aria-label={`${date}${periodLabel}${count ? english ? `, ${count} entries` : `，${count} 条记录` : english ? ", no entries" : "，没有记录"}`} onClick={() => selectCalendarDate(date)}><HomeDatePill english={english} weekday={weekday} day={Number(date.slice(-2))} hasRecord={count > 0}/></button>;
  }

  function timelineSummary(item: TimelineEvent, view: TimelineEntryView, displayedRange?: DisplayedRange) {
    const {metadata:meta}=item, source=sourceMeta[item.sourceType], calendar=item.sourceType==="calendar";
    const meal=meta.calendarMeal as FoodLog["calendarMeal"];
    const start=Date.parse(meal?.startAt??item.occurredAt),end=Date.parse(meal?.endAt??item.endAt??"");
    // Spectrum clips its clock to the day; Vintage keeps the complete clock range.
    const duration=view==="list"&&end>start
      ? spectrum&&displayedRange ? displayedRange.end-displayedRange.start : end-start
      : item.sourceType==="training"&&typeof meta.durationMinutes==="number" ? meta.durationMinutes*60000 : 0;
    const kcal=item.eventType==="food.meal"?meta.totalEstimatedKcal:meta.estimatedKcal;
    const metric=item.eventType==="health.weight"&&typeof meta.weightKg==="number"&&Number.isFinite(meta.weightKg)?`${Number(meta.weightKg.toFixed(2))} kg`
      : item.sourceType==="drink"&&typeof meta.consumedVolumeMl==="number"&&Number.isFinite(meta.consumedVolumeMl)?`${Number(meta.consumedVolumeMl.toFixed(2))} ml`
      : item.sourceType==="food"&&typeof kcal==="number"&&Number.isFinite(kcal)?`≈${Math.round(kcal)} kcal`
      : Number.isFinite(duration)&&duration>0?shortDuration(duration):null;
    const title=item.sourceType==="food"?(item.eventType==="food.meal"?item.detail.trim()||item.title.trim():item.title.trim())
      : item.sourceType==="training"&&item.title.trim()&&item.title!=="Training"?item.title.trim():titleFor(item,english);
    const location=item.association?.calendar.location||(calendar?meta.location:meta.foodPlaceName);
    const place=typeof location==="string"?location.trim():"";
    const dateSpan=item.sourceType==="journal"&&typeof meta.journalStart==="string"&&typeof meta.journalEnd==="string"
      ? `${meta.journalStart.slice(5).replace("-","/")} – ${(meta.journalStart.slice(0,4)===meta.journalEnd.slice(0,4)?meta.journalEnd.slice(5):meta.journalEnd).replaceAll("-","/")}` : "";
    const names=item.sourceType==="person"?relationNames(item):[];
    const context=[english?source.en:source.zh, symptomTimelineCopy(item,english)?.summary, names.join(english?", ":"、"), foodMealLabel(item,english),
      item.association?.type==="calendar_training"&&(english?"Training":"运动"),
      calendar&&meta.status==="tentative"&&(english?"Tentative":"待定"),place,dateSpan];
    return {title,metric,place,context:[...new Set(context.filter(value=>value&&value!==title))].join(" · ")};
  }

  function renderTimelineEntry(item: TimelineEvent, view: TimelineEntryView, displayedRange?: DisplayedRange) {
    const summary=timelineSummary(item,view,displayedRange);
    const context=<span className={capsuleStyles.listSource}>{summary.context}</span>;
    return <span className={`${capsuleStyles.entryCopy} ${spectrum?capsuleStyles.spectrumCopy:capsuleStyles.vintageCopy}`} data-with-metric={Boolean(summary.metric)||undefined} data-journal-preview={item.sourceType==="journal"||undefined}>
      {spectrum&&context}
      <strong className="user-content">{summary.title}</strong>
      {summary.metric&&<span className={capsuleStyles.metric}>{summary.metric}</span>}
      {!spectrum&&context}
    </span>;
  }

  function recordDetailsWithLink(content: ReactNode, href: string, source: TimelineEvent["sourceType"]) {
    const label = openRecordLabel[source]?.[english ? "en" : "zh"] ?? (english ? "Open record" : "打开记录");
    return <div className={capsuleStyles.detailWithAction}>
      <div>{content}</div>
      <Link className={capsuleStyles.detailActionIcon} href={href} aria-label={label} title={label}>
        <DocumentText size={17} weight="Outline" aria-hidden="true" />
      </Link>
    </div>;
  }

  function renderTimelineDetails(item:TimelineEvent,showTitle:boolean,displayedRange?:DisplayedRange,overlapDetails?:ReactNode) {
    const calendar=item.sourceType==='calendar',meal=item.metadata.calendarMeal as FoodLog['calendarMeal'];
    const boundary=(value:string)=>{const date=dateInEvaOrbit(new Date(value));return date===selected?timeLabel(value):`${date} ${timeLabel(value)}`;};
    const range=(start:string,end:string|null,explicit=true,includeDuration=true)=>{
      if(!explicit)return english?'Date only':'仅日期';
      const duration=includeDuration&&end&&Date.parse(end)>Date.parse(start)?homeDurationLabel(Math.round((Date.parse(end)-Date.parse(start))/60000),english):'';
      return [`${boundary(start)}${end?' → '+boundary(end):''}`,duration].filter(Boolean).join(' · ');
    };
    const repeatsRange=(start:string,end:string|null)=>displayedRange &&
      Date.parse(start)===displayedRange.start && Date.parse(end??start)===displayedRange.end;
    const association=item.association;
    if(association){
      const {calendar:linked}=association;
      const training=association.type === "calendar_training" ? association.training : null;
      const href=association.type === "calendar_tracker" ? `/trackers/${association.tracker.id}?entry=${association.entry.id}` : association.training.href;
      const openCalendar=()=>{const original=buildCalendarTimelineEvents([linked],dateRange(dateInEvaOrbit(new Date(linked.startAt))))[0];if(original)setCalendarDetail(original);};
      const records=<div className={capsuleStyles.relatedRecords}>
        <section>
          <h4>{english?"Calendar":"日历"}</h4>
          {!repeatsRange(linked.startAt,linked.endAt)&&<p className={capsuleStyles.detailTime}>{range(linked.startAt,linked.endAt)}</p>}
          {linked.location&&<p className={`user-content ${capsuleStyles.detailSource}`}>{linked.location}</p>}
          {linked.notes&&<p className="user-content">{linked.notes}</p>}
          {(!spectrum||training)&&<button type="button" className="section-link" onClick={openCalendar}>{english?'Calendar options':'日历选项'}</button>}
        </section>
        {association.type === "calendar_tracker" ? <section>
          <h4 className="user-content">{english?"Tracker":"观测"} · {association.tracker.name}</h4>
          {!repeatsRange(association.entry.occurredAt,association.entry.endAt)&&<p className={capsuleStyles.detailTime}>{range(association.entry.occurredAt,association.entry.endAt)}</p>}
          {association.entry.note&&<p className="user-content">{association.entry.note}</p>}
        </section> : <section>
          <h4 className="user-content">{english?"Training":"运动"} · {titleFor(association.training,english)}</h4>
          {association.workoutSegments && association.workoutSegments.length > 1 ? (
            <div aria-label={english ? "Workout segments" : "分段运动"}>
              {association.workoutSegments.map(segment => <p key={segment.id} className={capsuleStyles.detailTime}>
                {trainingLabels[segment.trainingType][english ? "en" : "zh"]} · {range(segment.startAt, segment.endAt)}
              </p>)}
            </div>
          ) : <p className={capsuleStyles.detailTime}>{range(association.training.occurredAt,association.training.endAt,true,false)}</p>}
          {association.training.detail&&<p className="user-content">{association.training.detail}</p>}
          {typeof association.training.metadata.notes === "string" && <p className="user-content home-sleep-notes">{association.training.metadata.notes}</p>}
        </section>}
      </div>;
      return <>
        {showTitle&&<h3 className="user-content">{titleFor(item,english)}</h3>}
        {recordDetailsWithLink(records,href,training?"training":"tracker")}
        {!spectrum&&<Link className="section-link" href="/settings/timeline-association">{english?'Association settings':'关联设置'}</Link>}
        {overlapDetails}
      </>;
    }
    const summary=timelineSummary(item, displayedRange?"list":"untimed",displayedRange);
    const location=calendar?String(item.metadata.location??item.detail):'';
    let detail=calendar?'':detailFor(item,english);
    if (item.eventType === "health.weight" && typeof item.metadata.weightKg === "number") {
      detail = detail.replace(/^\d+(?:\.\d+)? kg(?: · |$)/, "");
    }
    if (item.sourceType === "drink" && typeof item.metadata.consumedVolumeMl === "number") {
      detail = detail.split(" · ").filter(part => part !== item.metadata.foodPlaceName && !/^\d+(?:\.\d+)? ml$/.test(part)).join(" · ");
    }
    const repeatsSummary=(value:string)=>value.trim()===summary.title||Boolean(summary.place&&value.trim()===summary.place);
    const start=calendar?String(item.metadata.startAt):meal?.startAt??item.occurredAt;
    const end=calendar?String(item.metadata.endAt):meal?.endAt??item.endAt;
    const time=!displayedRange||repeatsRange(start,end) ? "" :
      calendar?calendarTimelineRangeLabel(item,english,selected,()=> ""):range(start,end,item.hasExplicitTime||Boolean(meal),false);
    const notes=String(item.metadata.notes??item.metadata.note??'');
    const showLocation=Boolean(location.trim()&&!repeatsSummary(location));
    const showNotes=Boolean(notes.trim()&&!repeatsSummary(notes)&&notes!==detail&&notes!==location&&!(item.sourceType==="person"&&detail.endsWith(" · "+notes)));
    const rule=!spectrum&&calendar&&day?matchingCalendarRule(item.title,day.calendarInterpretation,true):null;
    const category=day?.calendarInterpretation.categories.find(category=>category.id===rule?.categoryId);
    const calendarMealEvent=meal ? item.metadata.calendarEvent as TimelineEvent|undefined : undefined;
    const mealLocation=String(calendarMealEvent?.metadata.location??'').trim();
    const mealNotes=meal?.notes?.trim();
    const content=<>
      {showTitle&&<h3 className="user-content">{titleFor(item,english)}</h3>}
      {time&&<p className={capsuleStyles.detailTime}>{time}</p>}
      {meal&&<p className={capsuleStyles.detailSource}>{english?"Time from Calendar":"时间来自日历"}</p>}
      {showLocation&&<p className={`user-content ${capsuleStyles.detailSource}`}>{location}</p>}
      {detail&&!repeatsSummary(detail)&&<p className="user-content">{detail}</p>}
      {showNotes&&<p className="user-content">{notes}</p>}
      {(spectrum||(!category&&(readOnly||!RuleEditor)))&&calendar&&!time&&!showLocation&&!showNotes&&<p className={capsuleStyles.detailSource}>{english?"No additional details":"无其他详情"}</p>}
      {mealLocation&&<p className={`user-content ${capsuleStyles.detailSource}`}>{mealLocation}</p>}
      {mealNotes&&mealNotes!==mealLocation&&mealNotes!==notes&&<p className="user-content">{mealNotes}</p>}
    </>;
    if(!calendar){
      const href=item.sourceType==="tracker" ? `${item.href}?entry=${item.sourceId}` : item.href;
      const noDetails=!showTitle&&!time&&!meal&&(!detail||repeatsSummary(detail))&&!showNotes;
      const empty = <p className={capsuleStyles.detailSource}>{english?"No additional details":"无其他详情"}</p>;
      if (!spectrum && noDetails && overlapDetails) return recordDetailsWithLink(overlapDetails,href,item.sourceType);
      return <>
        {recordDetailsWithLink(noDetails ? empty : content,href,item.sourceType)}
        {!spectrum&&calendarMealEvent&&<button type="button" className="section-link" onClick={()=>setCalendarDetail(calendarMealEvent)}>{english?'View Calendar event':'查看日历事项'}</button>}
        {overlapDetails}
      </>;
    }
    return <>
      {content}
      {category&&<p>{english?'EO meaning':'EO 解读'} · {calendarCategoryLabel(category,english)}{rule&&!rule.enabled?(english?' · Disabled':' · 已停用'):''}</p>}
      {!spectrum && !readOnly && RuleEditor && <button type="button" className={capsuleStyles.ruleAction} onClick={()=>setRuleEditor({event:item,rule:rule??undefined})}>{rule ? (english?"Edit interpretation rule":"编辑解读规则") : (english?"Define interpretation rule":"定义解读规则")}</button>}
      {overlapDetails}
    </>;
  }

  return <section className={`today-focus home-calendar-card ${capsuleStyles.capsules}`} aria-label={english ? "Calendar and daily overview" : "日历与每日概览"}>
    <section className="home-calendar" aria-label={english ? "Calendar" : "日历"}>
      <header className="home-calendar-header"><h2>{monthLabel}</h2><div className="home-calendar-actions">{selected !== today && <button type="button" className="home-calendar-today" onClick={returnToToday} disabled={loadingMonth}>{english ? "Today" : "今天"}</button>}<button type="button" className="home-calendar-previous" aria-label={calendarExpanded ? english ? "Previous month" : "上个月" : english ? "Previous week" : "上一周"} disabled={loadingMonth} onClick={() => moveCalendar(-1)}><ArrowLeft2 className="home-calendar-action-icon" size={15} weight="Outline" aria-hidden="true" /></button><button type="button" className="home-calendar-next" aria-label={calendarExpanded ? english ? "Next month" : "下个月" : english ? "Next week" : "下一周"} disabled={loadingMonth} onClick={() => moveCalendar(1)}><ArrowRight2 className="home-calendar-action-icon" size={15} weight="Outline" aria-hidden="true" /></button><button type="button" className="home-calendar-toggle" aria-label={calendarExpanded ? english ? "Show week" : "收起为周" : english ? "Show month" : "展开月份"} aria-expanded={calendarExpanded} onClick={() => { playNativeHaptic("selection"); setCalendarExpanded((current) => !current); }}><ArrowDown5 className="home-calendar-action-icon" size={14} weight="Outline" aria-hidden="true" /></button></div></header>
      <div className="home-calendar-grid" data-expanded={calendarExpanded} key={calendarExpanded ? month : selectedWeekStart}>{calendarExpanded && Array.from({ length: leading }, (_, index) => <span className="home-calendar-blank" key={`leading-${index}`} aria-hidden="true" />)}{(calendarExpanded ? Array.from({ length: dayCount }, (_, index) => dateFor(month, index + 1)) : visibleWeek).map(calendarDay)}</div>
    </section>
    {(error || refreshFailed) && <ErrorNotice role="alert">{error || (english ? "Synced data could not refresh. Please try again." : "同步数据刷新失败，请重试。")}</ErrorNotice>}
    <HomeHeadsUpBanners items={days[today]?.headsUp ?? initialDay.headsUp ?? []} english={english} LinkComponent={Link}/>
    {!day ? <PageLoading title="这一天" englishTitle="day" inline /> : <>
      <div className="home-day-grid home-day-grid--compact">
        <HomeTasksSummary key={selected} tasks={day.tasks} completedItems={day.completedItems} reminders={dueItems??[]} remindersAvailable={dueItems!==undefined} date={selected} readOnly={readOnly} english={english} LinkComponent={Link} onChanged={completedOn=>void refreshTasks(completedOn)}/>
      </div>
      {widgetStack}
      <section className="home-day-timeline" aria-busy={loadingDate === selected}>
        <header className="home-day-heading"><h2>{english ? "Timeline" : "时间轴"}</h2></header>
        {periodContext && <div className="home-period-context"><strong>{english ? "Period" : "经期"}</strong><span>{english ? `Day ${periodContext.day}` : `第 ${periodContext.day} 天`}</span>{periodFlow && typeof periodFlow.metadata.flow === "string" && flowLabels[periodFlow.metadata.flow] && <span>{english ? flowLabels[periodFlow.metadata.flow].en : flowLabels[periodFlow.metadata.flow].zh}</span>}{periodDose && <span>{english ? `${periodDose.title} recorded` : `已记录 ${periodDose.title}`}</span>}</div>}
        {events.length ? <HomeDayTimeline key={selected} date={selected} events={events} english={english} spectrum={spectrum} timeLabel={timeLabel} renderEntry={renderTimelineEntry} renderDetails={renderTimelineDetails} JournalLink={Link} /> : <p className="home-today-empty">{english ? "No timeline records on this day" : "这一天还没有时间轴记录"}</p>}
      </section>
    </>}
    <BottomLogScope selectedDate={selected} onSaved={refreshTasks} />
    {mealDetail && <FormSheet title={titleFor(mealDetail, english)} onClose={() => setMealDetail(null)}><div className="home-time-detail"><p className="user-content">{mealDetail.detail}</p><p>{timeLabel(mealDetail.occurredAt)}–{timeLabel(mealDetail.endAt!)} · {english ? "Time from Calendar" : "时间来自日历"}</p><p className="home-time-context">{english ? "Food and Calendar describe one meal. The original Food time is preserved." : "饮食内容和日历时段已合并为同一顿饭，原饮食时间保留。"}</p><Link className="button secondary" href={mealDetail.href}>{english ? "Edit Food record" : "编辑饮食记录"}</Link>{Boolean(mealDetail.metadata.calendarEvent) && <button type="button" className="button secondary" onClick={() => { setCalendarDetail(mealDetail.metadata.calendarEvent as TimelineEvent); setMealDetail(null); }}>{english ? "View Calendar event" : "查看日历事项"}</button>}</div></FormSheet>}
    {calendarDetail && !ruleEditor && <FormSheet title={english ? "Calendar event" : "日历事项"} onClose={() => setCalendarDetail(null)}>
      <div className="home-calendar-detail">
        <h3 className="user-content">{calendarDetail.title}</h3>
        <p>{calendarTimelineRangeLabel(calendarDetail, english)}</p>
        {calendarDetail.metadata.status === "tentative" && <p>{english ? "Tentative" : "待定"}</p>}
        {Boolean(calendarDetail.metadata.notes) && <p className="user-content home-calendar-detail-notes">{String(calendarDetail.metadata.notes)}</p>}
        <p className="home-calendar-detail-context">{english ? "Synced Calendar event. Its presence does not confirm that it happened or was completed." : "来自同步的 Calendar 事项；出现在这里，不代表已发生或已完成。"}</p>
        {detailCategory && <p>{english ? "EO meaning" : "EO 解读"} · {calendarCategoryLabel(detailCategory, english)}{!detailRule?.enabled && (english ? " · Disabled" : " · 已停用")}</p>}
        {!spectrum && <><button className="button secondary" type="button" disabled={readOnly || !RuleEditor} onClick={() => setRuleEditor({ event: calendarDetail, rule: detailRule ?? undefined })}>{detailRule ? english ? "Edit interpretation rule" : "编辑解读规则" : english ? "Define interpretation" : "定义解读方式"}</button>
        <Link href="/settings/calendar-interpretation" className="section-link">{english ? "Manage all interpretation rules" : "管理全部解读规则"}</Link></>}
      </div>
    </FormSheet>}
{!readOnly && ruleEditor && day && <CalendarRuleSheet settings={day.calendarInterpretation} initialTitle={ruleEditor.event.title} rule={ruleEditor.rule} records={[ruleEditor.event, ...day.events.filter(event => event.sourceType === "calendar" && event.sourceId !== ruleEditor.event.sourceId)].map(event => ({ id: Number(event.sourceId), title: event.title, startAt: String(event.metadata.startAt), endAt: String(event.metadata.endAt), isAllDay: Boolean(event.metadata.isAllDay), notes: String(event.metadata.notes ?? ""), location: String(event.metadata.location ?? ""), timezone: typeof event.metadata.timezone === "string" ? event.metadata.timezone : null, status: event.metadata.status as CalendarEvent["status"], createdAt: "", updatedAt: "" }))} onClose={() => setRuleEditor(null)} onSaved={() => refreshSelectedDate(true)} />}
  </section>;
}
