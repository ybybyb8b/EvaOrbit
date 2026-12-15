import type { CSSProperties } from "react";
import { importantDateBirthdayDates, importantDateCategoryColor, importantDateDateLabel, importantDateDisplay, importantDateStats, type ImportantDate, type ImportantDateInput } from "@/lib/important-dates";
import { DateBackground } from "./date-background";
import styles from "./days.module.css";

export function DateRowContent({item,today,english}:{item:ImportantDateInput & Pick<ImportantDate,"id"|"backgroundImageVersion">;today:string;english:boolean}){
  const display=importantDateDisplay(item,today,english),value=display.value;
  const birthday=importantDateBirthdayDates(item,today,english);
  return <>
    <DateBackground item={item} compact/>
    <span className={styles.rowCopy}>
      <span className={styles.rowTitle}><span className="user-content" title={item.title}>{item.title}</span>{item.category&&<small className={styles.categoryBadge} style={{"--category-color":importantDateCategoryColor(item.category,item.categoryColor)} as CSSProperties}>{item.category}</small>}</span>
      <span className={styles.rowMeta} data-dual-birthday={birthday?true:undefined}>{birthday?<span>{birthday.summary}</span>:<><time dateTime={item.date}>{importantDateDateLabel(item,english)}</time>{item.recurrence!=="none"&&<span>{item.recurrence==="weekly"?english?"Weekly":"每周":item.recurrence==="monthly"?english?"Monthly":"每月":english?"Yearly":"每年"}</span>}</>}</span>
    </span>
    <span className={styles.rowCount} data-elapsed={display.ordinal||importantDateStats(item,today).elapsed>0} data-large={value>=100000}><strong>{display.text}</strong>{display.unit&&<span>{display.unit}</span>}</span>
  </>;
}
