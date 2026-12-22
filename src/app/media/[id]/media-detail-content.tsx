"use client";
import { DateTimeInput } from "@/components/date-time-input";
import { confirmDestructive } from "@/components/destructive-confirmation";
import { ErrorNotice } from "@/components/error-notice";
import { responseError } from "@/lib/response-error";
import { useServerDataState } from "@/components/use-data-refresh";
import { useUndoToast, ToastNotice, showActionToast } from "@/components/action-toast";

import {MediaLink as Link,useMediaData} from "@/components/media-data-context";
import {useFormPreview,FormPreviewNotice} from "@/components/form-preview";
import {MediaFields,MediaQuickDates,type MediaDraft,statusLabel,typeLabel} from "@/components/media-fields";
import { FormEvent, useState } from "react";
import { currentLocalDate } from "@/components/date-time-field";
import { FormSheet } from "@/components/form-sheet";
import { Icon } from "@/components/icons";
import { useLocale } from "@/components/locale-controller";
import { MediaCover } from "@/components/media-cover";
import { MediaPageHeader as PageHeader } from "@/components/media-data-context";
import { getMediaDisplayTitle, mediaNameKey } from "@/lib/media-display";
import type { MediaDetail, MediaSeries, MediaViewing } from "@/lib/types";
import { playNativeHaptic } from "@/lib/native-haptics";
import styles from "./media-viewing-editor.module.css";


function draftFromDetail(detail: MediaDetail): MediaDraft {
  return { originalTitle: detail.originalTitle ?? "", translatedTitle: detail.translatedTitle ?? "", mediaType: detail.mediaType, status:detail.status, rating: detail.rating ?? "", isFavorite:detail.isFavorite, note: detail.note ?? "", seriesChoice:detail.seriesId?String(detail.seriesId):"", newSeries:"",watchedDate:currentLocalDate(), seasonNumber:detail.seasonNumber?String(detail.seasonNumber):"", seasonTitle:detail.seasonTitle??"" };
}


function viewingLabel(viewing: MediaViewing) {
  return viewing.viewingNumber === 1 ? "First watch" : `Rewatch · ${viewing.viewingNumber - 1}`;
}

export function MediaDetailContent({ initial, initialSeries,navigate }: { initial: MediaDetail; initialSeries:MediaSeries[];navigate:(path:string)=>void }) {

  const {read}=useMediaData(),preview=useFormPreview();
  const {english}=useLocale();
  const undo = useUndoToast(english);
  const t = (en: string, zh: string) => english ? en : zh;
  const [detail, setDetail] = useServerDataState(initial);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<MediaDraft>(() => draftFromDetail(initial));
  const [series,setSeries]=useServerDataState(initialSeries);
  const [coverFile,setCoverFile]=useState<File|null>(null);
  const [viewingEditor, setViewingEditor] = useState<{ date: string; viewing?: MediaViewing }>();
  const [viewingError, setViewingError] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function favorite(value:boolean, reversing=false) {
    if (preview || busy) return;
    undo.cancel();
    setBusy(true);
    setError("");
    try {
      const response = await read(`/api/media/${detail.id}`, {
        method:"PATCH", headers:{"Content-Type":"application/json"}, body:JSON.stringify({isFavorite:value})
      });
      if (!response.ok) throw new Error();
      setDetail(await response.json() as MediaDetail);
      if (reversing) showActionToast(t("Change undone","已撤销"));
      else undo.offer(value ? t("Added to favorites","已收藏") : t("Removed from favorites","已取消收藏"), () => void favorite(!value,true));
    } catch {
      setError(t("Could not update favorites. Try again.","收藏更新失败，请重试。"));
    } finally { setBusy(false); }
  }

  function startEdit() {
    undo.cancel();
    setDraft(draftFromDetail(detail)); setCoverFile(null); setError(""); setNotice(""); setEditing(true);
  }

  function closeEditor() {
    setEditing(false); setDraft(draftFromDetail(detail)); setError("");
  }

  async function submitEdit(event: FormEvent) {
    event.preventDefault(); if(preview||busy)return; setBusy(true); setError(""); setNotice("");
    try {
      let seriesId=draft.seriesChoice?Number(draft.seriesChoice):null;
      if(draft.seriesChoice==="__new__"){const seriesResponse=await read("/api/media/series",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({name:draft.newSeries})});if(!seriesResponse.ok){setError(await responseError(seriesResponse,"Could not create series."));return;}const created=await seriesResponse.json() as MediaSeries;seriesId=created.id;setSeries(current=>[...current.filter(item=>item.id!==created.id),created].sort((a,b)=>a.name.localeCompare(b.name)));}
      const response = await read(`/api/media/${detail.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ originalTitle: draft.originalTitle || null, translatedTitle: draft.translatedTitle || null, mediaType: draft.mediaType, status:draft.status, watchedDate:draft.status==="completed"&&!detail.viewings.length?draft.watchedDate:undefined, rating: draft.rating || null, isFavorite:draft.isFavorite, note: draft.note || null, seriesId, seasonNumber:draft.seasonNumber||null, seasonTitle:draft.seasonTitle||null }),
      });
      if (!response.ok) { setError(await responseError(response, "Could not update media.")); return; }
      let next = await response.json() as MediaDetail;
      if(coverFile){const body=new FormData();body.set("file",coverFile);const upload=await read(`/api/media/${detail.id}/cover`,{method:"POST",body});if(!upload.ok){setDetail(next);setError(await responseError(upload,"Media updated, but its cover could not be uploaded."));return;}const refresh=await read(`/api/media/${detail.id}`,{cache:"no-store"});if(refresh.ok)next=await refresh.json() as MediaDetail;}
      setDetail(next); setCoverFile(null); setEditing(false); setNotice("Media updated.");
    } catch { setError("Could not update media."); }
    finally { setBusy(false); }
  }

  function openViewingEditor(viewing?: MediaViewing) {
    undo.cancel();
    setViewingEditor({ date: viewing?.watchedDate ?? currentLocalDate(), viewing });
    setViewingError("");
    setError("");
    setNotice("");
  }

  async function saveViewing(event: FormEvent) {
    event.preventDefault();
    if (!viewingEditor || preview || busy) return;
    const { date, viewing } = viewingEditor;
    const failure = viewing ? t("Could not update the viewing date.", "无法修改观看日期。")
      : t("Could not save the viewing.", "无法保存观看记录。");
    setViewingError("");
    setBusy(true);
    try {
      const path = `/api/media/${detail.id}/viewings`;
      const response = await read(viewing ? `${path}/${viewing.id}` : path, {
        method: viewing ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ watchedDate: date }),
      });
      if (!response.ok) {
        setViewingError(await responseError(response, failure));
        return;
      }
      const next = await response.json() as MediaViewing;
      setDetail(current => ({
        ...current,
        status: viewing ? current.status : "completed",
        viewings: viewing ? current.viewings.map(item => item.id === next.id ? next : item)
          : [...current.viewings.filter(item => item.id !== next.id), next].sort((a, b) => a.viewingNumber - b.viewingNumber || a.id - b.id),
      }));
      if (!viewing) playNativeHaptic("success");
      setViewingEditor(undefined);
      setNotice(viewing ? t("Viewing date updated.", "已修改观看日期。") : next.viewingNumber === 1
        ? t("Completion recorded.", "已记录看完。") : t("Rewatch recorded.", "已记录重看。"));
    } catch {
      setViewingError(failure);
    } finally {
      setBusy(false);
    }
  }

  async function removeViewing(viewing: MediaViewing) {
    if (preview||busy||viewing.viewingNumber === 1) return;
    undo.cancel();
    if (!(await confirmDestructive(english ? `Delete ${viewingLabel(viewing).toLowerCase()} on ${viewing.watchedDate}?` : `删除 ${viewing.watchedDate} 的观看记录？`))) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const response = await read(`/api/media/${detail.id}/viewings/${viewing.id}`, { method: "DELETE" });
      if (!response.ok) { setError(await responseError(response, "Could not delete rewatch.")); return; }
      const refreshed = await read(`/api/media/${detail.id}`, { cache: "no-store" });
      if (!refreshed.ok) { setError(await responseError(refreshed, "Could not refresh viewings.")); return; }
      setDetail(await refreshed.json() as MediaDetail); setNotice("Rewatch deleted.");
    } catch { setError("Could not delete rewatch."); }
    finally { setBusy(false); }
  }

  async function removeMedia() {
    if(preview||busy)return;
    undo.cancel();
    if (!(await confirmDestructive(english ? `Delete “${getMediaDisplayTitle(detail).primary}”? This cannot be undone.` : `删除「${getMediaDisplayTitle(detail).primary}」？`))) return;
    setBusy(true); setError("");
    try {
      const response = await read(`/api/media/${detail.id}`, { method: "DELETE" });
      if (!response.ok) { setError(await responseError(response, "Could not delete media.")); return; }
      showActionToast("Media deleted", "deleted");
      navigate("/media");
    } catch { setError("Could not delete media."); }
    finally { setBusy(false); }
  }

  const displayTitle = getMediaDisplayTitle(detail);
  const primaryKey = mediaNameKey(displayTitle.primary);
  const visibleOriginal = detail.originalTitle && mediaNameKey(detail.originalTitle) !== primaryKey ? detail.originalTitle : null;
  const visibleTranslated = detail.translatedTitle && mediaNameKey(detail.translatedTitle) !== primaryKey && mediaNameKey(detail.translatedTitle) !== mediaNameKey(visibleOriginal) ? detail.translatedTitle : null;
  const seriesRepeatsName = detail.seriesName && [displayTitle.primary, detail.originalTitle, detail.translatedTitle].some((name) => mediaNameKey(name) === mediaNameKey(detail.seriesName));
  const addViewingLabel = detail.viewings.length ? t("Log rewatch", "记录重看") : t("Log completion", "记录看完");
  function setViewingDate(date: string) {
    setViewingEditor(current => current ? { ...current, date } : current);
    setViewingError("");
  }

  return <div className="page media-page media-detail-page">
    <PageHeader eyebrow="" title={displayTitle.primary} />

    {notice && <ToastNotice message={notice} onShown={() => setNotice("")} />}
    {error && <ErrorNotice role="alert">{error}</ErrorNotice>}

    {editing && <FormSheet title="Edit media" onClose={closeEditor} formId="media-edit-form" submitLabel="Save changes" busy={busy} submitDisabled={preview}><form id="media-edit-form" className="editor-card media-editor" onSubmit={submitEdit}>
      <MediaFields draft={draft} setDraft={setDraft} coverFile={coverFile} setCoverFile={setCoverFile} series={series} needsCompletion={!detail.viewings.length} coverPreview={detail.coverUrl ? <MediaCover item={detail} compact/> : undefined}/>
      <div className="form-actions"><button className="button primary" type="submit" disabled={preview||busy}>Save changes</button></div>
    </form></FormSheet>}

    {viewingEditor && <FormSheet title={viewingEditor.viewing ? t("Edit viewing date", "修改观看日期") : addViewingLabel}
      onClose={() => setViewingEditor(undefined)} formId="media-viewing-form" submitLabel={t("Save", "保存")} busy={busy} submitDisabled={preview}>
      <form id="media-viewing-form" className={`${styles.form} field-focus-surface${viewingEditor.viewing ? "" : " media-rewatch-form"}`} onSubmit={saveViewing}>
        {preview && <FormPreviewNotice/>}
        <div className={styles.work}>
          <span className={styles.cover} aria-hidden="true"><MediaCover item={detail} compact/></span>
          <strong className="user-content">{displayTitle.primary}</strong>
        </div>
        <div className={styles.dateRow}>
          <label className="field">
            <span>{t("Viewing date", "观看日期")}</span>
            <DateTimeInput required type="date" value={viewingEditor.date} onChange={event => setViewingDate(event.target.value)}/>
          </label>
          <MediaQuickDates value={viewingEditor.date} onChange={setViewingDate}/>
        </div>
        {viewingError && <ErrorNotice inline role="alert">{viewingError}</ErrorNotice>}
      </form>
    </FormSheet>}

    {!editing && <section className="media-detail-hero">
      <div className="media-detail-summary"><MediaCover item={detail} compact/><div className="media-detail-summary-copy">
        <p>{typeLabel(detail.mediaType)}{displayTitle.seasonLabel?` · ${displayTitle.seasonLabel}`:""}</p>
        <strong>{statusLabel(detail.status)}</strong>
        <p className="media-rating-line"><span>{detail.rating??t("Not rated","未评分")}</span><button type="button" className="text-button media-favorite-toggle" disabled={preview||busy} aria-pressed={detail.isFavorite} onClick={() => void favorite(!detail.isFavorite)}>
          <span aria-hidden="true">{detail.isFavorite ? "♥" : "♡"}</span> {detail.isFavorite ? t("Favorited","已收藏") : t("Favorite","收藏")}
        </button></p>
        <div className="media-detail-actions"><button className="button primary" disabled={busy} onClick={() => openViewingEditor()}><Icon name="plus" />{addViewingLabel}</button><button className="button secondary" disabled={busy} onClick={startEdit}><Icon name="edit" />Edit</button></div>
      </div></div>
      <dl>{visibleOriginal&&<div><dt>Original title</dt><dd>{visibleOriginal}</dd></div>}{visibleTranslated&&<div><dt>Translated title</dt><dd>{visibleTranslated}</dd></div>}{detail.seriesId&&<div><dt>Series / Franchise</dt><dd><Link href={`/media/series/${detail.seriesId}`}>{seriesRepeatsName?"Open series":detail.seriesName}</Link></dd></div>}</dl>
    </section>}

    {!editing && <section className="media-detail-card">
      <div className="media-detail-section-heading"><h2>Viewings</h2><span>{detail.viewings.length} {detail.viewings.length === 1 ? "watch" : "watches"}</span></div>
      {!detail.viewings.length&&<p className="media-viewings-empty">No viewings recorded yet.</p>}
      <ol className="media-viewings">
        {detail.viewings.map((viewing) => <li key={viewing.id}>
          <div className="media-viewing-copy"><time dateTime={viewing.watchedDate}>{viewing.watchedDate}</time><span>{viewingLabel(viewing)}</span></div>
          <div className="media-viewing-actions"><button className="text-button" type="button" onClick={() => openViewingEditor(viewing)}>{t("Edit date", "改日期")}</button>{viewing.viewingNumber > 1 && <button className="text-button danger" type="button" onClick={() => void removeViewing(viewing)} disabled={preview||busy} data-delete="inline">Delete</button>}</div>
        </li>)}
      </ol>
    </section>}

    {!editing && <section className="media-note-section"><h2>Note</h2><p>{detail.note || "No note added."}</p></section>}
    {!editing&&<div className="media-detail-danger"><button className="text-button danger" onClick={() => void removeMedia()} disabled={preview||busy} data-delete="action"><Icon name="trash" />Delete</button></div>}
  </div>;
}
