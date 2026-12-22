"use client";
import styles from "./notification-rules.module.css";

import { DateTimeInput } from "@/components/date-time-input";
import { confirmDestructive } from "@/components/destructive-confirmation";
import { ErrorNotice } from "@/components/error-notice";
import { useSectionSwipe } from "@/components/use-section-swipe";
import { useRememberedState } from "@/components/use-remembered-state";
import { useServerDataState, useDataRefresh } from "@/components/use-data-refresh";

import { useEffect, useRef, useState } from "react";
import { BarkNotificationControl } from "@/components/bark-notification-control";
import Link from "next/link";
import { Icon } from "@/components/icons";
import { ToastNotice } from "@/components/action-toast";
import { FormSheet } from "@/components/form-sheet";
import { NativeNotificationControl } from "@/components/native-notification-control";
import { SettingsDetail } from "@/components/settings-detail";
import { Disclosure } from "@/components/disclosure";
import { PushNotificationControl } from "@/components/push-notification-control";
import type { ApiError, CatRoutine, MealReminderRule, NotificationDelivery, Pet, Reminder, ScheduledNotification } from "@/lib/types";
import { ReminderEditor } from "../cats/reminder-editor";
import { RoutineEditor } from "../cats/routine-editor";
import { reconcileNativeNotifications } from "@/lib/native-bridge";
import { useLocale } from "@/components/locale-controller";

type Data = { upcoming: ScheduledNotification[]; routines: CatRoutine[]; reminders: Reminder[]; history: NotificationDelivery[]; mealRules: MealReminderRule[] };
type Tab = "upcoming" | "rules" | "history" | "channels";
const sections = ["upcoming", "rules", "history", "channels"] as const;
const tabLabel:Record<Tab,string>={upcoming:"即将发生",rules:"规则",history:"投递记录",channels:"通知渠道"};
function dateTime(value: string, english = false) { return new Date(value).toLocaleString(english ? "en-US" : "zh-CN", { month: "short", day: "numeric", year: "numeric", hour: "2-digit", minute: "2-digit" }); }
function reminderDate(reminder:Reminder, english:boolean){return reminder.nextDueAt?(reminder.dueHasExplicitTime?dateTime(reminder.nextDueAt,english):new Date(reminder.nextDueAt).toLocaleDateString(english ? "en-US" : "zh-CN",{month:"short",day:"numeric",year:"numeric"})):english?"No next date":"没有下次日期";}
function month(value: string, english:boolean) { const date = new Date(value); const now = new Date(); if (date.toDateString() === now.toDateString()) return english ? "Today" : "今天"; return date.toLocaleDateString(english ? "en-US" : "zh-CN", { month: "long", year: "numeric" }); }

export function NotificationsView({ pets, initial }: { pets: Pet[]; initial: Data }) {

  useDataRefresh("/notifications", () => load());
  const { english } = useLocale();
  const [barkEnabled, setBarkEnabled] = useState(false);
  const openedReminder = useRef(false);
  const swipeRoot = useRef<HTMLDivElement>(null), swipeNav = useRef<HTMLElement>(null);
  const [data, setData] = useServerDataState(initial);
  const [tab, setTab] = useRememberedState<Tab>("NotificationsView:tab", "upcoming"); const [panel, setPanel] = useState<"new" | "routine" | "reminder" | null>(null); const [selected, setSelected] = useState<ScheduledNotification | null>(null); const [editingRoutine, setEditingRoutine] = useState<CatRoutine>(); const [editingReminder, setEditingReminder] = useState<Reminder>(); const [message, setMessage] = useState(""); const [error, setError] = useState(""); const [sheetBusy, setSheetBusy] = useState(false); const [actionBusyId, setActionBusyId] = useState<number | null>(null);
  useSectionSwipe({ active: tab, sections, rootRef: swipeRoot, feedbackRef: swipeNav, onChange: setTab, enabled: panel === null, ignoreSelector: ".notification-channels, .notification-detail, .notification-rules", interactiveSurfaceSelector: ".notification-row-main" });
  useEffect(() => {
    if (openedReminder.current) return;
    const id = Number(new URLSearchParams(window.location.search).get("reminderId"));
    const item = data.upcoming.find(value => value.id === id);
    if (!item) return;
    const timer = window.setTimeout(() => {
      openedReminder.current = true;
      setTab("upcoming"); setSelected(item);
      requestAnimationFrame(() => document.getElementById(`reminder-${id}`)?.scrollIntoView({ block: "center" }));
    }, 0);
    return () => window.clearTimeout(timer);
  }, [data.upcoming, setTab]);
  const version = useRef(0);
  const [refreshFailed, setRefreshFailed] = useState(false);
  const [pendingRule, setPendingRule] = useState<number | null>(null);
  async function load() {
    const current = ++version.current;
    try {
      const response = await fetch("/api/notifications");
      if (!response.ok) throw new Error();
      const next = await response.json() as Data;
      if (current !== version.current) return;
      setData(next);
      setRefreshFailed(false);
    } catch {
      if (current === version.current) setRefreshFailed(true);
    } finally {
      if (current === version.current) {
        try { await reconcileNativeNotifications(); } catch { /* Web Push remains available. */ }
      }
    }
  }
  async function updateReminder(reminder: Reminder, action: "complete" | "cancel" | "toggle") {
    if (actionBusyId !== null || pendingRule) return;
    const routine = reminder.sourceType === "cat_routine";
    if (action === "cancel" && !routine && !confirm(english ? "Cancel this reminder?" : "取消这条提醒？")) return;
    const enabled = !reminder.isActive;
    const suffix = action === "complete" ? "/complete" : action === "cancel" && routine ? "/skip" : "";
    const options = action === "toggle" ? {
      method:"PATCH", headers:{"Content-Type":"application/json"},
      body:JSON.stringify({isActive:enabled, status:enabled ? "scheduled" : "cancelled", cancelledAt:enabled ? null : new Date().toISOString()})
    } : {method:suffix ? "POST" : "DELETE"};
    setActionBusyId(reminder.id);
    setError("");
    setMessage("");
    try {
      const response = await fetch(`/api/reminders/${reminder.id}${suffix}`, options);
      if (!response.ok) throw new Error();
      setSelected(null);
      if (action === "complete") setMessage(routine
        ? english ? "Routine completed. Next occurrence scheduled." : "例行事项已完成，已安排下一次提醒。"
        : english ? "Task completed" : "任务已完成");
      else if (action === "cancel") setMessage(routine
        ? english ? "Skipped this occurrence only" : "已跳过本次提醒，后续提醒保留。"
        : english ? "Reminder cancelled" : "已取消提醒");
      else setMessage(english ? "Reminder updated" : "提醒已更新");
      await load();
    } catch {
      setError(english ? "Could not update the reminder. Try again." : "提醒更新失败，请重试。");
    } finally { setActionBusyId(null); }
  }
  async function deleteRoutine(routine: CatRoutine) {
    if (pendingRule || actionBusyId !== null || !(await confirmDestructive(english?`Delete routine “${routine.title}”?`:`删除「${routine.title}」？`))) return;
    setPendingRule(routine.id);
    setError("");
    setMessage("");
    try {
      const response = await fetch(`/api/cats/routines/${routine.id}`, {method:"DELETE"});
      if (!response.ok) throw new Error();
      setData(previous => ({...previous, routines:previous.routines.filter(item => item.id !== routine.id)}));
      setMessage(english ? "Routine deleted" : "例行事项已删除");
      await load();
    } catch {
      setError(english ? "Could not delete the routine. Try again." : "例行事项删除失败，请重试。");
    } finally { setPendingRule(null); }
  }
  return <div ref={swipeRoot}><SettingsDetail className="notifications-page" title={english ? "Notifications" : "通知"} description={english ? "Manage reminders and delivery channels separately." : "管理提醒安排、规则与通知渠道。"} action={<button className="button primary" onClick={() => { setError(""); setMessage(""); setPanel("new"); }}><Icon name="plus"/>{english ? "New reminder" : "新增提醒"}</button>}>{message && <ToastNotice message={message} onShown={() => setMessage("")} />}{error && <ErrorNotice role="alert">{error}</ErrorNotice>}
    {refreshFailed && <><ErrorNotice>{english ? "Could not refresh reminders. Showing previous data." : "提醒刷新失败，当前显示上次读取的数据。"}</ErrorNotice>
      <button className="text-button" onClick={() => void load()}>{english ? "Refresh reminders" : "刷新提醒"}</button></>}
    <nav ref={swipeNav} className="notification-tabs" aria-label={english ? "Notification sections" : "通知分类"}>{sections.map(value => <button key={value} aria-pressed={tab === value} className={tab === value ? "active" : ""} onClick={() => setTab(value)}>{english ? ({upcoming:"Upcoming",rules:"Rules",history:"Delivery history",channels:"Channels"} as const)[value] : tabLabel[value]}{value === "upcoming" && <span>{data.upcoming.length}</span>}</button>)}</nav>
    {panel === "new" && <FormSheet title={english ? "Add reminder" : "新增提醒"} onClose={() => setPanel(null)} submitLabel={english ? "Save one-time task" : "保存单次任务"} busy={sheetBusy}><ReminderEditor pets={pets} onSavingChange={setSheetBusy} onCancel={() => setPanel(null)} onSaved={() => { setPanel(null); setMessage(english ? "Reminder created" : "已创建提醒"); void load(); }}/></FormSheet>}
    {panel === "routine" && editingRoutine && <FormSheet title={english ? "Edit routine" : "编辑例行事项"} onClose={() => { setPanel(null); setEditingRoutine(undefined); }} submitLabel={english ? "Save routine" : "保存例行事项"} busy={sheetBusy}><RoutineEditor pets={pets} editing={editingRoutine} onSavingChange={setSheetBusy} onCancel={() => setPanel(null)} onSaved={value => { setPanel(null); setEditingRoutine(undefined); setMessage(value); void load(); }}/></FormSheet>}
    {panel === "reminder" && editingReminder && <FormSheet title={english ? "Edit reminder" : "编辑提醒"} onClose={() => { setPanel(null); setEditingReminder(undefined); }} submitLabel={english ? "Save changes" : "保存修改"} busy={sheetBusy}><ReminderEditor pets={pets} editing={editingReminder} onSavingChange={setSheetBusy} onCancel={() => setPanel(null)} onSaved={() => { setPanel(null); setEditingReminder(undefined); setMessage(english ? "Reminder updated" : "提醒已更新"); void load(); }}/></FormSheet>}
    {tab === "channels" && <div className="settings-notification-channels"><p className="settings-inline-note">{english ? "Configure where reminders are delivered. Changes here do not change reminder rules." : "设置提醒的投递方式，不影响提醒规则。"}</p><div className="notification-channels"><BarkNotificationControl onChange={setBarkEnabled} />{barkEnabled && <p className="channel-note">以下为备用通道的设备状态；当前业务推送由 Bark 发送。</p>}<Disclosure className="settings-help" title={english ? "Device & browser channels" : "设备与浏览器渠道"} description={barkEnabled ? english ? "Backup channels · Bark is active" : "备用渠道 · 当前使用 Bark" : english ? "iPhone and browser delivery" : "iPhone 与浏览器投递"}><NativeNotificationControl /><PushNotificationControl /></Disclosure></div></div>}
    {tab === "upcoming" && <Upcoming items={data.upcoming} selected={selected} busyId={actionBusyId} onSelect={setSelected} onEdit={item => { setError(""); if (item.isRoutine) { const routine = data.routines.find(value => value.id === item.sourceId); if (routine) { setEditingRoutine(routine); setPanel("routine"); } } else { setEditingReminder(item); setPanel("reminder"); } }} onComplete={item=>void updateReminder(item,"complete")} onCancel={item => void updateReminder(item,"cancel")}/>}
    {tab === "rules" && <Rules
      english={english}
      mealRules={data.mealRules}
      onMealRulesSaved={mealRules => { setData(current => ({ ...current, mealRules })); setMessage(english ? "Meal reminders saved" : "三餐提醒已保存"); }}
      routines={data.routines}
      reminders={data.reminders}
      onEditRoutine={routine => { setEditingRoutine(routine); setPanel("routine"); }}
      onEditReminder={reminder => { setEditingReminder(reminder); setPanel("reminder"); }}
      onToggleReminder={reminder => void updateReminder(reminder,"toggle")}
      busy={pendingRule !== null || actionBusyId !== null}
      onDeleteRoutine={deleteRoutine}
    />}
    {tab === "history" && <History english={english} items={data.history}/>}
  </SettingsDetail></div>;
}

function Upcoming({ items, selected, busyId, onSelect, onEdit, onComplete, onCancel }: { items: ScheduledNotification[]; selected: ScheduledNotification | null; busyId: number | null; onSelect: (item: ScheduledNotification | null) => void; onEdit: (item: ScheduledNotification) => void; onComplete:(item:ScheduledNotification)=>void; onCancel: (item: ScheduledNotification) => void }) { const {english}=useLocale(); let current = ""; return <section className="notification-list">{items.length ? items.map(item => { const group = month(item.scheduledAt,english); const heading = group !== current; current = group; const busy = busyId === item.id; return <div key={item.id}>{heading && <h2>{group}</h2>}<article id={`reminder-${item.id}`} className={selected?.id === item.id ? "expanded" : ""}><button className="notification-row-main" onClick={() => onSelect(selected?.id === item.id ? null : item)}><time>{new Date(item.scheduledAt).toLocaleDateString(english ? "en-US" : "zh-CN", { month: "short", day: "numeric" })}<small>{item.dueHasExplicitTime?new Date(item.scheduledAt).toLocaleTimeString(english ? "en-US" : "zh-CN", { hour: "2-digit", minute: "2-digit" }):english?"Date only":"仅日期"}</small></time><span><strong>{item.subjectLabel} · {item.title}</strong><small>{item.sourceLabel}{item.dueHasExplicitTime?(item.leadTimeMinutes ? english ? ` · ${item.leadTimeMinutes} min before` : ` · 提前 ${item.leadTimeMinutes} 分钟` : english ? " · At due time" : " · 到期时"):english ? " · No push time" : " · 未设推送时间"}</small></span><Icon name="arrow"/></button>{selected?.id === item.id && <div className="notification-detail"><dl><div><dt>{english?"Status":"状态"}</dt><dd>{item.status}</dd></div><div><dt>{english?"Due":"到期"}</dt><dd>{reminderDate(item,english)}</dd></div><div><dt>{english?"Source":"来源"}</dt><dd>{item.sourceLabel}</dd></div>{item.note && <div><dt>{english?"Note":"备注"}</dt><dd>{item.note}</dd></div>}</dl><div className="page-actions">{item.sourceType === "important_date" ? <Link className="button secondary" href="/days">{english?"Edit date":"编辑日子"}</Link> : item.sourceType === "task_due" ? <Link className="button secondary" href="/tasks">{english?"Edit task":"编辑任务"}</Link> : <button className="button secondary" disabled={busy} onClick={() => onEdit(item)}>{item.isRoutine ? english ? "Edit routine" : "编辑例行事项" : english ? "Edit" : "编辑"}</button>}{item.sourceType!=="important_date"&&<button className="button primary compact" disabled={busy} onClick={()=>onComplete(item)}>{busy ? english ? "Working…" : "处理中…" : english ? "Done" : "完成"}</button>}<button className="text-button danger" disabled={busy} onClick={() => onCancel(item)}>{busy ? english ? "Working…" : "处理中…" : item.isRoutine ? english ? "Skip this reminder" : "跳过本次提醒" : english ? "Cancel reminder" : "取消提醒"}</button></div></div>}</article></div>; }) : <div className="notifications-empty"><Icon name="history"/><strong>{english?"Nothing scheduled":"暂无待办提醒"}</strong></div>}</section>; }

function routineSchedule(item:CatRoutine, english:boolean) {
  const interval = english ? `Every ${item.intervalValue} ${item.intervalUnit}${item.intervalValue === 1 ? "" : "s"}`
    : `每 ${item.intervalValue} ${({day:"天",week:"周",month:"个月"})[item.intervalUnit]}`;
  const lead = item.reminderLeadMinutes;
  const when = !lead ? english ? "At due time" : "到期时"
    : lead % 60 ? english ? `${lead} min before` : `提前 ${lead} 分钟`
    : english ? `${lead / 60}h before` : `提前 ${lead / 60} 小时`;
  return [interval, when, item.repeatWhileOverdue && (english ? "Daily if overdue" : "逾期后每天提醒")].filter(Boolean).join(" · ");
}

function Rules({ busy, english, mealRules, onMealRulesSaved, routines, reminders, onEditRoutine, onEditReminder, onToggleReminder, onDeleteRoutine }: { busy:boolean; english:boolean; mealRules:MealReminderRule[]; onMealRulesSaved:(rules:MealReminderRule[])=>void; routines: CatRoutine[]; reminders: Reminder[]; onEditRoutine: (item: CatRoutine) => void; onEditReminder: (item: Reminder) => void; onToggleReminder: (item: Reminder) => void; onDeleteRoutine: (item: CatRoutine) => void }) { return <section className="notification-rules"><Disclosure className="settings-help" title={english ? "Missing meal reminders" : "三餐漏记提醒"} description={(english ? "Enabled: " : "已启用：") + mealRules.filter(rule=>rule.enabled).length}><MealReminderSettings english={english} rules={mealRules} onSaved={onMealRulesSaved}/></Disclosure><Disclosure className="settings-help" title={english ? "Recurring reminders" : "循环提醒"} trailing={routines.length}>{routines.map(item => <article className={styles.row} key={`routine-${item.id}`}><div><strong>{item.scope === "household" ? english ? "Household" : "家庭" : english ? "Cats" : "猫咪"} · {item.title}</strong><small>{routineSchedule(item,english)}</small></div><span className={item.enabled ? "status-pill" : "status-pill disabled"}>{item.enabled ? english ? "Enabled" : "已启用" : english ? "Disabled" : "已停用"}</span><div><button className="text-button" disabled={busy} onClick={() => onEditRoutine(item)}>{english ? "Edit" : "编辑"}</button><button className="danger-icon" disabled={busy} aria-label={english ? `Delete ${item.title}` : `删除${item.title}`} onClick={() => onDeleteRoutine(item)} data-delete="icon"><Icon name="trash"/></button></div></article>)}</Disclosure><Disclosure className="settings-help" title={english ? "Other reminders" : "其他提醒"} trailing={reminders.length}>{reminders.map(item => <article className={styles.row} key={`reminder-${item.id}`}><div><strong>{item.title}</strong><small>{reminderDate(item,english)}{item.repeatWhileOverdue ? english ? " · Daily if overdue" : " · 逾期后每天提醒" : ""}</small></div><button type="button" className="toggle-switch" role="switch" disabled={busy} aria-checked={item.isActive} aria-label={english ? `${item.title} reminder` : `${item.title}提醒`} onClick={() => onToggleReminder(item)}>{item.isActive ? english ? "Enabled" : "已启用" : english ? "Disabled" : "已停用"}</button><button className="text-button" disabled={busy} onClick={() => onEditReminder(item)}>{english ? "Edit" : "编辑"}</button></article>)}</Disclosure></section>; }

function MealReminderSettings({ english, rules, onSaved }: { english:boolean; rules:MealReminderRule[]; onSaved:(rules:MealReminderRule[])=>void }) {
  const [draft,setDraft]=useState(rules);const[working,setWorking]=useState(false);const[error,setError]=useState("");
  const labels={breakfast:english?"Breakfast":"早餐",lunch:english?"Lunch":"午餐",dinner:english?"Dinner":"晚餐"};
  async function save(){setWorking(true);setError("");try{const response=await fetch("/api/preferences/meal-reminders",{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify({rules:draft.map(({mealType,remindAt,enabled})=>({mealType,remindAt,enabled}))})});const result=await response.json() as MealReminderRule[]&ApiError;if(!response.ok)throw new Error(result.error);onSaved(result);try{await reconcileNativeNotifications();}catch{/* Web Push remains the fallback. */}}catch(reason){setError(reason instanceof Error?reason.message:english?"Could not save meal reminders":"保存三餐提醒失败");}finally{setWorking(false);}}
  return <section className="meal-reminder-settings"><header><div><span className="eyebrow">{english?"MEALS":"三餐"}</span><h2>{english?"Missing meal reminders":"漏记提醒"}</h2></div><button className="button primary compact" type="button" disabled={working} onClick={()=>void save()}>{working?english?"Saving…":"保存中…":english?"Save":"保存"}</button></header><div>{draft.map(rule=><label key={rule.mealType} className={!rule.enabled?"disabled":""}><input role="switch" className="toggle-switch" type="checkbox" checked={rule.enabled} onChange={event=>setDraft(current=>current.map(item=>item.mealType===rule.mealType?{...item,enabled:event.target.checked}:item))}/><strong>{labels[rule.mealType]}</strong><DateTimeInput aria-label={`${labels[rule.mealType]} ${english?"reminder time":"提醒时间"}`} type="time" value={rule.remindAt} disabled={!rule.enabled} onChange={event=>setDraft(current=>current.map(item=>item.mealType===rule.mealType?{...item,remindAt:event.target.value}:item))}/></label>)}</div>{error&&<ErrorNotice>{error}</ErrorNotice>}</section>;
}

function History({ english, items }: { english:boolean; items: NotificationDelivery[] }) { return <section className="notification-history">{items.length ? items.map(item => <article key={item.id}><span className={`history-dot ${item.status}`}/><div><strong>{item.title}</strong><small>{item.sourceType==="meal_missing"?(english?"Food":"吃吃"):item.sourceType?.replaceAll("_", " ")??(english?"Notification":"通知")} · {dateTime(item.sentAt ?? item.createdAt,english)}</small></div><span className="status-pill">{item.status}</span></article>) : <div className="notifications-empty"><Icon name="history"/><strong>{english ? "No delivery history yet" : "暂无投递记录"}</strong></div>}</section>; }
