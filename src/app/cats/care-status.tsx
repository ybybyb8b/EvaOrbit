"use client";

import {useEffect, useState} from "react";
import {careStatus} from "@/lib/cat-care-status";
import {dateInEvaOrbit} from "@/lib/time";
import type {CatsDashboard} from "@/lib/cats-readonly";
import styles from "./care-status.module.css";

export function CareStatus({dashboard,english}:{dashboard:CatsDashboard;english:boolean}) {
  const [selected,setSelected]=useState<number|null>();
  const [today,setToday]=useState(dateInEvaOrbit);
  useEffect(()=>{
    const check=()=>setToday(dateInEvaOrbit());
    const timer=window.setInterval(check,30_000);
    document.addEventListener("visibilitychange",check);
    return ()=>{window.clearInterval(timer);document.removeEventListener("visibilitychange",check);};
  },[]);
  const subjects=[
    ...dashboard.pets.filter(({pet})=>pet.isActive).map(({pet})=>({id:pet.id,name:pet.name})),
    {id:null,name:english?"Household":"全家共享"},
  ];
  const subject=subjects.find(item=>item.id===selected)??subjects[0];
  const rows=careStatus(dashboard.timeline,dashboard.routines??dashboard.household.map(item=>item.routine),subject.id,today);
  const heading=english?"Care status":"护理概览";
  const format=new Intl.DateTimeFormat(english?"en-US":"zh-CN",{month:"short",day:"numeric",timeZone:"UTC"});
  function display(day:string|null){
    if(!day)return "—";
    return <time dateTime={day}>{day.slice(0,4)===today.slice(0,4)?format.format(new Date(day)):day}</time>;
  }
  if(subjects.length===1&&!rows.length)return null;
  return <section className={styles.status} aria-label={heading} data-care-status>
    <h2>{heading}</h2>
    <div className={styles.subjects}>{subjects.map(item=>
      <button type="button" key={item.id??"household"} aria-pressed={item===subject} onClick={()=>setSelected(item.id)}>{item.name}</button>)}</div>
    {rows.length?<table aria-label={subject.name}>
      <thead><tr><th>{english?"Care":"项目"}</th><th>{english?"Last":"上次"}</th><th>{english?"Next due":"下次到期"}</th></tr></thead>
      <tbody>{rows.map(({activity,last,next})=><tr key={activity[0]}>
        <th scope="row">{activity[english?1:0]}</th><td>{display(last)}</td>
        <td>{display(next)}{next&&next<=today&&<small data-overdue={next<today}>{next<today?(english?"Overdue":"已逾期"):(english?"Today":"今天")}</small>}</td>
      </tr>)}</tbody>
    </table>:<p>{english?"No recent care or routines to show.":"暂无可显示的护理记录或计划"}</p>}
  </section>;
}
