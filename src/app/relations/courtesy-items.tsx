import {ChoiceSelect} from "@/components/choice-select";
import {courtesyLabels, courtesyText, recentCourtesies, type Courtesy} from "@/lib/relation-courtesies";
import {dateInEvaOrbit} from "@/lib/time";
import type {RelationEvent} from "@/lib/types";
import styles from "./courtesy-items.module.css";

export type CourtesyDraft=Omit<Courtesy,"amountMinor">&{amount:string};

export function CourtesyEditor({rows,people,english,change}:{
  rows:CourtesyDraft[];people:{id:number;name:string}[];english:boolean;change:(rows:CourtesyDraft[])=>void;
}){
  const t=(en:string,zh:string)=>english?en:zh;
  function add(direction:Courtesy["direction"]){
    change([...rows,{personId:rows.at(-1)?.personId??people[0].id,direction,category:"meal",label:"",amount:""}]);
  }
  function update(index:number,patch:Partial<CourtesyDraft>){
    change(rows.map((row,i)=>i===index?{...row,...patch}:row));
  }
  return <section className={styles.editor} data-courtesies>
    <div className={styles.head}><strong>{t("Exchanges","人情来往")}</strong>
      <button type="button" data-form-change disabled={rows.length>=50} onClick={()=>add("in")}>{t("+ Received","+ 对方请我")}</button>
      <button type="button" data-form-change disabled={rows.length>=50} onClick={()=>add("out")}>{t("+ Gave","+ 我请对方")}</button>
    </div>
    {rows.map((row,i)=><div key={i} className={styles.item}>
      {people.length>1&&<ChoiceSelect aria-label={t("Person","往来对象")} value={String(row.personId)} onChange={e=>update(i,{personId:Number(e.target.value)})}>
        {people.map(person=><option key={person.id} value={person.id}>{person.name}</option>)}
      </ChoiceSelect>}
      <div className={styles.line}>
        <ChoiceSelect aria-label={t("Direction","方向")} value={row.direction} onChange={e=>update(i,{direction:e.target.value as Courtesy["direction"]})}>
          <option value="in">{t("Received",row.category==="gift"?"对方送我":"对方请我")}</option>
          <option value="out">{t("Gave",row.category==="gift"?"我送对方":"我请对方")}</option>
        </ChoiceSelect>
        <ChoiceSelect aria-label={t("Category","分类")} value={row.category} onChange={e=>update(i,{category:e.target.value as Courtesy["category"]})}>
          {Object.entries(courtesyLabels).map(([key,labels])=><option value={key} key={key}>{labels[english?0:1]}</option>)}
        </ChoiceSelect>
      </div>
      <div className={styles.line}>
        <input required maxLength={100} aria-label={t("Item","事项")} placeholder={t("Item","事项")} value={row.label} onChange={e=>update(i,{label:e.target.value})}/>
        <input inputMode="decimal" aria-label={t("Approx. ¥ (optional)","约 ¥（可选）")} placeholder={t("Approx. ¥","约 ¥（可选）")} value={row.amount} onChange={e=>update(i,{amount:e.target.value})}/>
      </div>
      <button className={styles.remove} type="button" data-form-change onClick={()=>change(rows.filter((_,index)=>i!==index))}>{t("Remove","移除")}</button>
    </div>)}
  </section>;
}

export function PersonCourtesies({events,personId,name,english}:{events:RelationEvent[];personId:number;name:string;english:boolean}){
  const latest=recentCourtesies(events,personId);
  if(!latest.length)return null;
  return <section className={styles.history} data-person-courtesies>
    <h2>{english?"Recent exchanges by category":"各类人情 · 最近来往"}</h2>
    {latest.map(({event,rows})=><div key={event.id}>
      <time>{dateInEvaOrbit(new Date(event.occurredAt))}</time>
      {rows.map((row,index)=><p key={index} className="user-content">{courtesyText(row,name,english)}</p>)}
    </div>)}
  </section>;
}
