"use client";
import {useEffect,useRef,useState} from "react";
import {Disclosure} from "@/components/disclosure";
import {scrollFormSheetField} from "@/components/form-sheet";
import {Icon} from "@/components/icons";
import {useBusinessRequest} from "@/components/business-request-context";
import {useLocale} from "@/components/locale-controller";
import {chroniclePassages,maxMemoryPassages,memorySourcePassages,memorySourceSummary,type DayMemoryInput} from "@/lib/day-memory";
import type {ChronicleEntry} from "@/lib/types";
import styles from "./memory.module.css";

type Source=DayMemoryInput["source"];

export function MemoryChroniclePicker({source,onChange}:{source:Source;onChange:(source:Source)=>void}){
  const {english}=useLocale();
  const t=(en:string,zh:string)=>english?en:zh;
  const request=useBusinessRequest();
  const [query,setQuery]=useState("");
  const [results,setResults]=useState<ChronicleEntry[]>([]);
  const [article,setArticle]=useState<ChronicleEntry>();
  const [replacing,setReplacing]=useState(false);
  const [selected,setSelected]=useState<string[]>([]);
  const [loading,setLoading]=useState(false);
  const [failed,setFailed]=useState(false);
  const [ready,setReady]=useState(false);
  const timer=useRef<ReturnType<typeof setTimeout>>(null);
  const pending=useRef<AbortController>(null);
  const composing=useRef(false);
  const searchInput=useRef<HTMLInputElement>(null);
  const passageGroup=useRef<HTMLDivElement>(null);
  const choosing=!source||replacing;
  useEffect(()=>()=>{if(timer.current!==null)clearTimeout(timer.current);pending.current?.abort();},[]);
  useEffect(()=>{
    if(!article||!choosing)return;
    const frame=requestAnimationFrame(()=>{
      const group=passageGroup.current;
      if(!group)return;
      group.focus({preventScroll:true});
      scrollFormSheetField(group.closest<HTMLElement>(".form-sheet-body"),group,true);
    });
    return ()=>cancelAnimationFrame(frame);
  },[article,choosing]);

  function search(value:string,immediate=false){
    const q=value.trim();
    pending.current?.abort();
    if(timer.current!==null)clearTimeout(timer.current);
    const attempt=new AbortController();
    pending.current=attempt;
    setFailed(false);setLoading(true);
    timer.current=setTimeout(async()=>{
      try{
        const response=await request("/api/chronicle?limit=20&q="+encodeURIComponent(q),{signal:attempt.signal});
        if(!response.ok)throw new Error();
        const rows:ChronicleEntry[]=await response.json();
        if(!attempt.signal.aborted){setResults(rows);setReady(true);}
      }catch{if(!attempt.signal.aborted)setFailed(true);}
      finally{if(!attempt.signal.aborted)setLoading(false);}
    },immediate?0:220);
  }

  function startChoosing(){
    setArticle(undefined);
    if(!ready&&!loading)search(query,true);
  }

  const passages=article?[...new Set(chroniclePassages(article.contentMd))]:[];

  function chooseArticle(row:ChronicleEntry){
    const wanted=source?.id===row.id?memorySourcePassages(source):[];
    setSelected(chroniclePassages(row.contentMd).filter(p=>wanted.includes(p)));
    setArticle(row);
  }
  const searchLabel=t("Search Chronicle","搜索纪事");
  return <Disclosure title={t("Chronicle excerpt","纪事摘录")} defaultOpen={Boolean(source)}
    onOpenChange={open=>{if(open&&choosing&&!ready&&!loading)search(query,true);}}>
    <div className={styles.excerptEditor}>
      {source&&<div className={styles.excerptSelection}>
        <blockquote className="user-content"><span className={styles.sourceSummary}>{memorySourceSummary(source)}</span></blockquote>
        <div className={styles.excerptActions}>
          <button type="button" className="text-button" onClick={()=>{
            if(replacing){setReplacing(false);return;}
            setReplacing(true);startChoosing();
          }}>{replacing?t("Keep current excerpt","保留当前摘录"):t("Change excerpt","更换摘录")}</button>
          <button type="button" className="text-button" onClick={()=>{setReplacing(false);onChange(null);startChoosing();}}>{t("Remove excerpt","移除摘录")}</button>
        </div>
      </div>}
      {choosing&&<>
        <label className={`search-box ${styles.excerptSearch}`}><Icon name="search"/>
          <input ref={searchInput} type="search" value={query} aria-label={searchLabel} placeholder={t("Keyword or 2026-12-17 / 2026-12","关键词或 2026-12-17 / 2026-12")}
            onChange={event=>{
              const value=event.target.value;
              setQuery(value);setArticle(undefined);
              if(!composing.current)search(value);
            }}
            onCompositionStart={()=>{composing.current=true;}}
            onCompositionEnd={event=>{composing.current=false;search(event.currentTarget.value);}}
            onKeyDown={event=>{if(event.key==="Enter"&&!event.nativeEvent.isComposing&&!composing.current)event.preventDefault();}}/>
        </label>
        {!article&&(loading||!ready||failed||!results.length?
          <div className={styles.excerptEmpty}>
            <span role="status">{loading?t("Searching…","正在搜索…"):failed?t("Could not load Chronicle","无法读取纪事"):ready?(query.trim()?t("No matching entries","没有匹配的纪事"):t("No Chronicle entries yet","还没有纪事")):null}</span>
            {failed&&<button type="button" className="text-button" onClick={()=>search(query,true)}>{t("Retry","重试")}</button>}
          </div>:
          <ul className={`${styles.excerptList} ${styles.excerptResults}`} aria-label={query.trim()?t("Search results","搜索结果"):t("Recent Chronicle entries","最近纪事")}>
            {results.map(row=><li key={row.id}><button type="button" className={`${styles.excerptOption} ${styles.excerptEntry}`}
              onClick={()=>chooseArticle(row)}><span className="user-content">{row.title}</span><time dateTime={row.date}>{row.date}</time></button></li>)}
          </ul>)}
        {article&&<div ref={passageGroup} tabIndex={-1} aria-label={t("Choose passages","选择段落")}>
          <div className={styles.excerptArticle}>
            <strong className="user-content">{article.title}</strong>
            <button type="button" className="text-button" onClick={()=>{setArticle(undefined);searchInput.current?.focus({preventScroll:true});}}>{t("Back to results","返回结果")}</button>
          </div>
          <div className={styles.excerptLabel}>{t("Choose passages","选择段落")}</div>
          {passages.length?<><div className={styles.excerptList} role="group" aria-label={t("Choose passages","选择段落")}>
            {passages.map((passage,index)=>{
              const checked=selected.includes(passage);
              return <label className={styles.excerptChoice} key={index}>
                <input type="checkbox" checked={checked} disabled={!checked&&selected.length>=maxMemoryPassages}
                  onChange={()=>setSelected(current=>checked?current.filter(value=>value!==passage):[...current,passage])}/>
                <span className="user-content">{passage}</span>
              </label>;
            })}
          </div>
          <div className={styles.excerptActions}><button type="button" data-form-change className="button secondary" disabled={!selected.length}
            onClick={()=>{
              const excerpts=passages.filter(passage=>selected.includes(passage));
              if(!excerpts.length)return;
              onChange({id:article.id,excerpt:excerpts[0],passages:excerpts});setReplacing(false);
            }}>{selected.length?t(`Use ${selected.length} ${selected.length===1?"passage":"passages"}`,`引用 ${selected.length} 段`):t("Use selection","引用所选")}</button></div>
          </>:<p className={styles.excerptEmpty}>{t("No separate passage to quote.","这篇纪事没有可单独摘录的段落。")}</p>}
        </div>}
      </>}
    </div>
  </Disclosure>;
}
