"use client";
import {DatePicker} from "@/components/date-picker";
import {useBusinessRequest} from "@/components/business-request-context";
import { ErrorNotice } from "@/components/error-notice";
import { responseError } from "@/lib/response-error";
import { useRememberedState } from "@/components/use-remembered-state";
import { useDataRefresh } from "@/components/use-data-refresh";
import { PageLogAction } from "@/components/bottom-log-core";
import {ChronicleEditor,type ChronicleDraft} from "./chronicle-editor";
import {useFormPreview} from "@/components/form-preview";
import {ChronicleLink as Link,useChronicleData} from "@/components/chronicle-data-context";
import { ToastNotice } from "@/components/action-toast";
import { JournalArchive } from "@/components/journal-archive";
import journal from "@/components/journal-reading.module.css";

import { type FormEvent, useCallback, useEffect, useEffectEvent, useRef, useState } from "react";
import { currentLocalDate } from "@/components/date-time-field";
import { FormSheet } from "@/components/form-sheet";
import { Icon } from "@/components/icons";
import { PageHeading as PageHeader } from "@/components/page-heading";
import { useLocale } from "@/components/locale-controller";
import { chronicleExcerpt, chroniclePageSize } from "@/lib/chronicle";
import type { ChronicleEntry } from "@/lib/types";


function emptyDraft(): ChronicleDraft {
  return { date: currentLocalDate(), title: "", contentMd: "", source: "manual" };
}

export function ChronicleView({ initial }: { initial: ChronicleEntry[] }) {
  const businessFetch=useBusinessRequest();
  const { english } = useLocale();
  const readonly=useFormPreview(),{read,local,complete}=useChronicleData();
  const [query, rememberQuery] = useRememberedState("ChronicleView:query", "");
  const [depth, rememberDepth] = useRememberedState("ChronicleView:depth", 1);
  const [result, setResult] = useState({
    query: "", entries: initial.slice(0, chroniclePageSize),
    more: initial.length > chroniclePageSize, snapshot: local,
  });
  const request = useRef<AbortController | null>(null);
  const current = result.query === query;
  const items = current ? result.entries : [];
  function setQuery(value: string) {
    if (value === query) return;
    request.current?.abort();
    rememberDepth(1);
    rememberQuery(value);
    setError(null);
  }
  const [revision, setRevision] = useState(0);
  const [draft, setDraft] = useState<ChronicleDraft>(emptyDraft);
  const [showForm, setShowForm] = useState(false);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<{ message: string; append: boolean } | null>(null);
  const [saveError, setSaveError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async (target: number, previous: ChronicleEntry[] = []) => {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    const { signal } = controller;
    setLoading(true);
    setError(null);
    let entries = previous;
    const seen = new Set(entries.map(entry => entry.id));
    try {
      // Rebuild the visible range on return or refresh. An append only fetches the next batch.
      do {
        const params = new URLSearchParams({ q: query, limit: String(chroniclePageSize + 1) });
        const last = entries.at(-1);
        if (last) params.set("before", last.date + ":" + last.id);
        const response = await read("/api/chronicle?" + params, { cache: "no-store", signal });
        if (!response.ok) throw new Error(await responseError(response, "Could not load Chronicle."));
        const page = await response.json() as ChronicleEntry[];
        if (signal.aborted) return;
        const batch = page.slice(0, chroniclePageSize).filter(entry => !seen.has(entry.id));
        for (const entry of batch) seen.add(entry.id);
        entries = entries.concat(batch);
        const more = batch.length > 0 && page.length > chroniclePageSize;
        if (previous.length || !more || entries.length >= target * chroniclePageSize) {
          setResult({ query, entries, more, snapshot: response.headers.get("X-Chronicle-Snapshot") === "1" });
          rememberDepth(Math.max(1, Math.ceil(entries.length / chroniclePageSize)));
          break;
        }
      } while (!signal.aborted);
    } catch (reason) {
      if (!signal.aborted) setError({
        message: reason instanceof Error ? reason.message : "Could not load Chronicle.",
        append: previous.length > 0,
      });
    } finally {
      if (!signal.aborted) setLoading(false);
    }
  }, [query, read, rememberDepth]);
  const refresh = () => setRevision(current => current + 1);
  useDataRefresh("/chronicle", refresh);
  const reload = useEffectEvent(() => { void load(depth); });
  useEffect(() => {
    const timer = window.setTimeout(() => reload(), 180);
    return () => { window.clearTimeout(timer); request.current?.abort(); };
  }, [load, revision]);

  const waiting = loading || (!current && !error);

  function openCreate() {
    setDraft(emptyDraft()); setError(null); setSaveError(""); setNotice(""); setShowForm(true);
  }

  async function submit(event: FormEvent) {
    event.preventDefault(); if (readonly || saving) return; setSaving(true); setSaveError("");
    const fallback = english ? "Could not create Chronicle entry." : "无法保存纪事。";
    try {
      const response = await businessFetch("/api/chronicle", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(draft),
      });
      if (!response.ok) { setSaveError(await responseError(response, fallback)); return; }
      refresh();
      setShowForm(false); setDraft(emptyDraft()); setNotice(english ? "Chronicle entry saved." : "纪事已保存");
    } catch {
      setSaveError(fallback);
    } finally {
      setSaving(false);
    }
  }

  return <div className={`page chronicle-page ${journal.index}`}>
    <PageHeader eyebrow={english ? "ARCHIVE" : "归档"} title="Chronicle" action={<PageLogAction label={english?"Add entry":"新增记录"} className="button primary" onClick={openCreate}><Icon name="plus" />{english ? "Add entry" : "新增记录"}</PageLogAction>} />

    {notice && <ToastNotice message={notice} onShown={() => setNotice("")} />}
    {showForm && <FormSheet title={english ? "Add to Chronicle" : "新增纪事"} onClose={() => { setShowForm(false); setSaveError(""); }} formId="chronicle-create-form" submitLabel={english ? "Save entry" : "保存纪事"} busy={saving} submitDisabled={readonly}><form id="chronicle-create-form" className="editor-card field-focus-surface" onSubmit={submit}>
      <ChronicleEditor draft={draft} onChange={setDraft} error={saveError} />
    </form></FormSheet>}

    <div className={journal.toolbar} aria-busy={loading}>
      <div className={`search-box ${journal.search} ${journal.archiveSearch}`}>
        <Icon name="search" />
        <input value={query} onChange={event => setQuery(event.target.value)}
          placeholder={english ? "Search text or date…" : "搜索标题、正文或日期…"}
          aria-label={english ? "Search Chronicle titles, content, or date" : "搜索 Chronicle 标题、正文或日期"} />
        {query && <button type="button" onClick={() => setQuery("")} aria-label={english ? "Clear search" : "清除搜索"}><Icon name="close" /></button>}
        <div className={journal.monthPicker}>
          <Icon name="calendar" />
          <DatePicker label={english ? "Jump to month" : "按月查找"} value={/^\d{4}-\d{2}$/.test(query) ? query+"-01" : ""} onValueChange={value=>setQuery(value.slice(0,7))}/>
        </div>
      </div>
    </div>
    {!showForm && error && !items.length && <ErrorNotice role="alert">{error.message}</ErrorNotice>}
    {items.length ? <JournalArchive entries={items} english={english} busy={loading} renderEntry={entry =>
      <Link className={`chronicle-row ${journal.entry}`} href={`/chronicle/${entry.id}`}>
        <span className="chronicle-row-heading"><strong className={journal.title}>{entry.title}</strong></span>
        <span className={journal.excerpt}>{chronicleExcerpt(entry.contentMd)}</span>
        {entry.source === "chatgpt" && <span className={journal.tags}><span className={journal.tag}>ChatGPT</span></span>}
      </Link>
    } /> : waiting ? <p role="status">{english?"Loading entries…":"正在加载纪事…"}</p> : error ? <button className="button secondary" onClick={refresh}>{english?"Try again":"重试"}</button> : <div className="empty-state chronicle-empty"><span className="empty-icon"><Icon name="chronicle" /></span><h2>{query.trim() ? (english?"No matching entries":"没有匹配的纪事") : (english?"Chronicle is empty":"暂无纪事")}</h2><p>{query.trim() ? (english?"Try another date or search term.":"试试其他日期或关键词。") : (english?"Add a dated Markdown entry to begin.":"新增一篇带日期的 Markdown 纪事。")}</p>{!query.trim() && <button className="button secondary" onClick={openCreate}><Icon name="plus" />{english?"New entry":"新增纪事"}</button>}</div>}
    {!showForm && error && items.length > 0 && <ErrorNotice role="alert">{error.message}</ErrorNotice>}
    {items.length > 0 && (error || result.more) && <div className={journal.loadMore}>
      <button type="button" className="text-button" disabled={loading}
        onClick={() => error && !error.append ? refresh() : void load(depth + 1, items)}>
        {loading ? (english ? "Loading…" : "正在加载…") : error ? (english ? "Retry" : "重试") : (english ? "Load older entries" : "加载更早的纪事")}
      </button>
    </div>}
    {local && current && result.snapshot && !complete && !result.more && !waiting && !error &&
      <p className="chronicle-scope">{english ? "Only the latest 100 entries are available offline." : "离线仅可查看最近 100 篇纪事。"}</p>}
  </div>;
}
