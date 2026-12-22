"use client";
import { useBottomLogAction } from "@/components/bottom-log-core";

import { useEffect, useState, type FormEvent } from "react";
import { Plus, ArrowRight2 } from "reicon-react";
import { SettingsDetail } from "@/components/settings-detail";
import { Disclosure } from "@/components/disclosure";
import { FormSheet } from "@/components/form-sheet";
import { ChoiceSelect } from "@/components/choice-select";
import { ErrorNotice } from "@/components/error-notice";
import { CalendarRuleSheetContent } from "@/components/calendar-rule-sheet";
import { parseCalendarInterpretation, type CalendarInterpretation, type CalendarRule } from "@/lib/calendar-interpretation";
import { useLocale } from "@/components/locale-controller";
import { showActionToast } from "@/components/action-toast";
import { useServerDataState } from "@/components/use-data-refresh";
import { invalidateHomeCache } from "@/lib/home-cache";
import { invalidateClientData } from "@/lib/client-data-cache";
import { parseTimelineAssociation, type TimelineAssociationRule, type TimelineAssociationSettings } from "@/lib/timeline-association";
import { responseError } from "@/lib/response-error";
import type { Tracker } from "@/lib/types";

export function TimelineAssociationView({ settings: initialSettings, trackers, request = fetch, embedded = false, onSaved }: { settings: TimelineAssociationSettings; trackers: Tracker[]; request?: typeof fetch; embedded?: boolean; onSaved?: () => void }) {
  const { english } = useLocale();
  const [settings, setSettings] = useServerDataState(initialSettings);
  const [editor, setEditor] = useState<{ rule?: TimelineAssociationRule } | null>(null);
  const [busy, setBusy] = useState(false), [error, setError] = useState(""), [conflict, setConflict] = useState(false);
  async function save(rules: TimelineAssociationRule[]) {
    setBusy(true); setError(""); setConflict(false);
    try {
      const next = parseTimelineAssociation({ ...settings, rules });
      const response = await request("/api/timeline-association", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(next) });
      if (!response.ok) { setConflict(response.status === 409); throw new Error(await responseError(response, english ? "Could not save rules. Try again." : "保存失败，请重试。")); }
      setSettings(parseTimelineAssociation(await response.json()));
      invalidateHomeCache(); invalidateClientData(["timeline-association"]); onSaved?.();
      showActionToast(english ? "Timeline rules saved" : "Timeline 关联规则已保存");
      setEditor(null);
    } catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)); }
    finally { setBusy(false); }
  }
  async function reload() {
    setBusy(true);
    try {
      const response = await request("/api/timeline-association", { cache: "no-store" });
      if (!response.ok) throw new Error(await responseError(response, english ? "Could not reload rules." : "无法刷新规则。"));
      const value = await response.json(); setSettings(parseTimelineAssociation(value.settings)); setConflict(false); setError("");
      // Keep a stale editor's draft, but prevent it from silently recreating a deleted rule.
      if (editor?.rule && !value.settings.rules.some((rule: TimelineAssociationRule) => rule.id === editor.rule!.id)) setError(english ? "This rule was deleted. Close the editor and add a new rule if needed." : "这条规则已删除，请关闭编辑器，按需新增规则。");
    } catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)); }
    finally { setBusy(false); }
  }
  useBottomLogAction({label:english ? "Add association rule" : "添加关联规则",disabled:busy,onClick:()=>{setError("");setEditor({});}});
  const feedback = <>{error && <ErrorNotice>{error}</ErrorNotice>}{conflict && <button type="button" className="button secondary" disabled={busy} onClick={() => void reload()}>{english ? "Reload rules, keep draft" : "刷新规则，保留草稿"}</button>}</>;
  return <SettingsDetail embedded={embedded} className="calendar-interpretation-page" title={english ? "Timeline association rules" : "Timeline 关联规则"} description={english ? "Show related Calendar, Food, Training and Tracker records together. Original records and statistics stay unchanged." : "将相关的日历、餐食、运动与 Tracker 记录合并展示，保留原始记录与统计。"}>
    <MealAssociationSection request={request} onSaved={onSaved} />
    {!editor && feedback}
    <section className="calendar-rule-directory">
      <header><h2>{english ? "Association rules" : "关联规则"}</h2><button type="button" className="button secondary" disabled={busy} onClick={() => { setError(""); setEditor({}); }}><Plus size={16} weight="Outline" aria-hidden="true" />{english ? "Add rule" : "添加规则"}</button></header>

      <div className="calendar-rule-list">{settings.rules.map(rule => <button type="button" key={rule.id} className="calendar-rule-row" disabled={busy} onClick={() => { setError(""); setEditor({ rule }); }} aria-haspopup="dialog"><span><strong className="user-content">{rule.name}</strong><span>{rule.calendarTitle} → {rule.type === "calendar_training" ? (english ? "Training" : "运动") : trackers.find(tracker => tracker.id === rule.trackerId)?.name ?? (english ? "Tracker unavailable" : "Tracker 已不存在")} · {rule.enabled ? english ? "Enabled" : "已启用" : english ? "Disabled" : "已停用"}</span></span><ArrowRight2 size={17} weight="Outline" aria-hidden="true" /></button>)}</div>
      {!settings.rules.length && <p>{english ? "No activity rules yet." : "还没有活动关联规则。"}</p>}
      <Disclosure className="settings-help" title={english ? "How these rules work" : "规则如何生效"}>      <p className="calendar-rule-hint">{english ? "Only unique one-to-one matches merge. Conflicts, all-day events and uncertain times stay separate. Meal windows keep their existing Food association." : "仅合并唯一的一对一匹配。存在冲突、全天或时间不明确时保持分开；餐次日历沿用现有饮食关联。"}</p></Disclosure>
    </section>
    {editor && <RuleEditor key={editor.rule?.id ?? "new"} rule={editor.rule} trackers={trackers} busy={busy} onClose={() => { if (!busy) { setEditor(null); setError(""); setConflict(false); } }} feedback={feedback} onSave={rule => {
      if (editor.rule && !settings.rules.some(item => item.id === editor.rule!.id)) { setError(english ? "This rule no longer exists. Close the editor." : "这条规则已不存在，请关闭编辑器。"); return; }
      void save(rule ? editor.rule ? settings.rules.map(item => item.id === rule.id ? rule : item) : [...settings.rules, rule] : settings.rules.filter(item => item.id !== editor.rule?.id));
    }} />}
  </SettingsDetail>;
}

const mealLabels: Record<NonNullable<CalendarRule["mealType"]>, [string, string]> = {
  auto: ["自动匹配餐次", "Match automatically"], breakfast: ["早餐", "Breakfast"], lunch: ["午餐", "Lunch"],
  dinner: ["晚餐", "Dinner"], snack: ["加餐", "Snack"], late_night: ["夜宵", "Late night"],
};

function MealAssociationSection({ request, onSaved }: { request: typeof fetch; onSaved?: () => void }) {
  const { english } = useLocale();
  const [settings, setSettings] = useState<CalendarInterpretation | null>(null);
  const [editor, setEditor] = useState<{ rule?: CalendarRule } | null>(null);
  const [error, setError] = useState(""), [retry, setRetry] = useState(0);
  useEffect(() => {
    let active = true;
    request("/api/calendar-interpretation", { cache: "no-store" }).then(async response => {
      if (!response.ok) throw new Error(await responseError(response, english ? "Could not load meal rules." : "无法读取餐次规则。"));
      const { settings: value } = await response.json();
      if (active) { setSettings(parseCalendarInterpretation(value)); setError(""); }
    }).catch(reason => { if (active) setError(reason instanceof Error ? reason.message : String(reason)); });
    return () => { active = false; };
  }, [request, retry, english]);
  const rules = settings?.rules.filter(rule => rule.mealType) ?? [];
  return <section className="calendar-rule-directory">
    <header><h2>{english ? "Meals ↔ Calendar" : "餐次 ↔ 日历"}</h2><button type="button" className="button secondary" disabled={!settings || Boolean(error)} onClick={() => setEditor({})}><Plus size={16} weight="Outline" aria-hidden="true" />{english ? "Add prefix" : "添加前缀"}</button></header>
    {error ? <><ErrorNotice>{error}</ErrorNotice><button type="button" className="button secondary" onClick={() => { setError(""); setRetry(value => value + 1); }}>{english ? "Retry" : "重试"}</button></> : !settings ? <p role="status">{english ? "Loading meal rules…" : "正在读取餐次规则…"}</p> : <>
      {rules.length > 0 ? <div className="calendar-rule-list">{rules.map(rule => <button type="button" className="calendar-rule-row" key={rule.id} aria-haspopup="dialog" onClick={() => setEditor({ rule })}><span><strong className="user-content">{rule.prefix}</strong><span>{mealLabels[rule.mealType!][english ? 1 : 0]}{!rule.enabled && (english ? " · Disabled" : " · 已停用")}</span></span><ArrowRight2 size={17} weight="Outline" aria-hidden="true" /></button>)}</div> : <p>{english ? "No custom meal prefixes yet." : "还没有自定义餐次前缀。"}</p>}
      <p className="calendar-rule-hint">{english ? "Built-in meal names still work. Add a new prefix alongside your old one to keep matching earlier events." : "内置餐次名称仍可识别。换前缀时，可以另加一条，旧日历事项就还能匹配。"}</p>
    </>}
    {settings && editor && <CalendarRuleSheetContent settings={settings} rule={editor.rule} records={[]} request={request} mealOnly onClose={() => setEditor(null)} onSaved={next => {
      setSettings(next); invalidateHomeCache(); invalidateClientData(["calendar-interpretation"]); onSaved?.();
      showActionToast(english ? "Meal rule saved" : "餐次关联已保存");
    }} />}
  </section>;
}

function RuleEditor({ rule, trackers, busy, feedback, onClose, onSave }: { rule?: TimelineAssociationRule; trackers: Tracker[]; busy: boolean; feedback: React.ReactNode; onClose: () => void; onSave: (rule: TimelineAssociationRule | null) => void }) {
  const { english } = useLocale();
  const [draft, setDraft] = useState<TimelineAssociationRule>(() => rule ?? { id: crypto.randomUUID(), type: "calendar_tracker", name: "", enabled: true, calendarTitle: "", titleMatch: "exact", trackerId: trackers.find(tracker => !tracker.archivedAt)?.id ?? 0, timeMatch: "near_end", toleranceMinutes: 5 });
  const [deleting, setDeleting] = useState(false);
  const defaultTrackerId = trackers.find(tracker => !tracker.archivedAt)?.id ?? 0;
  const patch = (value: Partial<Omit<TimelineAssociationRule, "type">>) => setDraft(current => ({ ...current, ...value }));
  const setType = (type: string) => setDraft(current => {
    if (type === current.type) return current;
    if (type === "calendar_training") {
      return { ...current, type, timeMatch: "within", toleranceMinutes: 5 };
    }
    return { ...current, type: "calendar_tracker", trackerId: defaultTrackerId, timeMatch: "near_end" };
  });
  function submit(event: FormEvent) { event.preventDefault(); onSave(draft); }
  return <FormSheet title={rule ? english ? "Edit association rule" : "编辑关联规则" : english ? "Add association rule" : "新增关联规则"} onClose={onClose} formId="timeline-association-form" submitLabel={english ? "Save rule" : "保存规则"} busy={busy} submitDisabled={(draft.type === "calendar_tracker" && !draft.trackerId) || deleting}>
    <form id="timeline-association-form" className="calendar-rule-form" onSubmit={submit}>
      {feedback}
      <fieldset disabled={busy} className="home-journal-readonly-fields">
        <label className="field"><span>{english ? "Rule name" : "规则名称"}</span><input required autoFocus maxLength={80} value={draft.name} onChange={event => patch({ name: event.target.value })} placeholder={draft.type === "calendar_training" ? (english ? "Workout" : "运动") : (english ? "Shower" : "洗澡")} /></label>
        <label className="field"><span>{english ? "Association type" : "关联类型"}</span><ChoiceSelect value={draft.type} onChange={event => setType(event.target.value)}><option value="calendar_tracker">{english ? "Calendar ↔ Tracker" : "日历 ↔ Tracker"}</option><option value="calendar_training">{english ? "Calendar ↔ Training" : "日历 ↔ 运动"}</option></ChoiceSelect></label>
        <label className="field"><span>{english ? "Calendar title" : "日历标题"}</span><input required maxLength={120} value={draft.calendarTitle} onChange={event => patch({ calendarTitle: event.target.value })} placeholder={draft.type === "calendar_training" ? (english ? "Workout" : "锻炼") : (english ? "Shower" : "洗香香")} /></label>
        <label className="field"><span>{english ? "Title match" : "标题条件"}</span><ChoiceSelect value={draft.titleMatch} onChange={event => patch({ titleMatch: event.target.value as TimelineAssociationRule["titleMatch"] })}><option value="exact">{english ? "Exactly matches" : "完全匹配"}</option><option value="prefix">{english ? "Starts with" : "前缀匹配"}</option></ChoiceSelect></label>
        {draft.type === "calendar_tracker" && <label className="field"><span>Tracker</span><ChoiceSelect required value={draft.trackerId || ""} onChange={event => { const trackerId = Number(event.target.value); setDraft(current => current.type === "calendar_tracker" ? { ...current, trackerId } : current); }}><option value="" disabled>{english ? "Choose a Tracker" : "选择 Tracker"}</option>{!trackers.some(tracker => tracker.id === draft.trackerId) && draft.trackerId > 0 && <option value={draft.trackerId}>{english ? "Tracker unavailable" : "Tracker 已不存在"}</option>}{trackers.map(tracker => <option key={tracker.id} value={tracker.id}>{tracker.name}{tracker.archivedAt ? english ? " (archived)" : "（已归档）" : ""}</option>)}</ChoiceSelect></label>}
        <Disclosure className="settings-help" title={english ? "Time matching" : "时间匹配条件"} description={(english ? "Tolerance (minutes): " : "前后容差（分钟）：") + draft.toleranceMinutes}>
        <label className="field"><span>{english ? "Time condition" : "时间条件"}</span><ChoiceSelect value={draft.timeMatch} onChange={event => patch({ timeMatch: event.target.value as TimelineAssociationRule["timeMatch"] })}><option value="near_end">{english ? "Near Calendar end" : "接近日历结束时间"}</option><option value="within">{english ? "Inside Calendar interval" : "位于日历时段内"}</option><option value="range">{english ? "Matching start and end" : "起止时段一致"}</option></ChoiceSelect></label>
        <label className="field"><span>{english ? "Tolerance on each side (minutes)" : "前后容差（分钟）"}</span><input type="number" min={0} max={60} step={1} required value={Number.isFinite(draft.toleranceMinutes) ? draft.toleranceMinutes : ""} onChange={event => patch({ toleranceMinutes: event.target.value === "" ? NaN : Number(event.target.value) })} /></label>
        <p className="calendar-rule-hint">{draft.type === "calendar_training" ? (english ? "Training needs a known start and duration. Date-only entries stay separate." : "运动需有明确起始时间和时长，仅日期的记录保持分开。") : english ? "Uses the Tracker end time, or its recorded time for a point. Activities longer than 6 hours stay separate. Matching intervals also need at least 80% overlap." : "接近结束时使用 Tracker 结束时间；时间点记录使用记录时间。超过 6 小时的活动保持分开；时段一致还需至少 80% 重叠。"}</p>
        </Disclosure>
        <label className="calendar-rule-toggle"><input role="switch" className="toggle-switch" type="checkbox" checked={draft.enabled} onChange={event => patch({ enabled: event.target.checked })} /><span>{english ? "Enable this rule" : "启用这条规则"}</span></label>
        <p className="calendar-rule-hint">{english ? "Saving applies to historical Timeline views too. Records and business statistics are preserved." : "保存后也会应用于历史 Timeline，原始记录和业务统计保持不变。"}</p>
        {rule && (deleting ? <div role="group" aria-label={english ? "Confirm deletion" : "确认删除"}><p>{english ? "Delete this rule? Its automatic associations will stop. Original records are kept." : "删除这条规则？其自动关联将停止，原始记录保留。"}</p><button type="button" className="button secondary" onClick={() => setDeleting(false)}>{english ? "Cancel" : "取消"}</button><button type="button" className="button secondary" onClick={() => onSave(null)} data-delete="confirm">{english ? "Delete rule" : "确认删除规则"}</button></div> : <button type="button" className="button secondary" onClick={() => setDeleting(true)} data-delete="action">{english ? "Delete rule" : "删除规则"}</button>)}
      </fieldset>
    </form>
  </FormSheet>;
}
