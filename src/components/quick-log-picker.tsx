"use client";
import {Book,type IconComponent} from "reicon-react";
import {Icon} from "./icons";
import {useLocale} from "./locale-controller";
export type QuickLogOption<K extends string>={kind:K;icon:IconComponent;en:string;zh:string;disabled?:boolean};
export function QuickLogTrigger({label,disabled,onClick,className="home-quick-log-trigger"}:{className?:string;label?:string;disabled?:boolean;onClick:()=>void}){
  const {english}=useLocale(),title=label??(english?"Quick Log":"快速记录");
  return <button type="button" className={className} aria-label={title} title={title} aria-haspopup="dialog" disabled={disabled} onClick={onClick}><Icon name="plus" variant="stroke"/></button>;
}
export function QuickLogPicker<K extends string>({options,onChoose,disabled=false,onWriteJournal}:{options:QuickLogOption<K>[];onChoose:(kind:K)=>void;disabled?:boolean;onWriteJournal?:()=>void}){
  const {english}=useLocale();
  return <div className={"home-quick-log-grid"+(onWriteJournal?" journal-quick-log-grid":"")}>{options.map(({kind,icon:LogIcon,en,zh,disabled:unavailable})=><button type="button" key={kind} disabled={disabled||unavailable} onClick={()=>onChoose(kind)}><LogIcon className="home-quick-log-icon" size={20} weight="Outline" strokeWidth={1.5}/><strong>{english?en:zh}</strong></button>)}{onWriteJournal&&<button type="button" className="journal-quick-log-write" disabled={disabled} onClick={onWriteJournal}><Book className="home-quick-log-icon" size={22} weight="Outline"/><strong>{english?"Write journal":"写日记"}</strong></button>}</div>;
}
