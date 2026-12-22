"use client";
import { DateTimeInput } from "@/components/date-time-input";
import { ErrorNotice } from "@/components/error-notice";
import { PageLoading } from "@/components/page-loading";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useLocale } from "@/components/locale-controller";
import { ToastNotice } from "@/components/action-toast";
import { SettingsDetail } from "@/components/settings-detail";
import { Disclosure } from "@/components/disclosure";
import { Clock, Refresh, Save } from "reicon-react";
import styles from "./life-day-settings.module.css";

export function LifeDaySettings({ request = fetch, embedded = false }: { request?: typeof fetch; embedded?: boolean } = {}) {
  const { english } = useLocale();
  const [time, setTime] = useState("");
  const [saved, setSaved] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(() => {
    return request("/api/preferences/life-day", { cache: "no-store" }).then(response => {
      if (!response.ok) throw new Error();
      return response.json();
    }).then(value => {
      setError("");
      setTime(value.fallbackTime); setSaved(value.fallbackTime);
    }).catch(() => setError(english ? "Could not load life-day settings. Please retry." : "读取生活日设置失败，请重试。"));
  }, [english, request]);
  useEffect(() => { void load(); }, [load]);

  async function save(event: FormEvent) {
    event.preventDefault();
    if (saving || !time) return;
    setSaving(true); setError(""); setNotice("");
    try {
      const response = await request("/api/preferences/life-day", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ fallbackTime: time }) });
      if (!response.ok) throw new Error();
      const value = await response.json();
      setTime(value.fallbackTime); setSaved(value.fallbackTime);
      setNotice(english ? "Life-day settings saved." : "生活日设置已保存。");
    } catch { setError(english ? "Could not save. Please retry." : "保存失败，请重试。"); }
    finally { setSaving(false); }
  }

  return <SettingsDetail embedded={embedded} title={english ? "Life day" : "生活日"} description={english ? "Choose when recurring tasks move to a new day." : "设置循环任务归入新一天的时间。"}>
    <section className="provider-card appearance-theme-settings" aria-labelledby="life-day-heading">
    <div className="persona-heading"><h2 id="life-day-heading">{english ? "Day boundary" : "切换规则"}</h2></div>

    <p id="life-day-summary">{english ? "Sleep and wake time take priority. The time below is used when no sleep record is available." : "优先使用主睡眠的醒来时间；没有睡眠记录时使用下方时间。"}</p>
    <form className="appearance-setting-group" onSubmit={save}>
      <label className="field"><span className={styles.iconLabel}><Clock size={16} weight="Outline" aria-hidden="true" />{english ? "Day changes at (without sleep)" : "无睡眠记录时的切换时间"}</span><DateTimeInput type="time" required step={60} value={time} disabled={!saved || saving} onChange={event => setTime(event.target.value)} aria-describedby="life-day-summary" /></label>
      {!saved && !error && <PageLoading title="设置" englishTitle="settings" compact />}
      {error && <ErrorNotice role="alert">{error}</ErrorNotice>}
      {!saved && error ? <button type="button" className="button" onClick={() => void load()}><Refresh size={16} weight="Outline" aria-hidden="true" />{english ? "Retry" : "重试"}</button> : <button className="button primary" disabled={!saved || !time || saving || time === saved}><Save size={16} weight="Outline" aria-hidden="true" />{saving ? english ? "Saving…" : "保存中…" : english ? "Save" : "保存"}</button>}
    </form>
    <Disclosure className="settings-help" title={english ? "How the day boundary works" : "生活日如何计算"}>    <p id="life-day-help">{english ? "Recurring tasks follow your main sleep and wake time. When sleep is unavailable, the day changes at the time below. Changes apply to future completions; recorded history stays unchanged." : "循环任务优先按主睡眠的醒来时间切换生活日；没有睡眠记录时，使用下方时间。修改后用于后续完成计算，已记录的历史保持不变。"}</p></Disclosure>
    {notice && <ToastNotice message={notice} onShown={() => setNotice("")} />}
    </section>
  </SettingsDetail>;
}
