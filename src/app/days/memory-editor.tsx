"use client";
import {useEffect,useId,useRef,useState,type FormEvent} from "react";
import {FormSheet} from "@/components/form-sheet";
import {ChoiceSelect} from "@/components/choice-select";
import {useBusinessRequest} from "@/components/business-request-context";
import {useLocale} from "@/components/locale-controller";
import {useFormPreview,FormPreviewNotice} from "@/components/form-preview";
import {ErrorNotice} from "@/components/error-notice";
import {showActionToast} from "@/components/action-toast";
import {responseError} from "@/lib/response-error";
import type {ImportantDate} from "@/lib/important-dates";
import type {ChronicleEntry} from "@/lib/types";
import {photoTrial,splitMemory,type DayMemory,type DayMemoryInput} from "@/lib/day-memory";
import {prepareMemoryPhoto} from "./memory-photo";
import styles from "./memory.module.css";

type Props={eventId?:number;initialDate:string;entry?:DayMemory;onClose:()=>void;onSaved?:()=>Promise<void>};

export function MemoryEditor({eventId,initialDate,entry,onClose,onSaved}:Props){
  const request=useBusinessRequest(),preview=useFormPreview(),{english}=useLocale(),form=useId();
  const t=(en:string,zh:string)=>english?en:zh;
  const [events,setEvents]=useState<ImportantDate[]>(),[selected,setSelected]=useState(eventId);
  const [draft,setDraft]=useState<DayMemoryInput>(entry??{date:initialDate,note:"",photos:[],album:"",source:null});
  const [dirty,setDirty]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState("");
  const [split,setSplit]=useState(false),[confirm,setConfirm]=useState(false);
  const manualDate=useRef(Boolean(entry));
  const dates=[...new Set(draft.photos.map(p=>p.taken).filter((date):date is string=>!!date))].sort();
  const separate=!entry&&split&&dates.length>1;
  function change(patch:Partial<DayMemoryInput>){setDirty(true);setDraft(current=>({...current,...patch}));}
  useEffect(()=>{
    if(preview||entry)return;
    let alive=true;
    void request("/api/important-dates").then(async r=>{
      if(!r.ok)throw Error();
      const data=await r.json();
      if(alive)setEvents(data);
    }).catch(()=>{if(alive)setError(english?"Could not load Days":"无法读取日子");});
    return ()=>{alive=false;};
  },[request,preview,english,entry]);

  async function addPhotos(files:File[]){
    if(!files.length)return;
    if(files.length+draft.photos.length>photoTrial.count){
      setError(t(`Choose up to ${photoTrial.count} photos`,`本次试用最多选 ${photoTrial.count} 张`));return;
    }
    setBusy(true);setError("");
    try{
      const photos=[...draft.photos];
      for(const file of files)photos.push(await prepareMemoryPhoto(file));
      const first=photos.find(p=>p.taken)?.taken;
      setDirty(true);setDraft(current=>({...current,photos,date:manualDate.current?current.date:first??current.date}));
    }catch{setError(t("Cannot process this photo. Try JPEG.","无法处理这张照片，请尝试 JPEG。"));}
    finally{setBusy(false);}
  }

  async function save(e:FormEvent){
    e.preventDefault();
    if(preview||busy||!selected)return;
    setError("");setBusy(true);
    try{
      const entries=separate?splitMemory(draft):[draft];
      const response=await request(`/api/important-dates/${selected}/memories${entry?"?id="+entry.id:""}`,{
        method:confirm?"DELETE":entry?"PUT":"POST",headers:{"Content-Type":"application/json"},
        body:confirm?undefined:JSON.stringify(entries)
      });
      if(!response.ok)throw Error(await responseError(response,t("Could not save","操作失败")));
    }catch(reason){setError(String(reason instanceof Error?reason.message:reason));setBusy(false);return;}
    window.dispatchEvent(new CustomEvent("eo:days-memories",{detail:selected}));
    showActionToast(confirm?t("Memory deleted","已删除回忆"):t("Memory saved","已保存回忆"));
    onClose();
    void onSaved?.().catch(()=>showActionToast(t("Refresh to see changes","请刷新查看更改")));
  }

  return <FormSheet title={confirm?t("Delete memory?","删除回忆？"):entry?t("Edit memory","编辑回忆"):t("Days memory","纪念回忆")}
    onClose={onClose} formId={form} dirty={dirty} busy={busy}
    submitDisabled={preview||!selected||(!entry&&!events?.some(item=>item.id===selected))||(!confirm&&!draft.note.trim()&&!draft.source&&!draft.photos.length)}
    submitLabel={confirm?t("Delete","删除"):separate?t(`Save ${dates.length} memories`,`保存 ${dates.length} 条回忆`):t("Save","保存")}>
    <form className={styles.editor} id={form} onSubmit={save}>
      {preview&&<FormPreviewNotice/>}
      {confirm?<><p>{t("This removes the memory and its photos from EvaOrbit only.","仅删除 EvaOrbit 里的这条回忆及照片，不影响一刻相册或纪事原文。")}</p>
        <button className="button secondary" type="button" onClick={()=>setConfirm(false)}>{t("Keep memory","保留回忆")}</button></>:<>
      {!entry&&selected&&events?.some(item=>item.id===selected)?
        <div className={styles.association}>
          <span className="user-content">{events.find(item=>item.id===selected)?.title}</span>
          <button type="button" className="text-button" onClick={()=>setSelected(undefined)}>{t("Change","更换")}</button>
        </div>:!entry&&<label className="field"><span>{t("Days event","关联日子")}</span>
        <select required value={selected??""} onChange={e=>{setSelected(Number(e.target.value));setDirty(true);}}>
          <option value="">{events?.length===0?t("Create a date in Days first","请先在如期添加日子"):t("Choose a date","选择日子")}</option>
          {events?.map(item=><option value={item.id} key={item.id}>{item.title} · {item.date}</option>)}
        </select></label>}
      <label className="field"><span>{separate?t("Date for the note and undated photos","文字、摘录和无日期照片归入"):t("Memory date","回忆日期")}</span>
        {separate?<ChoiceSelect value={draft.date} onChange={e=>change({date:e.target.value})}>{dates.map(d=><option key={d} value={d}>{d}</option>)}</ChoiceSelect>:
        <input type="date" required min="0100-01-01" max="9999-12-31" value={draft.date} onChange={e=>{manualDate.current=true;change({date:e.target.value});}}/>}
      </label>
      <label className="field"><span>{t("Note","小纸条")}</span><textarea rows={4} maxLength={8000} value={draft.note} onChange={e=>change({note:e.target.value})}/></label>
      {draft.photos.length>0&&<div className={styles.photos}>{draft.photos.map((p,i)=><div key={i}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={p.image} alt={t("Selected photo","已选照片")}/>
        <small>{p.taken??t("Unknown date","拍摄日期未知")}</small>
        <button className="text-button" type="button" onClick={()=>{
          const photos=draft.photos.filter(v=>v!==p);
          const date=photos.find(v=>v.taken)?.taken;
          if(new Set(photos.map(p=>p.taken).filter(Boolean)).size<2)setSplit(false);
          change({photos,date:(separate||!manualDate.current)&&!photos.some(v=>v.taken===draft.date)?date??initialDate:draft.date});
        }}>{t("Remove","移除")}</button>
      </div>)}</div>}
      {draft.photos.length<photoTrial.count&&<label className={styles.upload}>{t("Choose photos","选择照片")} · {draft.photos.length}/{photoTrial.count}
        <input type="file" accept="image/*" multiple onChange={e=>{void addPhotos(Array.from(e.target.files??[]));e.target.value="";}}/></label>}
      {!entry&&dates.length>1&&<label className="field"><span>{t("Multiple capture dates","照片跨天")}</span>
        <ChoiceSelect value={separate?"split":"merge"} onChange={e=>{
          setSplit(e.target.value==="split");
          if(e.target.value==="split"&&!dates.includes(draft.date))change({date:dates[0]});
        }}><option value="merge">{t("Keep together","合成一条")}</option><option value="split">{t("Split by capture date","按拍摄日期分开")}</option></ChoiceSelect></label>}
      <div className={styles.extras}>
      <details open={Boolean(entry?.album)}><summary>{t("Album link","相册链接")}</summary>
      <input aria-label={t("Album link","相册链接")} type="url" placeholder="https://" maxLength={2048} value={draft.album} onInvalid={e=>{e.currentTarget.closest("details")!.open=true;}} onChange={e=>change({album:e.target.value})}/></details>
      {!preview&&<Excerpt source={draft.source} onChange={source=>change({source})}/>}
      </div>
      {entry&&<button type="button" className="button danger" onClick={()=>setConfirm(true)}>{t("Delete memory","删除回忆")}</button>}
      </>}
      {error&&<ErrorNotice>{error}</ErrorNotice>}
    </form>
  </FormSheet>;
}

function Excerpt({source,onChange}:{source:DayMemoryInput["source"];onChange:(source:DayMemoryInput["source"])=>void}){
  const {english}=useLocale(),request=useBusinessRequest();
  const [query,setQuery]=useState(""),[results,setResults]=useState<ChronicleEntry[]>(),[article,setArticle]=useState<ChronicleEntry>();
  const [error,setError]=useState("");
  const text=useRef<HTMLTextAreaElement>(null);
  async function search(){
    setError("");setArticle(undefined);
    try{
      const r=await request("/api/chronicle?limit=30&q="+encodeURIComponent(query));
      if(!r.ok)throw Error();
      setResults(await r.json());
    }catch{setError(english?"Could not load Chronicle":"无法读取纪事");}
  }
  if(source)return <blockquote>{source.excerpt}<button type="button" className="text-button" onClick={()=>{onChange(null);setArticle(undefined);}}>{english?"Remove excerpt":"移除摘录"}</button></blockquote>;
  return <details><summary>{english?"Chronicle excerpt":"纪事摘录"}</summary>
    <div className={styles.search}><input aria-label={english?"Search Chronicle":"搜索纪事"} placeholder={english?"Title or content":"标题或内容"} value={query} onKeyDown={e=>{if(e.key==="Enter"){e.preventDefault();void search();}}} onChange={e=>setQuery(e.target.value)}/>
      <button type="button" className="button secondary" onClick={search}>{english?"Search":"搜索"}</button></div>
    {results?.length===0&&<p>{english?"No entries found":"未找到纪事"}</p>}
    {!!results?.length&&<ChoiceSelect aria-label={english?"Chronicle":"纪事"} value={article?.id??""} onChange={e=>{setArticle(results.find(row=>row.id===Number(e.target.value)));setError("");}}>
      <option value="">{english?"Choose an entry":"选择纪事"}</option>{results.map(row=><option key={row.id} value={row.id}>{row.date} · {row.title}</option>)}</ChoiceSelect>}
    {article&&<><textarea ref={text} aria-label={english?"Select a passage":"选取一段原文"} rows={8} readOnly value={article.contentMd}/>
      <button type="button" className="button secondary" onClick={()=>{
        const node=text.current!;
        const excerpt=node.value.slice(node.selectionStart,node.selectionEnd).trim();
        if(!excerpt||excerpt===node.value.trim()||excerpt.length>1000){setError(english?"Select part of the text, up to 1,000 characters.":"请选取部分原文，最多 1000 字。");return;}
        setError("");onChange({id:article.id,excerpt});
      }}>{english?"Use selection":"摘录选中段落"}</button></>}
    {error&&<p role="alert">{error}</p>}
  </details>;
}
