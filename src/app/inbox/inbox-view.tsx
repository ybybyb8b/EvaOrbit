"use client";
import {useBusinessRequest} from "@/components/business-request-context";
import { PageLoading } from "@/components/page-loading";
import { useRememberedState } from "@/components/use-remembered-state";
import { useDataRefresh } from "@/components/use-data-refresh";
import { useUndoToast, showActionToast } from "@/components/action-toast";

import { useCallback, useEffect, useRef, useState } from "react";
import { PageHeading as PageHeader } from "@/components/page-heading";
import {ErrorNotice} from "@/components/error-notice";
import { useConfirmDeletion } from "@/components/use-confirm-deletion";
import {useFormPreview} from "@/components/form-preview";
import {useInboxData} from "@/components/inbox-data-context";
import { BottomLogScope } from "@/components/bottom-log-core";
import { Icon } from "@/components/icons";
import { useLocale } from "@/components/locale-controller";
import type { InboxItem, InboxStatus } from "@/lib/types";
import styles from "./inbox-view.module.css";
import { InboxCaptureForm } from "./inbox-capture-form";

export function InboxView() {
  const confirmDeletion = useConfirmDeletion();
  const businessFetch=useBusinessRequest();
  const { english } = useLocale();
  const undo = useUndoToast(english);
  const {read,local}=useInboxData(),readonly=useFormPreview();
  const [error,setError]=useState("");
  const filters = [["inbox", english ? "Unsorted" : "没整理"], ["processed", english ? "Processed" : "处理过"], ["archived", english ? "Archived" : "归档"], ["all", english ? "All" : "全部"]] as const;
  const statusLabels: Record<InboxStatus, string> = { inbox: english ? "Unsorted" : "没整理", processed: english ? "Processed" : "处理过", archived: english ? "Archived" : "已归档" };
  const [result, setResult] = useState<{status:string; items:InboxItem[]}>();
  const [readError, setReadError] = useState("");
  const pending = useRef(new Set<number>());
  const [busy, setBusy] = useState(new Set<number>());
  const [revision, setRevision] = useState(0);
  const requestVersion = useRef(0);
  const [status, setStatus] = useRememberedState<InboxStatus | "all">("InboxView:status", "inbox");
  const [loading, setLoading] = useState(true);

  const items = result?.status === status ? result.items : [];
  function refresh() {
    requestVersion.current++;
    setRevision(value => value + 1);
  }
  async function captured() {
    setStatus("inbox");
    setError("");
    refresh();
    showActionToast(english ? "Added to Inbox" : "已放入收件箱");
  }
  const load = useCallback(async(signal?:AbortSignal)=>{
    const version = ++requestVersion.current;
    const current = () => !signal?.aborted && version === requestVersion.current;
    setLoading(true);setReadError("");
    try{const response=await read(`/api/inbox?status=${status}`,{cache:"no-store",signal});if(!response.ok)throw new Error();const next=await response.json() as InboxItem[];if(current())setResult({status,items:next});}
    catch { if(current()) setReadError(english ? "Could not refresh Inbox." : "无法刷新收件箱。"); }
    finally{if(current())setLoading(false);}
  },[status,read,english]);
  useDataRefresh("/inbox", () => load());


  useEffect(()=>{const controller=new AbortController();const timer=setTimeout(()=>void load(controller.signal),0);return()=>{clearTimeout(timer);controller.abort();};},[load,revision]);

  async function change(id:number, body?:{status:InboxStatus}, reversing = false) {
    if (readonly || pending.current.has(id)) return;
    if (!body && !confirmDeletion(english ? "this Inbox item" : "这条临时记录")) return;
    const previousStatus = items.find(item=>item.id===id)?.status;
    undo.cancel();
    pending.current.add(id);
    setBusy(new Set(pending.current));
    setError("");
    try {
      const response = await businessFetch(`/api/inbox/${id}`, body ? {
        method:"PATCH", headers:{"Content-Type":"application/json"}, body:JSON.stringify(body)
      } : {method:"DELETE"});
      if (!response.ok) throw new Error();
      setResult(previous => previous && ({
        ...previous,
        items:previous.items.flatMap(item => item.id !== id ? [item] :
          body && (previous.status === "all" || previous.status === body.status) ? [{...item,...body}] : [])
      }));
      refresh();
      if (reversing) showActionToast(english ? "Change undone" : "已撤销");
      else if (body && previousStatus) {
        const message = body.status === "archived" ? english ? "Archived" : "已归档"
          : body.status === "processed" ? english ? "Marked processed" : "已处理"
          : english ? "Moved to unsorted" : "已放回未整理";
        undo.offer(message, () => void change(id, {status:previousStatus}, true));
      }
      else if (!body) showActionToast(english ? "Inbox item deleted" : "已删除临时记录","deleted");
    } catch {
      setError(english ? "Could not update this item. Try again." : "操作失败，请重试。");
    } finally {
      pending.current.delete(id);
      setBusy(new Set(pending.current));
    }
  }

  return <div className={`page inbox-page ${styles.page}`}>
    <PageHeader eyebrow={english ? "SPACE" : "空间"} title="Inbox" />
    <BottomLogScope label={english ? "Capture Inbox" : "记下散落"} picker="inbox" onSaved={captured} />
    {error&&<ErrorNotice>{error}</ErrorNotice>}
    <InboxCaptureForm onSaved={captured} />
    <div className="toolbar inbox-toolbar">
      <div className="segmented" aria-label={english ? "Inbox status filter" : "Inbox 状态筛选"}>{filters.map(([value, label]) => <button className={status === value ? "active" : ""} type="button" aria-pressed={status === value} onClick={() => setStatus(value)} key={value}>{label}</button>)}</div>
      <span className="result-count">{english ? `${items.length} ${items.length === 1 ? "entry" : "entries"}` : `${items.length} 条`}</span>
    </div>
    {local&&<p className="chronicle-scope">{english?"Downloaded Inbox only · up to 500 items":"仅显示已下载 Inbox · 最多500条"}</p>}
    {readError&&<><ErrorNotice>{readError}</ErrorNotice><button className="text-button" onClick={()=>void load()}>{english?"Try again":"重试"}</button></>}
    {(loading || (!readError && result?.status !== status)) && !items.length ? <PageLoading title="Inbox" englishTitle="Inbox" inline /> : items.length ? <div className="inbox-list" aria-busy={loading}>{items.map((item) => <article className="inbox-row" aria-busy={busy.has(item.id)} key={item.id}>
      <p className="user-content">{item.content}</p>
      <div className="inbox-row-footer">
        <div className="inbox-meta"><time dateTime={item.createdAt}>{new Date(item.createdAt).toLocaleString(english ? "en-US" : "zh-CN")}</time><span>{statusLabels[item.status]}</span>{item.convertedType && <span>{english ? "Converted from legacy" : "旧版已转为"} {item.convertedType}</span>}</div>
        <div className="row-actions">
          {item.status === "inbox" && <><button type="button" disabled={readonly || busy.has(item.id)} onClick={() => change(item.id, { status: "processed" })}>{english ? "Mark processed" : "处理好了"}</button><button type="button" disabled={readonly || busy.has(item.id)} onClick={() => change(item.id, { status: "archived" })}>{english ? "Archive" : "归档"}</button></>}
          {item.status !== "inbox" && <button type="button" disabled={readonly || busy.has(item.id)} onClick={() => change(item.id, { status: "inbox" })}>{english ? "Move to unsorted" : "放回未整理"}</button>}
          <button className="danger inbox-delete" type="button" disabled={readonly || busy.has(item.id)} aria-label={english ? "Delete Inbox item" : "删除这条 Inbox"} title={english ? "Delete" : "删除"} onClick={() => change(item.id)} data-delete="icon"><Icon name="trash" /></button>
        </div>
      </div>
    </article>)}</div> : readError ? null : <div className="empty-state"><span className="empty-icon"><Icon name="check" /></span><h2>{status === "all" || status === "inbox" ? english ? "Inbox is empty" : "Inbox 为空" : english ? "No matching items" : "此分类暂无记录"}</h2></div>}
  </div>;
}
