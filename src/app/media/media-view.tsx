"use client";
import "./media-exhibit.css";
import { ErrorNotice } from "@/components/error-notice";
import { responseError } from "@/lib/response-error";
import { useRememberedState } from "@/components/use-remembered-state";
import { useServerDataState, useDataRefresh } from "@/components/use-data-refresh";
import { useUiCopyScope } from "@/components/ui-copy-scope";
import { PageLogAction } from "@/components/bottom-log-core";
import { ToastNotice } from "@/components/action-toast";

import {MediaLink as Link,useMediaData} from "@/components/media-data-context";
import {useFormPreview,FormPreviewNotice} from "@/components/form-preview";
import {MediaFields,emptyMediaDraft as emptyDraft,type MediaDraft,mediaTypes,mediaStatuses,mediaRatings} from "@/components/media-fields";
import { FormEvent, useCallback, useEffect, useEffectEvent, useMemo, useState, useRef, useId } from "react";
import { FormSheet } from "@/components/form-sheet";
import { Icon } from "@/components/icons";
import { MediaCover } from "@/components/media-cover";
import { MediaPageHeader as PageHeader } from "@/components/media-data-context";
import { getMediaDisplayTitle, groupMediaCollection, mediaNameKey } from "@/lib/media-display";
import { useLocale } from "@/components/locale-controller";
import type { MediaDetail, MediaListItem, MediaRating, MediaSeries, MediaStatus, MediaType } from "@/lib/types";

export function MediaPosterCard({item}:{item:MediaListItem}){
  const copyScope=useUiCopyScope<HTMLAnchorElement>(false),display=getMediaDisplayTitle(item);
  const {language}=useLocale();
  const alternate=[item.originalTitle,item.translatedTitle].find(value=>value&&mediaNameKey(value)!==mediaNameKey(display.primary));
  return <Link ref={copyScope} className="media-poster-card" href={`/media/${item.id}`}>
    <MediaCover item={item} compact/>
    <span className="media-poster-copy"><strong>{display.primary}</strong>{alternate&&<span className="media-label-alternate">{alternate}</span>}<small className="media-label-details">{display.seasonLabel&&<b className="media-season-mark">{display.seasonLabel}</b>}{item.latestWatchedDate?<span className="media-label-date"><span>{language==="en"?"Watched":"观看日期"}</span><time dateTime={item.latestWatchedDate}>{item.latestWatchedDate.replaceAll("-",".")}</time></span>:null}{item.rating&&<span className="media-label-rating">{item.rating}</span>}</small></span>
    {item.isFavorite&&<span className="media-favorite-mark" aria-label="Favorite">♥</span>}
  </Link>;
}
function SeriesCard({group,items}:{group:MediaSeries;items:MediaListItem[]}){
  const {language}=useLocale(),copyScope=useUiCopyScope<HTMLAnchorElement>(false);
  const previews=[...items].sort((a,b)=>Number(Boolean(b.coverUrl))-Number(Boolean(a.coverUrl))||(a.seasonNumber??9999)-(b.seasonNumber??9999)||a.id-b.id).slice(0,3);
  const complete=items.length===group.itemCount&&items.length>0;
  const noun=complete&&items.every(item=>(item.mediaType==="tv"||item.mediaType==="anime")&&item.seasonNumber!==null)?"season":complete&&items.every(item=>item.mediaType==="movie")?"movie":"item";
  const quantity=language==="en"?`${group.itemCount} ${noun}${group.itemCount===1?"":"s"}`:`${group.itemCount} ${noun==="season"?"季":noun==="movie"?"部电影":"部作品"}`;
  const face=<>
    <span className="media-series-stack" aria-hidden="true">{previews.length?previews.slice(0,1).map(item=><MediaCover key={item.id} item={item} compact/>):<span className="media-cover media-cover-fallback"><span className="media-cover-initial">{Array.from(group.name)[0]}</span></span>}</span>
    <span className="media-poster-copy"><strong>{group.name}</strong>{<span className="media-label-alternate">{language==="en"?"Collected together":"系列套装"}</span>}<small className="media-label-details"><span>{language!=="en"?`收录 ${quantity}`:quantity}</span></small></span>
  </>;
  // Split at the exposed outer bend, beyond every sheet, so the crossing wire stays continuous.
  const clip=(back:boolean)=>{
    const wire=back?"M37.5 7.75C53.25 7.75 69 18.5 69 40V132":"M22 139V49C22 30 50 30 50 49V175C50 204 6 204 6 175V40C6 18.5 21.75 7.75 37.5 7.75";
    return <svg className={`media-ticket-clip${back?" media-ticket-clip-back":""}`} viewBox="0 0 76 210" fill="none" aria-hidden="true" focusable="false">
      <g transform="translate(0 210) scale(1 -1)">
        <path className="media-clip-contact" d={wire}/>
        <path className="media-clip-edge" d={wire}/>
        <path className="media-clip-wire" d={wire}/>
        <path className="media-clip-light" d={wire}/>
      </g>
    </svg>;
  };
  return <Link ref={copyScope} className="media-poster-card media-series-card" href={`/media/series/${group.id}`}>
    {previews.slice(1).map(item=><span key={item.id} className="media-ticket-back" aria-hidden="true"><span className="media-ticket-sheet"><MediaCover item={item} compact/><span className="media-ticket-back-paper"/></span></span>)}
    {clip(true)}
    <span className="media-ticket-front">{face}</span>
    {clip(false)}
  </Link>;
}

export function MediaView({initial,initialSeries,defaultSeries}:{initial:MediaListItem[];initialSeries:MediaSeries[];defaultSeries?:MediaSeries}){
  const {read}=useMediaData(),preview=useFormPreview();
  const [showFilters,setShowFilters]=useState(false);
  const filterId=useId(),filterAnchor=useRef<HTMLButtonElement>(null),filterPanel=useRef<HTMLDivElement>(null);
  useEffect(()=>{if(!showFilters)return;const close=()=>filterPanel.current?.hidePopover();window.addEventListener("resize",close);window.addEventListener("scroll",close);return()=>{window.removeEventListener("resize",close);window.removeEventListener("scroll",close);};},[showFilters]);
  const {language}=useLocale();
  const request=useRef<AbortController|null>(null);
  const[series,setSeries]=useServerDataState(initialSeries),[query,setQuery]=useRememberedState(`MediaView:${defaultSeries?.id??"all"}:query`, "");
  const[mediaType,setMediaType]=useRememberedState<""|MediaType>(`MediaView:${defaultSeries?.id??"all"}:mediaType`, ""),[status,setStatus]=useRememberedState<""|MediaStatus>(`MediaView:${defaultSeries?.id??"all"}:status`, "");
  const[rating,setRating]=useRememberedState<""|MediaRating>(`MediaView:${defaultSeries?.id??"all"}:rating`, "");
  const[favoriteOnly,setFavoriteOnly]=useRememberedState(`MediaView:${defaultSeries?.id??"all"}:favoriteOnly`, false),[rewatchedOnly,setRewatchedOnly]=useRememberedState(`MediaView:${defaultSeries?.id??"all"}:rewatchedOnly`, false);
  const[loading,setLoading]=useState(false),[showForm,setShowForm]=useState(false),[draft,setDraft]=useState<MediaDraft>(emptyDraft);
  const[coverFile,setCoverFile]=useState<File|null>(null),[error,setError]=useState(""),[notice,setNotice]=useState(""),[saving,setSaving]=useState(false);
  const[coverRetryId,setCoverRetryId]=useState<number|null>(null);
  const[renaming,setRenaming]=useState(false),[seriesName,setSeriesName]=useState(defaultSeries?.name??"");
  const[hasMore,setHasMore]=useState(initial.length>=200);
  const filtered=Boolean(query.trim()||mediaType||status||rating||favoriteOnly||rewatchedOnly);
  const[items,setItems]=useServerDataState(initial,!filtered);
  const seriesType=initial.find(item=>["tv","anime"].includes(item.mediaType))?.mediaType??initial[0]?.mediaType??"tv";
  const addLabel=defaultSeries&&["tv","anime"].includes(seriesType)?"Add season":"Add media";

  const [depth, rememberDepth] = useRememberedState(`MediaView:${defaultSeries?.id??"all"}:depth`, "");
  const filters = JSON.stringify([query.trim(),mediaType,status,rating,favoriteOnly,rewatchedOnly]);
  const load = useCallback(async (offset=0, restore=0) => {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setLoading(true);
    const params = new URLSearchParams({limit:"200"});
    if (defaultSeries) params.set("seriesId",String(defaultSeries.id));
    if (query.trim()) params.set("q",query.trim());
    if (mediaType) params.set("mediaType",mediaType);
    if (status) params.set("status",status);
    if (rating) params.set("rating",rating);
    if (favoriteOnly) params.set("favorite","true");
    if (rewatchedOnly) params.set("rewatched","true");
    try {
      let start = offset;
      do {
        if (start) params.set("offset",String(start));
        const response = await read(`/api/media?${params}`,{cache:"no-store",signal:controller.signal});
        if (!response.ok) throw new Error(await responseError(response,"Could not load media."));
        const page = await response.json() as MediaListItem[];
        if (controller.signal.aborted) return;
        const append = start > 0;
        setItems(current => {
          if (!append) return page;
          const seen = new Set(current.map(item=>item.id));
          return [...current,...page.filter(item=>!seen.has(item.id))];
        });
        setHasMore(page.length === 200);
        setError("");
        start += page.length;
        if (page.length < 200) break;
      } while (start < restore);
      rememberDepth(start > 200 ? start + ":" + filters : "");
    } catch (reason) {
      if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : "Could not load media.");
    } finally {
      if (request.current === controller) setLoading(false);
    }
  },[read,setItems,defaultSeries,favoriteOnly,mediaType,query,rating,rewatchedOnly,status,filters,rememberDepth]);
  // Only recover pages already opened for the same search, never the records themselves.
  const restoreList = useEffectEvent(() => {
    const count = Number(depth.split(":",1)[0]);
    const matching = Number.isSafeInteger(count) && count > 200 && depth === count + ":" + filters;
    void load(0,matching ? count : 0);
  });
  useDataRefresh("/media", () => load(0,items.length));
  useEffect(()=>{
    const timer = window.setTimeout(restoreList,140);
    return () => { window.clearTimeout(timer); request.current?.abort(); };
  },[load]);
  const filterCount=Number(Boolean(status))+Number(Boolean(rating))+Number(favoriteOnly)+Number(rewatchedOnly);
  const collection=useMemo(()=>!defaultSeries&&!filtered?groupMediaCollection(items,series):(defaultSeries?[...items].sort((a,b)=>(a.seasonNumber??9999)-(b.seasonNumber??9999)||a.id-b.id):items).map(item=>({kind:"item" as const,item})),[items,series,defaultSeries,filtered]);

  async function resolveSeries(){if(draft.seriesChoice!=="__new__")return draft.seriesChoice?Number(draft.seriesChoice):null;const response=await read("/api/media/series",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({name:draft.newSeries})});if(!response.ok)throw new Error(await responseError(response,"Could not create series."));const created=await response.json() as MediaSeries;setSeries(current=>[...current.filter(item=>item.id!==created.id),created].sort((a,b)=>a.name.localeCompare(b.name)));return created.id;}
  function closeCreate() {
    setShowForm(false);
    setCoverRetryId(null);
    setCoverFile(null);
    setError("");
  }

  async function submit(event:FormEvent) {
    event.preventDefault();
    if(preview||saving)return;
    setSaving(true);
    setError("");
    setNotice("");
    try {
      let mediaId=coverRetryId;
      if(mediaId===null) {
        if(!draft.originalTitle.trim()&&!draft.translatedTitle.trim()&&
          !(draft.seriesChoice&&["tv","anime"].includes(draft.mediaType))) {
          setError(language==="en"?"Enter an original or translated title.":"请填写原名或译名。");
          return;
        }
        const seriesId=await resolveSeries();
        const response=await read("/api/media",{
          method:"POST",
          headers:{"Content-Type":"application/json"},
          body:JSON.stringify({
            originalTitle:draft.originalTitle||null,translatedTitle:draft.translatedTitle||null,
            mediaType:draft.mediaType,status:draft.status,watchedDate:draft.status==="completed"?draft.watchedDate:null,
            rating:draft.rating||null,isFavorite:draft.isFavorite,note:draft.note||null,
            seriesId,seasonNumber:draft.seasonNumber||null,seasonTitle:draft.seasonTitle||null,
          }),
        });
        if(!response.ok){setError(await responseError(response,"Could not save media."));return;}
        mediaId=((await response.json()) as MediaDetail).id;
      }
      if(coverFile) {
        const body=new FormData();
        body.set("file",coverFile);
        const upload=await read(`/api/media/${mediaId}/cover`,{method:"POST",body}).catch(()=>null);
        if(!upload?.ok) {
          setCoverRetryId(mediaId);
          await load();
          return;
        }
      }
      closeCreate();
      setNotice(coverRetryId===null?"Media added.":language==="en"?"Cover uploaded.":"封面已上传。");
      await load();
    } catch(reason) {
      setError(reason instanceof Error?reason.message:"Could not save media.");
    } finally {
      setSaving(false);
    }
  }
  function clearFilters(){setQuery("");setMediaType("");setStatus("");setRating("");setFavoriteOnly(false);setRewatchedOnly(false);}

  const filterControls=(<div className="media-secondary-filters" role="group" aria-label="Additional filters">
          <label className="field"><span>Status</span><select autoFocus aria-label="Filter by status" value={status} onChange={event=>setStatus(event.target.value as ""|MediaStatus)}><option value="">Any status</option>{mediaStatuses.map(item=><option value={item.value} key={item.value}>{item.label}</option>)}</select></label>
          <label className="field"><span>Rating</span><select aria-label="Filter by rating" value={rating} onChange={event=>setRating(event.target.value as ""|MediaRating)}><option value="">Any rating</option>{mediaRatings.map(value=><option value={value} key={value}>{value}</option>)}</select></label>
          <label className="media-filter-check"><input type="checkbox" checked={favoriteOnly} onChange={event=>setFavoriteOnly(event.target.checked)}/>Favorites</label>
          <label className="media-filter-check"><input type="checkbox" checked={rewatchedOnly} onChange={event=>setRewatchedOnly(event.target.checked)}/>Rewatched</label>
        </div>);

  return <div className="page media-page media-exhibit-page">
    <PageHeader eyebrow="" title={defaultSeries?(series.find(item=>item.id===defaultSeries.id)?.name??defaultSeries.name):"Media"} translatePage={!defaultSeries} action={<PageLogAction label={addLabel} className="button primary" onClick={()=>{setDraft({...emptyDraft(),...(defaultSeries?{seriesChoice:String(defaultSeries.id),mediaType:seriesType}:{})});setCoverFile(null);setError("");setShowForm(true);}}><Icon name="plus"/>{addLabel}</PageLogAction>}/>
    {showForm&&<FormSheet title={coverRetryId===null?addLabel:language==="en"?"Upload cover":"上传封面"} onClose={closeCreate}
      formId="media-record-form" submitLabel={coverRetryId===null?addLabel:language==="en"?"Retry upload":"重试上传"}
      cancelLabel={coverRetryId===null?"Cancel":language==="en"?"Close":"关闭"} dirty={coverRetryId===null?undefined:false}
      busy={saving} submitDisabled={preview}>
      <form id="media-record-form" className="editor-card media-editor" onSubmit={submit}>
        {coverRetryId===null
          ? <MediaFields draft={draft} setDraft={setDraft} coverFile={coverFile} setCoverFile={setCoverFile} series={series}/>
          : <ErrorNotice inline role="alert">{language==="en"?"The work was saved. Its cover could not be uploaded.":"作品已保存，封面上传失败。"}</ErrorNotice>}
        {error&&<ErrorNotice>{error}</ErrorNotice>}
      </form>
    </FormSheet>}
    {renaming&&<FormSheet title="Rename series" onClose={()=>setRenaming(false)} formId="media-series-form" submitLabel="Save changes" submitDisabled={preview} busy={saving}><form id="media-series-form" onSubmit={async event=>{event.preventDefault();if(preview||saving||!defaultSeries)return;setSaving(true);setError("");try{const response=await read(`/api/media/series/${defaultSeries.id}`,{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify({name:seriesName})});if(!response.ok)throw new Error(await responseError(response,"Could not rename series."));const updated=await response.json() as MediaSeries;setSeries(current=>current.map(item=>item.id===updated.id?updated:item));setRenaming(false);setNotice("Series renamed.");await load();}catch(e){setError(e instanceof Error?e.message:"Could not rename series.");}finally{setSaving(false);}}}>{preview&&<FormPreviewNotice/>}<label className="field"><span>Series name</span><input required maxLength={200} value={seriesName} onChange={event=>setSeriesName(event.target.value)}/></label>{error&&<ErrorNotice>{error}</ErrorNotice>}</form></FormSheet>}
    {!showForm&&error&&<ErrorNotice>{error}</ErrorNotice>}{notice&&<ToastNotice message={notice} onShown={() => setNotice("")} />}
    {defaultSeries&&<button className="button secondary media-rename-action" onClick={()=>{setSeriesName(series.find(item=>item.id===defaultSeries.id)?.name??defaultSeries.name);setError("");setRenaming(true);}}><Icon name="edit"/>Rename series</button>}
    <div className="media-toolbar"><label className="search-box media-search"><Icon name="search"/><input type="search" value={query} onChange={event=>setQuery(event.target.value)} placeholder="Search names, series or season…" aria-label="Search Media"/>{query&&<button type="button" onClick={()=>setQuery("")} aria-label="Clear search"><Icon name="close"/></button>}</label></div>
    {!defaultSeries&&<>
      <div className="media-filters" role="group" aria-label="Filter Media"><button aria-pressed={!mediaType} className={!mediaType?"active":""} onClick={()=>setMediaType("")}>All</button>{mediaTypes.map(item=><button aria-pressed={mediaType===item.value} className={mediaType===item.value?"active":""} onClick={()=>setMediaType(current=>current===item.value?"":item.value)} key={item.value}>{item.label}</button>)}</div>
      {<div ref={filterPanel} id={filterId} popover="auto" role="dialog" aria-labelledby={`${filterId}-title`} className="media-filter-popover" onToggle={event=>setShowFilters(event.newState==="open")} onBeforeToggle={event=>{
        if(event.newState!=="open"||!filterAnchor.current)return;
        const rect=filterAnchor.current.getBoundingClientRect(),panel=event.currentTarget,viewport=window.visualViewport;
        const left=viewport?.offsetLeft??0,top=viewport?.offsetTop??0,width=viewport?.width??window.innerWidth,height=viewport?.height??window.innerHeight,panelWidth=Math.min(320,width-32),above=top+height-rect.bottom<290&&rect.top-top>290;
        const panelLeft=Math.max(left+16,Math.min(rect.right-panelWidth,left+width-panelWidth-16)),maxHeight=Math.max(120,above?rect.top-top-24:top+height-rect.bottom-24);
        panel.dataset.placement=above?"above":"below";
        panel.style.setProperty("--media-filter-anchor-x",`${rect.left+rect.width/2-panelLeft}px`);
        panel.style.setProperty("--media-filter-max-height",`${maxHeight}px`);
        Object.assign(panel.style,{width:`${panelWidth}px`,left:`${panelLeft}px`,top:above?"auto":`${rect.bottom+8}px`,bottom:above?`${window.innerHeight-rect.top+8}px`:"auto",maxHeight:`${maxHeight}px`});
      }}>
        <div className="media-filter-popover-content"><div className="media-filter-popover-heading"><h3 id={`${filterId}-title`}>{language==="en"?"Filters":"筛选"}</h3><button type="button" className="text-button" onClick={clearFilters}>{language==="en"?"Reset":"重置"}</button></div>
        {filterControls}</div>
      </div>}
    </>}
    <section className="media-results" aria-busy={loading} aria-label="Media collection">
      <div className="media-shelf-heading">{(filtered||defaultSeries)&&<h2>{defaultSeries?"Works":filtered?"Results":"Collection"}</h2>}<span role="status">{loading?"Loading…":`${collection.length}${hasMore?"+":""}`}{!filtered&&!defaultSeries&&<span className="media-collection-unit">{language==="en"?(collection.length===1?" work":" works"):"件收藏"}</span>}</span><div className="media-shelf-actions">{filtered&&<button className="text-button" type="button" onClick={clearFilters}>Clear filters</button>}{!defaultSeries&&<button type="button" className={`media-filter-trigger${filterCount?" is-active":""}`} aria-label={language==="en"?`Filters${filterCount?` (${filterCount})`:""}`:`筛选${filterCount?`（${filterCount}）`:""}`} aria-haspopup="dialog" aria-expanded={showFilters} ref={filterAnchor} popoverTarget={filterId}>
        <svg className="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true"><path d="M4 7h9m4 0h3M4 17h3m4 0h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/></svg>{filterCount>0&&<span className="media-filter-dot" aria-hidden="true"/>}
      </button>}</div></div>
      {collection.length?<div className="media-poster-grid">{collection.map(entry=>entry.kind==="series"?<SeriesCard key={`series-${entry.group.id}`} group={entry.group} items={entry.items}/>:<MediaPosterCard key={`item-${entry.item.id}`} item={entry.item}/>)}</div>:!loading?<div className="empty-state media-empty"><span className="empty-icon"><Icon name="media"/></span><h2>{filtered?"No matching media":"Your private shelf"}</h2><p>{filtered?"Try a different title, series, or filter.":"Add the first work you want to keep close."}</p>{!filtered&&<button className="button secondary" onClick={()=>setShowForm(true)}><Icon name="plus"/>Add Media</button>}</div>:null}
    </section>
    {hasMore&&<button className="button secondary media-more" disabled={loading} onClick={()=>void load(items.length)}>{loading?"Loading…":"Load more"}</button>}
  </div>;
}
