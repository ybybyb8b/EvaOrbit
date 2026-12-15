import type { Ref } from "react";
import { Icon } from "@/components/icons";
import { importantDateBirthdayDates,importantDateDisplay,importantDateDateLabel,importantDateStats,type ImportantDate,type ImportantDateInput } from "@/lib/important-dates";
import { DateBackground } from "./date-background";
import styles from "./days.module.css";

export function DateExpandedCard({item,today,english,photo,cardRef}:{item:ImportantDateInput & Pick<ImportantDate,"id"|"backgroundImageVersion">;today:string;english:boolean;photo?:string;cardRef?:Ref<HTMLElement>}){
  const display=importantDateDisplay(item,today,english),stats=importantDateStats(item,today);
  const birthday=importantDateBirthdayDates(item,today,english);
  const hasPhoto=item.background?.kind==="photo",crop=item.background?.kind==="photo"?item.background.largeCrop:undefined;
  return <article className={`${styles.themeCard} ${styles.expandedCard}`} data-photo={hasPhoto||undefined} ref={cardRef}>
      {hasPhoto?<div className={styles.fullPhoto}>
        {photo?<div className={styles.fullPhotoFrame} data-large-photo>{/* eslint-disable-next-line @next/next/no-img-element */}<img src={photo} alt={item.title} draggable={false} style={crop?{transform:`scale(${crop.zoom})`,transformOrigin:`${crop.x}% ${crop.y}%`}:undefined}/></div>:<span className={styles.photoPlaceholder}><Icon name="media"/></span>}
      </div>:<DateBackground item={item}/>}
      <div className={styles.previewInformation}>
      <header><span>{item.category}</span><h2 className="user-content">{item.title}</h2></header>
      {birthday?<dl className={styles.birthdayDates}>
        {birthday.dates.map(entry=><div key={entry.calendar}>
          <dt><span>{entry.label} · {entry.name}</span>{entry.date&&<time dateTime={entry.date}>{entry.date.replaceAll("-","/")}</time>}</dt>
          <dd data-next={entry.days!=null&&entry.days===birthday.nearest?.days||undefined}>{entry.days==null?"—":entry.days===0?(english?"Today":"今天"):<><strong>{entry.days}</strong> {english?"days to go":"天后"}</>}</dd>
        </div>)}
      </dl>:<>
      <div className={styles.themeCount}><strong data-large={display.text.length>10}>{display.text}</strong>{display.unit&&<span>{display.unit}</span>}</div>
      <footer><span>{english?"Starting date":"起始日"}</span><time dateTime={item.date}>{importantDateDateLabel(item,english)}</time>{(display.ordinal||item.displayMode==="elapsed")&&item.recurrence!=="none"&&stats.next&&<small>{english?"Next occurrence":"下一次"} · {stats.next.replaceAll("-","/")}</small>}</footer></>}
      </div>
    </article>;
}
