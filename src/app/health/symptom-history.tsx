"use client";

import { useEffect, useState } from "react";
import { FormSheet } from "@/components/form-sheet";
import { DatePicker } from "@/components/date-picker";
import { ErrorNotice } from "@/components/error-notice";
import { HealthLink, useHealthData } from "@/components/health-data-context";
import { useLocale } from "@/components/locale-controller";
import { useFormPreview } from "@/components/form-preview";
import { apiErrorMessage } from "@/lib/response-error";
import { dateInEvaOrbit, dateRange, EVAORBIT_TIME_ZONE } from "@/lib/time";
import { followUpText, severityText, linkKey, relatedItems, type RelatedItem } from "@/lib/symptom-episode";
import type { HealthRecord, SymptomLink } from "@/lib/types";
import { SymptomUpdate } from "./health-record-editor";
import { healthRecordTypeLabels, healthRecordTypeLabelsZh } from "./health-record-utils";
import styles from "./health-records.module.css";

export function SymptomHistory({ record, onSaved }: { record: HealthRecord; onSaved: (record: HealthRecord) => void }) {
  const { read } = useHealthData();
  const { english } = useLocale();
  const preview = useFormPreview();
  const [picker, setPicker] = useState(false);
  const [date, setDate] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  const [loaded, setLoaded] = useState<{ key: string; items: RelatedItem[]; failed?: boolean }>();
  const path = `/api/health/records/${record.id}`;
  const links = record.episode?.links;
  const key = JSON.stringify([path, record.updatedAt, picker, date, retry]);
  const needsRead = picker || Boolean(links?.length);
  useEffect(() => {
    if (!needsRead) return;
    let alive = true;
    async function get(url: string) {
      const response = await read(url, { cache: "no-store" });
      const rows = await response.json();
      if (!response.ok || !Array.isArray(rows)) throw new Error();
      return rows;
    }
    async function load() {
      if (!picker) return get(path + "?related=1");
      const range = date ? "&" + new URLSearchParams(dateRange(date)) : "";
      const [records, doses] = await Promise.all([
        get("/api/health/records?limit=100" + range),
        get("/api/health/medication-doses?limit=100" + range),
      ]);
      return relatedItems(records, doses).sort((a,b) => Date.parse(b.occurredAt) - Date.parse(a.occurredAt));
    }
    void load().then(items => { if (alive) setLoaded({ key, items }); })
      .catch(() => { if (alive) setLoaded({ key, items: [], failed: true }); });
    return () => { alive = false; };
  }, [read, key, path, picker, date, needsRead]);

  async function toggle(link: SymptomLink, remove: boolean) {
    if (busy || preview) return;
    setBusy(true);
    setError("");
    try {
      const response = await read(path, { method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ expectedVersion: record.updatedAt, episodeAction: {
          action: remove ? "unlink" : "link", kind: link.kind, id: link.id,
        } }),
      });
      const next = await response.json();
      if (!response.ok) throw new Error(apiErrorMessage(next, english ? "Could not save." : "保存失败。"));
      onSaved(next);
      setPicker(false);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally { setBusy(false); }
  }

  const list = loaded?.key === key ? loaded.items : [];
  const selected = new Set(links?.map(linkKey));
  const candidates = list.filter(item => !selected.has(linkKey(item)));
  const status = !needsRead ? null : loaded?.key !== key ? <p role="status">{english ? "Loading…" : "加载中…"}</p>
    : loaded.failed ? <button className="text-button" onClick={() => setRetry(n => n + 1)}>{english ? "Load failed. Retry" : "加载失败，重试"}</button> : null;
  function stamp(at: string, timed: boolean) {
    return new Intl.DateTimeFormat(english ? "en" : "zh-CN", {
      year: "numeric", month: "short", day: "numeric", timeZone: EVAORBIT_TIME_ZONE,
      ...(timed ? { hour: "2-digit", minute: "2-digit", hourCycle: "h23" } : {}),
    }).format(new Date(at));
  }
  function label(item: RelatedItem) {
    return item.type === "dose" ? (english ? "Dose" : "服药") : (english ? healthRecordTypeLabels : healthRecordTypeLabelsZh)[item.type];
  }
  const updates = record.episode?.updates ?? [];
  const otherDetails = Object.entries(record.details).filter(([key, value]) => key !== "severity" && value !== null && value !== "");
  const rows = [
    { key: "onset", at: record.occurredAt, timed: record.occurredHasExplicitTime, label: english ? "Onset" : "首次出现",
      text: [severityText(record.details.severity, english), record.summary, ...otherDetails.map(([key,value]) => key + " · " + value)].filter(Boolean).join("\n") || record.title, action: null },
    ...(record.startedAt ? [{ key: "start", at: record.startedAt, timed: record.startedHasExplicitTime,
      label: english ? "Started" : "开始", text: record.title, action: null }] : []),
    ...(record.endedAt && !updates.some(update => update.change === "recovered" && Date.parse(update.occurredAt) === Date.parse(record.endedAt!))
      ? [{ key: "end", at: record.endedAt, timed: record.endedHasExplicitTime,
        label: english ? "Ended" : "结束", text: record.title, action: null }] : []),
    ...updates.map(entry => ({ key: "update:" + entry.id, at: entry.occurredAt, timed: entry.hasExplicitTime,
      label: english ? "Follow-up" : "跟进", text: followUpText(entry, english),
      action: <SymptomUpdate record={record} entry={entry} onSaved={onSaved} /> })),
    ...(picker ? [] : list).map(item => ({ key: linkKey(item), at: item.occurredAt, timed: item.hasExplicitTime,
      label: label(item), text: <>{item.kind === "record" ? <HealthLink href={`/health/records/${item.id}`}>{item.title} ›</HealthLink> : item.title}
        {item.detail && <span> · {item.detail}</span>}</>,
      action: <button className="text-button" disabled={preview || busy} onClick={() => toggle(item,true)}>{english ? "Unlink" : "取消关联"}</button> })),
  ];
  const untimedDays = new Set(rows.filter(row => !row.timed).map(row => dateInEvaOrbit(new Date(row.at))));
  rows.reverse().sort((a,b) => {
    const day = dateInEvaOrbit(new Date(a.at));
    return dateInEvaOrbit(new Date(b.at)).localeCompare(day) || (untimedDays.has(day) ? 0 : Date.parse(b.at) - Date.parse(a.at));
  });
  return <section className={styles.history}>
    <div className={styles.historyHeading}>
      <h2>{english ? "Symptom history" : "症状历程"}</h2>
      <SymptomUpdate record={record} onSaved={onSaved} />
      <button className="text-button" disabled={preview || busy} onClick={() => { setError(""); setDate(""); setPicker(true); }}>
        {english ? "Link record" : "关联记录"}
      </button>
    </div>
    {!picker && <>{status}{error && <ErrorNotice>{error}</ErrorNotice>}</>}
    <ol>{rows.map(row => <li key={row.key}>
      <div><small>{stamp(row.at, row.timed)} · {row.label}</small><p className="user-content">{row.text}</p></div>
      {row.action}
    </li>)}</ol>
    {!picker && !status && links?.filter(link => !list.some(item => linkKey(link) === linkKey(item))).map(link =>
      <div key={linkKey(link)} className={styles.historyHeading}>
        <small>{english ? "Record unavailable" : "原记录已删除或未下载"}</small>
        <button disabled={preview || busy} className="text-button" onClick={() => toggle(link,true)}>{english ? "Unlink" : "取消关联"}</button>
      </div>)}
    {picker && <FormSheet title={english ? "Link record" : "关联记录"} busy={busy} onClose={() => { setPicker(false); setError(""); }}>
      <div className={styles.editor}>
        <div className={styles.historyHeading}>
          <button type="button" className="text-button" aria-pressed={!date} onClick={() => setDate("")}>{english ? "Recent" : "最近"}</button>
          <DatePicker label={english ? "Filter date" : "按日期筛选"} value={date} onValueChange={setDate} shortcuts />
        </div>
        {error && <ErrorNotice>{error}</ErrorNotice>}
        {status ?? (candidates.length ? candidates.map(item => <button type="button" className={styles.candidate}
          key={linkKey(item)} disabled={busy || preview} onClick={() => toggle(item,false)}>
          <small>{stamp(item.occurredAt, item.hasExplicitTime)} · {label(item)}</small>
          <strong className="user-content">{item.title}</strong>
          {item.detail && <span className="user-content">{item.detail}</span>}
        </button>) : <p>{english ? "No unlinked doses, visits, tests or treatments here." : "暂无可关联的服药、就诊、检查或治疗记录"}</p>)}
      </div>
    </FormSheet>}
  </section>;
}
