"use client";
import { useState } from "react";
import { DatePicker,LunarDatePicker } from "@/components/date-picker";
import { ChoiceSelect } from "@/components/choice-select";
import { useLocale } from "@/components/locale-controller";
import type { ImportantDateInput } from "@/lib/important-dates";
import { solarToLunar } from "@/lib/lunar-calendar";
import styles from "./days.module.css";

export function DateCalendarFields({value,onChange}:{value:ImportantDateInput;onChange:(patch:Partial<ImportantDateInput>)=>void}){
  const {english}=useLocale(),[notice,setNotice]=useState("");
  const calendar=value.calendar??"solar",lunar=value.lunar;
  function changeCalendar(next:"solar"|"lunar"){
    setNotice("");
    if(next==="solar"){onChange({calendar:next,lunar:null,lunarLeapPolicy:"regular"});return;}
    const converted=solarToLunar(value.date);
    if(!converted){setNotice(english?"Choose a Gregorian date within lunar years 1901–2100 first.":"请先选择农历 1901—2100 年范围内的公历日期。原日期已保留。 ");return;}
    onChange({calendar:next,lunar:converted,lunarLeapPolicy:"regular"});
  }
  const dateLabel=english?(value.recurrence!=="none"?"Original date":"Date"):(value.recurrence!=="none"?"原始日期":"日期");
  const mode=value.recurrence!=="none"||value.dualBirthday||/birthday|wedding|anniversary|married|生日|生辰|结婚|纪念日/i.test(value.category+" "+value.title)?"entry":"calendar";
  return <>
    <label className="field"><span>{english?"Calendar":"历法"}</span><ChoiceSelect value={calendar} onChange={event=>changeCalendar(event.target.value as "solar"|"lunar")}><option value="solar">{english?"Gregorian":"公历"}</option><option value="lunar">{english?"Chinese lunar":"农历"}</option></ChoiceSelect></label>
    {calendar==="solar"?<div className="field"><span>{dateLabel}</span><DatePicker label={dateLabel} required value={value.date} defaultMode={mode} onValueChange={date=>onChange({date})}/></div>:lunar&&<>
      <div className="field"><span>{english?"Lunar date":"农历日期"}</span><LunarDatePicker label={english?"Lunar date":"农历日期"} required value={lunar} defaultMode={mode} onValueChange={(next,date)=>{setNotice("");onChange({lunar:next,date});}}/></div>
      <p className={styles.hint}>{english?"Gregorian equivalent: ":"对应公历："}<time dateTime={value.date}>{value.date.replaceAll("-","/")}</time>{english?" · Lunar years 1901–2100":" · 农历支持 1901—2100 年"}</p>
    </>}
    {notice&&<p className={styles.hint} role="status">{notice}</p>}
  </>;
}
