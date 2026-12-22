"use client";
import { confirmAction } from "@/components/destructive-confirmation";
import { Disclosure } from "@/components/disclosure";
import {useFormPreview} from "@/components/form-preview";
import {useHealthData} from "@/components/health-data-context";
import { ErrorNotice } from "@/components/error-notice";
import { useServerDataState, useDataRefresh } from "@/components/use-data-refresh";
import { PageLogAction } from "@/components/bottom-log-core";

import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { ArrowSwapHorizontal } from "reicon-react";
import { Icon } from "@/components/icons";
import { useLocale } from "@/components/locale-controller";
import { compactDateTimeValue } from "@/components/date-time-field";
import { type TrainingBodyPart, type TrainingInputSuggestions, type TrainingLog, type TrainingType } from "@/lib/types";
import { dateInEvaOrbit, shiftDate } from "@/lib/time";
import { TrainingLogEditor, trainingBodyPartLabels, trainingTypeLabels } from "./training-log-editor";
import type { TrainingPlan } from "@/lib/types";
import { trainingPlanDayVariant } from "@/lib/training-plan";
import { trainingRecordsWithoutSources, trainingWorkoutSession } from "@/lib/training-workout";

import { TrainingPlanEditor } from "./training-plan-editor";
import { PageHeading } from "@/components/page-heading";
import { PageNavigationBackAction } from "@/components/page-navigation-heading";
import { TrainingHistory } from "./training-history";
import { TrainingRecovery } from "./training-recovery";
import type { OptionalTrainingDraft, TrainingRecoveryMode } from "@/lib/training-period";
import { TrainingSessionDetail, trainingRecordTitle } from "./training-session-detail";
import styles from "./training-section.module.css";

function TrainingRecordRow({ log, english, dateLabel, onOpen }: { log: TrainingLog; english: boolean; dateLabel?: string; onOpen: (row: HTMLButtonElement) => void }) {
  const title = trainingRecordTitle(log, english);
  const subtitle = [dateLabel, log.occurredHasExplicitTime && compactDateTimeValue(log.occurredAt, true).slice(11), log.teacher].filter(Boolean).join(" · ");
  return <article className={'training-log-row '+styles.recordRow} aria-label={(english ? "Training record: " : "训练记录：")+title}>
    <button type="button" className="training-log-main" aria-label={english ? "View training: "+title : "查看训练："+title} onClick={event => onOpen(event.currentTarget)}>
      <span><strong>{title}</strong>{subtitle && <small>{subtitle}</small>}</span>
      {log.durationMinutes != null && <span className="training-log-meta">{log.durationMinutes} {english ? "min" : "分钟"}</span>}
    </button>
  </article>;
}

type TimerPhase = { key: "left" | "right" | "switch" | "rest" | "work"; seconds: number };
const rowTimer: TimerPhase[] = Array.from({ length: 2 }, () => [
  {key:"left", seconds:45}, {key:"switch", seconds:15}, {key:"right", seconds:45}, {key:"rest", seconds:15},
] as TimerPhase[]).flat();
const deadBugTimer: TimerPhase[] = [{key:"work", seconds:30}];
const pushUpTimer: TimerPhase[] = [{key:"work", seconds:25}];

function ExerciseTimer({ phases, english }: { phases: TimerPhase[]; english: boolean }) {
  const [startedAt,setStartedAt] = useState<number|null>(null);
  const [phase,setPhase] = useState(0);
  const [left,setLeft] = useState(phases[0].seconds);
  const audio = useRef<AudioContext|null>(null);
  const t = (en: string, zh: string) => english ? en : zh;
  const labels = {left:t("Left","左侧"),right:t("Right","右侧"),switch:t("Switch","换边"),rest:t("Rest","休息"),work:t("Work","跟练")};
  useEffect(()=>()=>{ void audio.current?.close().catch(()=>{}); audio.current=null; },[]);
  useEffect(()=>{
    if(startedAt===null)return;
    let current=0;
    const timer=window.setInterval(()=>{
      const elapsed=Math.floor((Date.now()-startedAt)/1000);
      let next=0, end=phases[0].seconds;
      while(elapsed>=end && next<phases.length) {
        next++;
        end+=phases[next]?.seconds??0;
      }
      if(current!==next){
        current=next;
        const context=audio.current;
        if(context?.state==="running"){
          const tone=context.createOscillator(), gain=context.createGain(), now=context.currentTime;
          tone.frequency.value=next===phases.length?740:520;
          gain.gain.setValueAtTime(.12,now);
          gain.gain.exponentialRampToValueAtTime(.001,now+.18);
          tone.connect(gain).connect(context.destination);
          tone.start(now);
          tone.stop(now+.18);
        }
      }
      setPhase(next);
      setLeft(next===phases.length?0:end-elapsed);
      if(next===phases.length)setStartedAt(null);
    },125);
    return ()=>window.clearInterval(timer);
  },[phases,startedAt]);

  function toggle() {
    setPhase(0);
    setLeft(phases[0].seconds);
    if(startedAt!==null){setStartedAt(null);return;}
    try {
      const Audio = window.AudioContext ?? (window as Window & {webkitAudioContext?:typeof AudioContext}).webkitAudioContext;
      if(Audio){audio.current??=new Audio();void audio.current.resume().catch(()=>{});}
    } catch { /* Countdown still works without audio. */ }
    setStartedAt(Date.now());
  }

  const secondsText = Math.floor(left/60)+":"+String(left%60).padStart(2,"0");
  return <button type="button" className="text-button" aria-label={startedAt===null?t("Start timer","开始计时"):t("Reset timer","重置计时")}
    onClick={toggle}>{startedAt!==null ? <><span aria-live="polite">{labels[phases[phase]?.key??"work"]}</span> {secondsText}</> :
      phase===phases.length ? t("Again","再来一轮") :
      phases===rowTimer ? t("Start 4 min","开始 4 分钟") : t("Start "+phases[0].seconds+"s","开始 "+phases[0].seconds+" 秒")}</button>;
}

const planOpenPreference = "evaorbit.trainingPlanOpen";
function readPlanOpen() {
  try { return window.localStorage.getItem(planOpenPreference) !== "false"; }
  catch { return true; }
}
function subscribePlanOpen(onChange: () => void) {
  function storageChanged(event: StorageEvent) {
    if (event.key === planOpenPreference || event.key === null) onChange();
  }
  window.addEventListener("storage", storageChanged);
  return () => window.removeEventListener("storage", storageChanged);
}

export function TrainingSection({ initial, initialRecent, initialSuggestions, initialFocused, initialPlan, today, recoveryMode: initialRecoveryMode, overviewAction, onExitFocused }: { initial: TrainingLog[]; initialRecent: TrainingLog[]; initialSuggestions: TrainingInputSuggestions; initialFocused?: TrainingLog; initialPlan: TrainingPlan | null; today: string; recoveryMode?: TrainingRecoveryMode | null; overviewAction?:ReactNode; onExitFocused?:()=>void }) {
  const preview=useFormPreview();

  const {read}=useHealthData();

  useDataRefresh("/health", () => reload());
  const { english } = useLocale();
  const [logs, setLogs] = useServerDataState(initial);
  const [recent, setRecent] = useServerDataState(initialRecent);
  const [suggestions, setSuggestions] = useServerDataState(initialSuggestions);
  const [editing, setEditing] = useState<TrainingLog>();
  const [open, setOpen] = useState(false);
  const [historyRevision,setHistoryRevision]=useState(0);
  const [viewing, setViewing] = useState<TrainingLog | undefined>(initialFocused);
  const origin = useRef<{button:HTMLButtonElement; y:number} | null>(null);
  const restoreOrigin = useRef(false);
  const detailRef = useRef<HTMLDivElement>(null);
  const viewingId = viewing?.id;
  useLayoutEffect(() => {
    if (viewingId) {
      window.scrollTo(0, 0);
      detailRef.current?.focus({preventScroll:true});
    } else if (restoreOrigin.current && origin.current) {
      const {button,y} = origin.current;
      window.scrollTo(0,y);
      button.focus({preventScroll:true});
      restoreOrigin.current=false; origin.current=null;
    }
  },[viewingId]);
  const recordRequest = useRef<AbortController>(null);
  useEffect(() => () => recordRequest.current?.abort(), []);

  const [plan, setPlan] = useServerDataState(initialPlan);
  const savedPlanOpen = useSyncExternalStore(subscribePlanOpen, readPlanOpen, () => true);
  const [planOpenFallback, setPlanOpenFallback] = useState<boolean>();
  const [recoveryMode, setRecoveryMode] = useServerDataState(initialRecoveryMode);
  const [recoveryViewDate, setRecoveryViewDate] = useState<string>();
  const [recoveryPlanOpen, setRecoveryPlanOpen] = useState(false);
  const [optionalDraft, setOptionalDraft] = useState<OptionalTrainingDraft>();
  const showingRecovery = recoveryViewDate === today;
  const planOpen = showingRecovery ? recoveryPlanOpen : planOpenFallback ?? savedPlanOpen;
  const [planEditing, setPlanEditing] = useState(false);
  const [planCompletion, setPlanCompletion] = useState<{ plan: TrainingPlan; requestKey: string; short?:boolean }>();
  const [planError, setPlanError] = useState("");
  const [switching, setSwitching] = useState(false);
  const switchLock = useRef(false);
  const [previewDayId, setPreviewDayId] = useState<string | null>(null);
  const currentDay = plan?.days.find(day => day.id === plan.currentDayId);
  const baseDay = plan?.days.find(day => day.id === previewDayId) ?? currentDay;
  const [shortDayId,setShortDayId]=useState<string|null>(null);
  const short=Boolean(baseDay?.shortVersion && shortDayId===baseDay.id);
  const displayedDay=baseDay && trainingPlanDayVariant(baseDay,short);
  const previewing = Boolean(displayedDay && displayedDay.id !== plan?.currentDayId);
  const upNext = plan && currentDay ? `${english ? "Up next" : "待练"} · Day ${plan.days.indexOf(currentDay) + 1} · ${currentDay.name}` : english ? "No upcoming day" : "暂无待练";
  function changePlanOpen(next: boolean) {
    if (showingRecovery) { setRecoveryPlanOpen(next); return; }
    try {
      window.localStorage.setItem(planOpenPreference, String(next));
      window.dispatchEvent(new StorageEvent("storage", { key: planOpenPreference }));
      setPlanOpenFallback(undefined);
    } catch { setPlanOpenFallback(next); }
  }
  function acceptPlan(next: TrainingPlan) { setPlan(current => !current || next.version >= current.version ? next : current); setPreviewDayId(null); setShortDayId(null); }
  useEffect(() => {
    let active = true;
    async function refresh() {
      try {
        const response = await read("/api/health/training/plan");
        if (!response.ok) return;
        const next: TrainingPlan | null = await response.json();
        if (active && next) setPlan(current => !current || next.version >= current.version ? next : current);
      } catch { /* The current plan remains usable; completion checks its server version. */ }
    }
    const visible = () => { if (document.visibilityState === "visible") void refresh(); };
    window.addEventListener("focus", visible); document.addEventListener("visibilitychange", visible);
    return () => { active = false; window.removeEventListener("focus", visible); document.removeEventListener("visibilitychange", visible); };
  }, [setPlan,read]);
  async function switchDay(dayId: string) {
    if(preview)return;
    if (!plan || plan.currentDayId === dayId || switchLock.current) return;
    const dayIndex = plan.days.findIndex(day => day.id === dayId);
    if (dayIndex < 0 || !(await confirmAction(english ? `Set Day ${dayIndex + 1} as up next? This changes your plan progress without logging a workout.` : `将 Day ${dayIndex + 1} 设为待练？这会更改计划进度，不会新增训练记录。`, "switchDay"))) return;
    switchLock.current = true; setSwitching(true); setPlanError("");
    try {
      const response = await read("/api/health/training/plan", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...plan, currentDayId: dayId, expectedVersion: plan.version }) });
      const result = await response.json();
      if (!response.ok) { setPlanError(result.error); return; }
      acceptPlan(result);
    } catch { setPlanError(english ? "Could not switch day. Try again." : "未能切换训练日，请重试。"); }
    finally { switchLock.current = false; setSwitching(false); }
  }
  useEffect(() => {
    if (initialFocused || initialRecoveryMode === undefined) return;
    let request: AbortController | undefined;
    function refreshRecovery() {
      request?.abort();
      const controller = request = new AbortController();
      void read("/api/health/periods?trainingMode=true", { cache: "no-store", signal: controller.signal }).then(async response => {
        if (!response.ok) return;
        const data = await response.json();
        if (!controller.signal.aborted && data?.today === today &&
          (data.mode === null || data.mode === "rest" || data.mode === "optional")) setRecoveryMode(data.mode);
      }).catch(() => undefined);
    }
    const visible = () => { if (document.visibilityState === "visible") refreshRecovery(); };
    refreshRecovery();
    window.addEventListener("focus", visible);
    document.addEventListener("visibilitychange", visible);
    return () => {
      request?.abort();
      window.removeEventListener("focus", visible);
      document.removeEventListener("visibilitychange", visible);
    };
  }, [initialFocused, initialRecoveryMode, read, setRecoveryMode, today]);
  const pastLogs = recent.filter((log) => dateInEvaOrbit(new Date(log.occurredAt)) !== today);
  const sourceRows = useMemo(() => [...new Map([...recent, ...logs].map(log => [log.id, log])).values()], [logs, recent]);
  const todayRecords = trainingRecordsWithoutSources(logs, sourceRows);
  const pastRecords = trainingRecordsWithoutSources(pastLogs, sourceRows);
  const sourceWorkout = editing?.workout && !editing.planCompleted && !editing.workoutDeleted ? editing : undefined;
  const typeLabel = (type: TrainingType) => trainingTypeLabels[type][english ? "en" : "zh"];
  const bodyPartLabel = (part: TrainingBodyPart) => trainingBodyPartLabels[part][english ? "en" : "zh"];

  function openRecord(log?: TrainingLog, optional?: OptionalTrainingDraft) {
    recordRequest.current?.abort();
    setPlanCompletion(undefined); setOptionalDraft(optional); setEditing(log); setOpen(true);
  }
  function switchSchedule() {
    if (showingRecovery) { setRecoveryViewDate(undefined); setPlanOpenFallback(true); }
    else { setRecoveryViewDate(today); setRecoveryPlanOpen(true); }
  }
  function openDetail(log:TrainingLog, button:HTMLButtonElement) {
    const linked = log.workout ? trainingWorkoutSession(sourceRows,log.id) : undefined;
    origin.current={button,y:window.scrollY};
    recordRequest.current?.abort();
    setViewing(linked ?? log);
    if (!linked && log.workout && !log.planCompleted && !log.workoutDeleted) {
      const controller = new AbortController();
      recordRequest.current = controller;
      void read('/api/health/training/'+log.id+'?view=session',{signal:controller.signal}).then(async response=>{
        if (!response.ok) return;
        const record:TrainingLog=await response.json();
        if (!controller.signal.aborted && record.id!==log.id) {
          setViewing(current=>current?.id===log.id?record:current);
        }
      }).catch(()=>{ /* The cached Apple workout remains readable offline. */ });
    }
  }
  function closeDetail() {
    recordRequest.current?.abort();
    if (origin.current) restoreOrigin.current = true;
    else if (initialFocused) onExitFocused?.();
    setViewing(undefined);
  }
  function completeAndLog() {
    if (!plan) return;
    recordRequest.current?.abort();
    setPlanError("");
    setOptionalDraft(undefined);
    setPlanCompletion({ plan, requestKey: crypto.randomUUID(), short });
    setEditing(undefined);
    setOpen(true);
  }
  function close() {
    setOpen(false); setEditing(undefined); setPlanCompletion(undefined); setOptionalDraft(undefined);

  }

  async function reload(completedPlan?: TrainingPlan) {
    if (completedPlan) acceptPlan(completedPlan);
    setHistoryRevision(value=>value+1);
    try {
    const [logsResponse, recentResponse, suggestionsResponse] = await Promise.all([read(`/api/health/training?date=${encodeURIComponent(today)}`), read(`/api/health/training?from=${shiftDate(today,-6)}&to=${shiftDate(today,1)}`), read("/api/health/training/suggestions")]);
    if (logsResponse.ok) setLogs(await logsResponse.json());
    if (recentResponse.ok) setRecent(await recentResponse.json());
    if (suggestionsResponse.ok) setSuggestions(await suggestionsResponse.json());
    } catch { setPlanError(english ? "Saved. Refresh to reload training history." : "已保存，训练历史刷新失败，请刷新页面查看。"); }
  }

  return <>
    {viewing && <>
      <PageNavigationBackAction onBack={open ? null : closeDetail} />
      <TrainingSessionDetail key={viewing.id} record={viewing} sourceRows={sourceRows} english={english}
        focusRef={detailRef} onBack={closeDetail}
        onEdit={viewing.workout && (viewing.planCompleted || viewing.workoutDeleted) ? undefined : () => openRecord(viewing)} />
    </>}
    {open && <TrainingLogEditor compact={Boolean(sourceWorkout) || (!editing && !planCompletion)} record={sourceWorkout ? undefined : editing} sourceWorkout={sourceWorkout} initialDate={today} initialWorkouts={sourceRows} optionalDraft={optionalDraft} planCompletion={planCompletion} suggestions={suggestions} onSuggestionsChanged={setSuggestions} onClose={close}
      onSaved={async (completed, updated) => {
        if (viewing && updated) setViewing(updated);
        await reload(completed);
      }} onDeleted={async () => {if(viewing)closeDetail(); await reload();}} />}
    <div hidden={Boolean(viewing)}>
    {!viewing && <PageHeading eyebrow="" title={english ? "Training" : "训练"} action={overviewAction} />}
    <section className="health-section training-section">
    {planEditing && <TrainingPlanEditor plan={plan} exerciseSuggestions={suggestions.exercises ?? []} suggestions={suggestions} onSuggestionsChanged={setSuggestions} onSaved={acceptPlan} onClose={() => setPlanEditing(false)} />}
    <article className="training-plan-card" aria-label={english ? "Training cycle" : "训练循环"}>
      <Disclosure className={styles.planDisclosure} title={showingRecovery ? (english ? "Period workouts" : "经期课表") : plan?.name || (english ? "Training cycle" : "训练循环")} description={planOpen || !plan ? undefined : upNext} open={planOpen} onOpenChange={changePlanOpen} action={<div className={styles.planActions}>
        {!showingRecovery && plan && <button type="button" className={styles.planEdit} aria-label={english ? "Edit plan" : "编辑计划"} title={english ? "Edit plan" : "编辑计划"} disabled={switching} onClick={() => setPlanEditing(true)}><Icon name="edit" /></button>}
        <button type="button" className={styles.planEdit} aria-label={english ? "Toggle period workouts" : "切换经期课表"} aria-pressed={showingRecovery} title={showingRecovery ? (english ? "Back to regular plan" : "切回常规课表") : (english ? "Switch to period workouts" : "切换到经期课表")} onClick={switchSchedule}><ArrowSwapHorizontal className="icon" weight="Outline" aria-hidden="true" /></button>
      </div>}>
      {showingRecovery ? <TrainingRecovery open={planOpen} mode={recoveryMode} english={english} planName={currentDay?.name} onLog={draft => openRecord(undefined, draft)} /> : plan ? <>
      <div className={styles.planControls}>
        {plan.days.length > 0 && <div className="training-plan-progress" aria-label={english ? "Preview training days" : "预览训练日"}>{plan.days.map((day, index) => <button type="button" key={day.id} aria-pressed={day.id === displayedDay?.id} aria-current={day.id === plan.currentDayId ? "step" : undefined} disabled={switching} title={day.name} onClick={() => { setPreviewDayId(day.id); setPlanError(""); }}>Day {index + 1}</button>)}</div>}
      </div>
      {displayedDay ? <>
        <div className="training-plan-overview">
          <h3><span className="training-plan-day-kicker">Day {plan!.days.findIndex(day=>day.id===displayedDay.id) + 1}</span><span>{displayedDay.name}</span></h3>
          {displayedDay.durationMinutes && <span className="training-plan-duration">{english ? `About ${displayedDay.durationMinutes} min` : `预计 ${displayedDay.durationMinutes} 分钟`}</span>}
          <p className="training-plan-meta"><span>{typeLabel(displayedDay.trainingType)}</span>{displayedDay.bodyParts.length > 0 && <span>{displayedDay.bodyParts.map(bodyPartLabel).join(english ? " · " : "、")}</span>}</p>
        </div>
        {baseDay?.shortVersion && <div className={styles.cycleVersions} role="group" aria-label={english?"Workout version":"跟练版本"}>
          <button type="button" className="text-button" aria-pressed={!short} onClick={()=>setShortDayId(null)}>{english?"Regular":"常规"}</button>
          <button type="button" className="text-button" aria-pressed={short} onClick={()=>setShortDayId(baseDay.id)}>{english?"Light":"轻量"}</button>
        </div>}
        <div className="training-plan-day-content">
          {displayedDay.courseName&&<p className="training-plan-hint">{english ? "Course" : "课程"} · {displayedDay.courseName}</p>}
          {displayedDay.content && <p className="training-plan-content">{displayedDay.content}</p>}
          {(["warmup", "training"] as const).map(phase => <Fragment key={phase}>{phase === "training" && (displayedDay.videoUrls.length > 0 && <section className="training-plan-content-group" aria-label={english ? "Video practice" : "视频跟练"}><h4>{english ? "Video practice" : "视频跟练"}</h4><ul className="training-plan-videos">{displayedDay.videoUrls.map((url, index) => <li key={`${index}:${url}`}><a href={url} target="_blank" rel="noopener noreferrer"><span aria-hidden="true">▶</span> {displayedDay.videoTitles?.[url] || (english ? `Video ${index + 1}` : `视频 ${index + 1}`)}</a></li>)}</ul></section>)}{(displayedDay.exercises ?? []).some(exercise => (exercise.phase ?? "training") === phase) && <section className="training-plan-content-group" aria-label={phase === "warmup" ? english ? "Warm-up" : "热身" : english ? "Main training" : "正式训练"}><h4>{phase === "warmup" ? english ? "Warm-up" : "热身" : english ? "Main training" : "正式训练"}</h4><ul className="training-plan-exercise-summary">{displayedDay.exercises!.filter(exercise => (exercise.phase ?? "training") === phase).map(exercise => <li key={exercise.id}><strong className={styles.planExerciseName}>{exercise.image && <img src={exercise.image} alt="" />}{exercise.name}</strong><span>{[exercise.sets ? `${exercise.sets} ${english ? "sets" : "组"}` : "", exercise.target].filter(Boolean).join(" × ")}{baseDay?.shortVersion && (exercise.target==="30s" || exercise.id==="video-cycle-interval-row" || exercise.id==="video-cycle-knee-pushup") && <ExerciseTimer key={`${displayedDay.id}:${short}:${exercise.id}`} phases={exercise.id==="video-cycle-interval-row" ? rowTimer : exercise.id==="video-cycle-knee-pushup" ? pushUpTimer : deadBugTimer} english={english} />}</span></li>)}</ul></section>}</Fragment>)}
        </div>
        <div className="training-plan-footer"><p>{previewing ? english ? `Preview · Up next: Day ${plan!.days.indexOf(currentDay!) + 1}` : `预览中 · 待练仍为 Day ${plan!.days.indexOf(currentDay!) + 1}` : english ? "Up next · Rest days keep your place" : "Up next · 休息日不影响进度"}</p>{previewing ? <button type="button" className="button secondary" disabled={switching||preview} onClick={() => void switchDay(displayedDay.id)}>{english ? "Set as up next" : "设为待练"}</button> : <button type="button" className="button primary" disabled={switching} onClick={completeAndLog}>{baseDay?.shortVersion ? (english ? "Finish workout" : "完成本练") : displayedDay.exercises?.length ? english ? "Train & log" : "训练并记录" : english ? "Complete & log" : "完成并记录"}</button>}</div>
      </> : <p className="training-plan-hint">{english ? "No training days. Edit your plan to add one." : "暂无训练日，编辑计划即可添加。"}</p>}
      {planError && <ErrorNotice role="alert">{planError}</ErrorNotice>}
      </> : <>
        <p className="training-plan-hint">{english ? "Train in order, on your own schedule." : "按顺序练，不限日期。"}</p>
        <button type="button" className="text-button" onClick={() => setPlanEditing(true)}>{english ? "Set up plan" : "创建计划"}</button>
        {planError && <ErrorNotice role="alert">{planError}</ErrorNotice>}
      </>}
      </Disclosure>
    </article>
    <div className="section-heading"><div><h2>{english ? "Today's training" : "今日训练"}</h2></div><div className="training-heading-actions"><PageLogAction label={english ? "Log training" : "记录训练"} className="text-button training-add" onClick={() => openRecord()}><Icon name="plus" />{english ? "Log training" : "记录训练"}</PageLogAction></div></div>
    {todayRecords.length ? <div className="training-log-list">{todayRecords.map((log) => <TrainingRecordRow key={log.id} log={log} english={english} onOpen={button => openDetail(log,button)} />)}</div> : <p className="health-inline-empty">{english ? "No training logged today." : "今日还没有训练记录。"}</p>}
    <TrainingHistory today={today} revision={historyRevision} seed={pastRecords} english={english} renderRow={(log,dateLabel)=><TrainingRecordRow key={log.id} log={log} dateLabel={dateLabel} english={english} onOpen={button=>openDetail(log,button)} />}/>
  </section></div></>;
}
