"use client";
import {useEffect,useRef,useState} from "react";
import {Disclosure} from "@/components/disclosure";
import {SearchableSelect} from "@/components/searchable-select";
import {useBusinessRequest} from "@/components/business-request-context";
import {useLocale} from "@/components/locale-controller";
import {chroniclePassages,type DayMemoryInput} from "@/lib/day-memory";
import type {ChronicleEntry} from "@/lib/types";
import styles from "./memory.module.css";

type Source=DayMemoryInput["source"];

export function MemoryChroniclePicker({source,onChange}:{source:Source;onChange:(source:Source)=>void}){
  const {english}=useLocale();
  const request=useBusinessRequest();
  const [results,setResults]=useState<ChronicleEntry[]>([]);
  const [article,setArticle]=useState<ChronicleEntry>();
  const [replacing,setReplacing]=useState(false);
  const [loading,setLoading]=useState(false);
  const [failed,setFailed]=useState(false);
  const [ready,setReady]=useState(false);
  const timer=useRef<ReturnType<typeof setTimeout>>(null);
  const pending=useRef<AbortController>(null);
  const query=useRef("");
  const passageGroup=useRef<HTMLDivElement>(null);
  const choosing=!source||replacing;
  useEffect(()=>()=>{if(timer.current!==null)clearTimeout(timer.current);pending.current?.abort();},[]);
  useEffect(()=>{
    if(!article||!choosing)return;
    const frame=requestAnimationFrame(()=>passageGroup.current?.scrollIntoView({block:"nearest"}));
    return ()=>cancelAnimationFrame(frame);
  },[article,choosing]);

  function search(value:string,immediate=false){
    const q=value.trim();
    query.current=q;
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

  const entries=article&&!results.some(row=>row.id===article.id)?[article,...results]:results;
  const passages=article?chroniclePassages(article.contentMd):[];
  return <Disclosure title={english?"Chronicle excerpt":"纪事摘录"} defaultOpen={Boolean(source)}
    onOpenChange={open=>{if(open&&choosing&&!ready&&!loading)search("",true);}}>
    <div className={styles.excerptEditor}>
      {source&&<div className={styles.excerptSelection}>
        <blockquote className="user-content">{source.excerpt}</blockquote>
        <div className={styles.excerptActions}>
          <button type="button" className="text-button" onClick={()=>{
            if(replacing){setReplacing(false);return;}
            setReplacing(true);if(!ready&&!loading)search("",true);
          }}>{replacing?(english?"Keep current excerpt":"保留当前摘录"):(english?"Change excerpt":"更换摘录")}</button>
          <button type="button" className="text-button" onClick={()=>{setReplacing(false);onChange(null);if(!ready&&!loading)search("",true);}}>{english?"Remove excerpt":"移除摘录"}</button>
        </div>
      </div>}
      {choosing&&<>
        <div className="field">
          <span>{english?"Chronicle entry":"纪事"}</span>
          <SearchableSelect label={english?"Chronicle entry":"纪事"}
            presentation="dropdown" value={article?String(article.id):""}
            options={entries.map(row=>({value:String(row.id),label:row.title,detail:row.date,keywords:row.contentMd}))}
            onValueChange={id=>setArticle(entries.find(row=>String(row.id)===id))}
            onSearch={search} loading={loading} error={failed?(english?"Could not load Chronicle":"无法读取纪事"):undefined}
            onRetry={()=>search(query.current,true)}/>
        </div>
        {article&&<div ref={passageGroup}>
          <div className={styles.excerptLabel}>{english?"Choose a passage":"选择一段"}</div>
          {passages.length?<div className={styles.excerptList} role="group" aria-label={english?"Choose a passage":"选择一段"}>
            {passages.map((passage,index)=><button type="button" data-form-change className={styles.excerptOption} key={index}
              onClick={()=>{onChange({id:article.id,excerpt:passage});setReplacing(false);}}>
              <span className="user-content">{passage}</span>
            </button>)}
          </div>:<p className={styles.excerptEmpty}>{english?"No separate passage to quote.":"这篇纪事没有可单独摘录的段落。"}</p>}
        </div>}
      </>}
    </div>
  </Disclosure>;
}
