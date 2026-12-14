"use client";
import { useEffect, useState } from "react";
import { useHealthData } from "@/components/health-data-context";
import { useFormPreview } from "@/components/form-preview";
import { useLocale } from "@/components/locale-controller";
import { isBilibiliVideoUrl, trainingVideoInput } from "@/lib/training-video";

export function TrainingVideoField({ url, title, label, onChange, onResolved, optionalDraft = false, skipAutoTitle = false, allowLookup = true, nameOnly = false, sourceCover, onCoverResolved }: {
  url: string; title?: string; label: string; optionalDraft?: boolean; skipAutoTitle?: boolean; allowLookup?: boolean; nameOnly?: boolean;
  sourceCover?: string;
  onCoverResolved?: (url: string, image?: string) => void;
  onChange: (url: string, title?: string) => void;
  onResolved: (url: string, title: string) => void;
}) {
  const { read } = useHealthData();
  const preview = useFormPreview();
  const { english } = useLocale();
  const [requestStatus, setStatus] = useState({ url: "", loading: false, titleFailed: false, coverFailed: false });
  const [attempt, setAttempt] = useState(0);
  const [editing, setEditing] = useState(false);
  const supported = allowLookup && isBilibiliVideoUrl(url);
  const needsTitle = !title?.trim() && !skipAutoTitle && !editing;
  const needsCover = Boolean(onCoverResolved && !sourceCover);
  const currentStatus = requestStatus.url === url ? requestStatus : null;
  const loading = Boolean(currentStatus?.loading && (needsTitle || needsCover));
  const titleFailed = Boolean(needsTitle && currentStatus?.titleFailed);
  const coverFailed = Boolean(needsCover && currentStatus?.coverFailed);
  useEffect(() => {
    if (preview || !supported || (!needsTitle && !needsCover)) return;
    let alive = true;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setStatus({ url, loading: true, titleFailed: false, coverFailed: false });
      let result: {title?: unknown; coverImage?: unknown} = {};
      try {
        const query = new URLSearchParams({ url });
        if (needsCover) query.set("importCover", "1");
        if (!needsTitle) query.set("skipTitle", "1");
        const response = await read(`/api/health/training/video?${query}`, { signal: controller.signal });
        if (response.ok) result = await response.json() ?? {};
      } catch { /* Keep the link and allow retry or manual entry. */ }
      if (!alive) return;
      const loadedTitle = typeof result.title === "string" ? result.title.trim() : "";
      const image = typeof result.coverImage === "string" && result.coverImage.startsWith("data:image/webp;base64,") ? result.coverImage : undefined;
      setStatus({ url, loading: false, titleFailed: needsTitle && !loadedTitle, coverFailed: needsCover && !image });
      if (needsTitle && loadedTitle) onResolved(url, loadedTitle);
      if (needsCover) onCoverResolved?.(url, image);
    }, attempt ? 0 : 600);
    return () => { alive = false; clearTimeout(timer); controller.abort(); };
    // Parent updates are URL-scoped; unrelated form edits must not restart the request.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url, attempt, preview, read, supported, needsTitle, needsCover]);

  const fetchLabel = needsCover && needsTitle ? (english ? "Get title & cover" : "获取标题和封面")
    : needsCover ? (english ? "Get cover" : "获取封面") : (english ? "Get title" : "获取标题");
  return <div className="training-video-field">
    <label className="field"><span>{label}</span><input type={optionalDraft?"text":"url"} inputMode="url" autoCapitalize="none" spellCheck={false} maxLength={1000} aria-label={label} placeholder={english ? "Paste link or share text" : "粘贴链接或分享文本"} value={url} onKeyDown={event=>{if(optionalDraft&&event.key==="Enter")event.preventDefault();}}
      onChange={event => { const input = trainingVideoInput(event.target.value); onChange(input.url, input.title); }}
      onPaste={event => { const input = trainingVideoInput(event.clipboardData.getData("text")); if (input.url.startsWith("https://")) { event.preventDefault(); onChange(input.url, input.title); } }} /></label>
    {!nameOnly && editing && <label className="field"><span>{english ? "Video title · Optional" : "视频标题 · 可选"}</span><input autoFocus maxLength={300} value={title ?? ""} onChange={event => onChange(url, event.target.value)} /><button type="button" className="text-button" onClick={() => setEditing(false)}>{english ? "Done" : "完成"}</button></label>}
    {(!nameOnly || loading || titleFailed || coverFailed) && <small className="training-video-caption" aria-live="polite">
      {!nameOnly && !editing && title}
      {!nameOnly && title && (loading || titleFailed || coverFailed) ? " · " : ""}
      {loading ? (needsCover ? (english ? "Getting cover…" : "正在获取封面…") : (english ? "Getting video title…" : "正在获取视频标题…"))
        : titleFailed || coverFailed ? <>
          {titleFailed && coverFailed ? (english ? "Title and cover unavailable." : "暂未获取到标题和封面。")
            : coverFailed ? (english ? "Cover unavailable." : "暂未获取到封面。") : (english ? "Link kept. Title unavailable." : "链接已保留，暂未获取到标题。")}
          {(!nameOnly || coverFailed) && <>{" "}<button type="button" className="text-button" onClick={() => setAttempt(value => value + 1)}>{english ? "Retry" : "重试"}</button></>}
        </> : !nameOnly && supported && !preview && (needsTitle || needsCover) ? <button type="button" className="text-button" onClick={() => setAttempt(value => value + 1)}>{fetchLabel}</button> : null}
      {!nameOnly && url && !editing && !loading && <button type="button" className="text-button" onClick={() => setEditing(true)}>{title ? (english ? "Edit title" : "修改标题") : (english ? "Add title" : "填写标题")}</button>}
    </small>}
  </div>;
}
