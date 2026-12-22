"use client";
import {useCallback} from "react";
import {Book} from "reicon-react";
import {useLocale} from "../locale-controller";
import {useWidgetEnvironment,useWidgetResource,WidgetLink,WidgetStatus,widgetDate} from "./widget-context";
import type {WidgetCardProps,WidgetConfigProps} from "./widget-types";
import type {JournalWidgetSummary} from "@/lib/journal";
import styles from "../personal-widget-stack.module.css";

export function JournalWidget({widget}:WidgetCardProps){
 const {english}=useLocale(),{json,cachedJson,Link}=useWidgetEnvironment();
 const show=widget.type==="journal"&&widget.showPreview;
 const path="/api/journal?widget=1&preview="+(show?"1":"0");
 const resource=useWidgetResource(useCallback(()=>json<JournalWidgetSummary|null>(path),[json,path]),useCallback(()=>cachedJson<JournalWidgetSummary|null>(path),[cachedJson,path]));
 if(widget.type!=="journal")return null;
 const entry=resource.data;
 const t=(en:string,zh:string)=>english?en:zh;
 const label=entry?.kind==="photo"?t("Photo journal","图片日记"):entry?.kind==="music"?t("Music journal","音乐日记"):entry?.kind==="mood"?t("Mood journal","心情日记"):t("Journal entry","日记");
 const title=entry?(show?(entry.title||entry.excerpt||label):t("Journal entry","日记")):t("No entries yet","暂无日记");
 const secondary=entry?(entry.title&&entry.excerpt?entry.excerpt:widgetDate(entry.date,english,false)+(entry.endDate&&entry.endDate!==entry.date?" – "+widgetDate(entry.endDate,english,false):"")):"";
 return <><WidgetLink href={entry?"/journal/"+entry.id:"/journal"} name={t("Open journal","打开日记")}/><div className={styles.journalWidgetCopy}><h3><Book weight="Outline" size={18}/>{t("Journal","日记")}{entry&&<small>{widgetDate(entry.date,english,false)}</small>}</h3><WidgetStatus loading={resource.loading} error={resource.error}/>{!resource.loading&&!resource.error&&<><p className={styles.journalWidgetTitle+" user-content"}>{title}</p>{show&&secondary&&entry?.title&&entry.excerpt&&<p className={styles.journalWidgetExcerpt+" user-content"}>{secondary}</p>}</>}</div><Link href="/journal?write=1" className={"button secondary "+styles.action}>{t("Write","写日记")}</Link></>;
}
export function JournalWidgetConfig({id,initial,onSave}:WidgetConfigProps){
 const {english}=useLocale();
 return <form id="personal-widget-config" onSubmit={event=>{event.preventDefault();onSave({id,type:"journal",showPreview:new FormData(event.currentTarget).get("preview")==="on"});}}><label className={styles.option}><input name="preview" type="checkbox" defaultChecked={initial?.type==="journal"?initial.showPreview:true}/><span>{english?"Show latest entry preview":"显示最近一篇日记摘要"}</span></label></form>;
}
